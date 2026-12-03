// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Publicly published hospital bill examples, local-only OCR.
 * Riverside is an officially distributed redacted hospital itemization;
 * Georgia is a deliberately illustrative sample (not a patient bill).
 * Neither has independently blinded line-item annotations.
 *
 * The only gold labels recorded here are manually verified amount tokens and
 * final totals, taken from the government's visible original pages.
 * Zero provider requests and no extracted patient identities in reports.
 */
const fs=require("node:fs");
const fsp=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const exec=promisify(execFile);
const root=path.resolve(__dirname,"..");
const outputRoot=path.join(root,"work/ocr-upgrade");
const sourceDir=path.join(outputRoot,"public-bill-documents");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const sources=[
  {id:"riverside_us_hospital_itemization_public_redacted",
   basename:"riverside",sha256:"1f8e8ff9fa56dfd1054c0d581b8cc7cdbbba205899a2223832c7888676b417ee",
   url:"https://vvf.virginia.gov/sites/default/files/Documents/Sample-Itemized-Billing-Statement-Riverside.pdf",
   page_count:1,category:"OFFICIALLY_PUBLISHED_REDACTED_HOSPITAL_ISSUED_STYLE_STATEMENT_SAMPLE",
   original_real_patient_encounter_verified:false,
   source_amounts_cents:[1230,211100,220500,1,254500,254500,254500,1,1,169550],
   expected_charge_total_cents:1365883,
   descriptions_visibility:"SOME_REDACTED"},
  {id:"georgia_crime_victims_illustrative_sample",
   basename:"georgia",sha256:"1bc6ac837efe549cdba5adf6ae43b7a38f19985e2908fb3d0d386d596356425e",
   url:"https://cjcc.georgia.gov/document/document/172965491fme-itemized-bill-examplepdf/download",
   page_count:1,category:"EXPLICITLY_ILLUSTRATIVE_GOVERNMENT_SAMPLE_NOT_A_REAL_PATIENT_INVOICE",
   original_real_patient_encounter_verified:false,
   source_amounts_cents:[25000,17500,13404,575,2500,1000,3000,3791],
   expected_charge_total_cents:66770,
   descriptions_visibility:"READABLE"}
];
function extractAmounts(text){
  // Only distinct exact money-shaped numerals, including comma grouping.
  // No guessed currency values. We may see incidental 2-digit decimals in
  // printed addresses, service codes, or footers: count as false positives.
  const normalized=String(text||"").replace(/(?<=\d)\s*,\s*(?=\d{3}\b)/g,",");
  const matches=[...normalized.matchAll(/(?<![\p{L}\p{N}])(?:\$|₹)?\s*((?:\d{1,3}(?:,\d{3})+|\d{1,7})\.\d{2})(?![\p{L}\p{N}])/gu)];
  const result=[];
  for(const m of matches){
    const token=m[1].replaceAll(",","");
    const [left,right]=token.split(".");
    const numeric=Number(left)*100+Number(right);
    if(Number.isSafeInteger(numeric))result.push(numeric);
  }
  return result;
}
function multisetCoverage(expected,observed){
  const counts=new Map();
  for(const amount of observed)counts.set(amount,(counts.get(amount)||0)+1);
  let matched=0;
  for(const amount of expected){
    if((counts.get(amount)||0)>0){matched++;counts.set(amount,counts.get(amount)-1);}
  }
  return {expected_amount_tokens:expected.length,exact_amount_tokens_matched:matched,
    exact_amount_token_recall:expected.length?matched/expected.length:0,
    all_amount_tokens_recovered:matched===expected.length};
}
function safeReport(report) {
  const lines=[
    "# Publicly published hospital statement OCR — local-only diagnostic",
    "",
    "This is **not a validated real-patient invoice benchmark**: original PDFs were",
    "published intentionally on government websites. Riverside is a redacted",
    "hospital statement *sample*; Georgia is an explicitly illustrative example.",
    "The local OCR output is **not** sent to any third-party model.",
    "",
    "| Source | OCR mode | Recovered charge amount tokens | Printed charge total detected |",
    "|---|---|---:|---|"
  ];
  for(const r of report.sources) for(const run of r.ocr_runs){
    lines.push("| "+r.id+" | psm "+run.psm+" | "+
      run.amount_coverage.exact_amount_tokens_matched+"/"+
      run.amount_coverage.expected_amount_tokens+" | "+
      (run.expected_total_found_in_ocr?"YES":"NO")+" |");
  }
  lines.push("",
    "The amount-token check is single-author manually transcribed and only evaluates",
    "the presence of numeric tokens **somewhere** in each OCR result. It does not",
    "establish line alignment, correct quantities, complete descriptions,",
    "independent gold-standard annotation or real Indian invoice accuracy.",
    "",
    "No provider credits were charged. Reproducing these samples does not",
    "authorize using identifiable patient records from unrelated web sources.",
    "");
  return lines.join("\n");
}
async function main(){
  const version=process.argv[2]||"phase1-public-bill-examples-v1";
  if(!/^phase1-public-bill-examples-v[1-9]\d*$/.test(version)) throw Error("INVALID_VERSION");
  const dest=path.join(outputRoot,version+".json");
  const md=path.join(outputRoot,version+".md");
  if(fs.existsSync(dest)||fs.existsSync(md))throw Error("NO_SOURCE_REPORT_OVERWRITE");
  const temporary=await fsp.mkdtemp(path.join(os.tmpdir(),"claimsathi-public-hospital-"));
  const report={
    evaluated_at:new Date().toISOString(),
    classification:"LOCAL_OCR_ON_GOVERNMENT_PUBLISHED_HOSPITAL_FORMAT_EXAMPLES",
    real_deidentified_annotated_indian_patient_invoice_count:0,
    hosted_provider_calls:0,credits_debited:0,
    independently_annotated:false,
    privacy_review_of_embedded_redaction_content_independently_verified:false,
    sources:[]
  };
  try{
    for(const source of sources){
      const file=path.join(sourceDir,source.basename+".pdf");
      const bytes=fs.readFileSync(file);
      if(sha(bytes)!==source.sha256)throw Error("PUBLISHED_PDF_SOURCE_DIGEST_CHANGED");
      const total=source.source_amounts_cents.reduce((a,b)=>a+b,0);
      if(total!==source.expected_charge_total_cents)
        throw Error("MANUALLY_TRANSCRIBED_SOURCE_SUM_DISAGREES");
      const row={id:source.id,url:source.url,sha256:source.sha256,
        expected_charge_rows:source.source_amounts_cents.length,
        expected_charge_total_cents:source.expected_charge_total_cents,
        independent_case_verified:source.original_real_patient_encounter_verified,
        category:source.category,description_visibility:source.descriptions_visibility,
        ocr_runs:[]};
      const prefix=path.join(temporary,source.basename);
      await exec("pdftoppm",["-f","1","-l","1","-singlefile",
        "-r","220","-png",file,prefix],{timeout:45000,maxBuffer:1024*1024});
      const raster=fs.readFileSync(prefix+".png");
      const rasterSha=sha(raster);
      row.raster_220dpi_sha256=rasterSha;
      for(const psm of [3,6]){
        const started=Date.now();
        const {stdout}=await exec("tesseract",[prefix+".png","stdout",
          "--psm",String(psm),"-l","eng"],
          {timeout:60000,maxBuffer:4*1024*1024});
        const amounts=extractAmounts(stdout);
        const metrics=multisetCoverage(source.source_amounts_cents,amounts);
        const rowRun={psm,elapsed_ms:Date.now()-started,
          raw_ocr_sha256:sha(Buffer.from(stdout,"utf8")),
          raw_ocr_chars:stdout.length,
          detected_decimal_tokens:amounts.length,
          expected_total_found_in_ocr:amounts.includes(source.expected_charge_total_cents),
          amount_coverage:metrics};
        row.ocr_runs.push(rowRun);
        console.log("PUBLIC_HOSPITAL_OCR",JSON.stringify({
          source:source.basename,psm,
          matched:metrics.exact_amount_tokens_matched,
          expected:metrics.expected_amount_tokens,
          total_detected:rowRun.expected_total_found_in_ocr
        }));
      }
      report.sources.push(row);
    }
    await fsp.writeFile(dest,JSON.stringify(report,null,2)+"\n",
      {flag:"wx",mode:0o600,encoding:"utf8"});
    await fsp.writeFile(md,safeReport(report),{flag:"wx",mode:0o600,encoding:"utf8"});
  }finally{await fsp.rm(temporary,{recursive:true,force:true});}
  console.log("PUBLIC_HOSPITAL_OCR_SAVED",dest,md);
}
if(require.main===module)main().catch(e=>{
  console.error("PUBLIC_HOSPITAL_OCR_FAILED",
    /^[A-Z0-9_]{5,120}$/.test(e.message||"")?e.message:"LOCAL_DOCUMENT_TEST_ERROR");
  process.exitCode=1;
});
module.exports={extractAmounts,multisetCoverage,safeReport};
