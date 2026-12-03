// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Local-only discovery benchmark of intentionally published, fictional Indian
 * hospital bill formats. No private patient data and zero paid model calls.
 * The labels below are one-author source transcriptions, not genuine patient
 * invoices or an independently adjudicated benchmark.
 */
const fs=require("node:fs");
const fsp=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const exec=promisify(execFile);
const ROOT=path.resolve(__dirname,"..");
const SRC=path.join(ROOT,"work/ocr-upgrade/indian-public-bill-samples");
const OUT=path.join(ROOT,"work/ocr-upgrade");
const sha=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const CASES=[
 {id:"mediassist_india_insurance_sample",file:"mediassist.pdf",
  sha256:"f1e359d671c65fe51c909bb1a28aff7fa4d604ebc05e914c90e4aac7714ca401",
  url:"https://blog.mediassist.in/wp-content/uploads/2024/04/Hospital-bill-1.pdf",
  page:2,real_patient_bill:false,source_type:"PUBLISHED_INSURER_TEMPLATE_WITH_ILLUSTRATIVE_ITEM_LINES",
  rows:[
   {label:"general_ward",match:/general ward charges/i,amount:"500"},
   {label:"medicine",match:/\bmedicine\b/i,reject:/return/i,amount:"100"},
   {label:"medicine_return",match:/medicine\s*return/i,amount:"-50"},
   {label:"cbc",match:/investigation\s*-\s*cbc/i,amount:"300"},
   {label:"consultant",match:/consultant\s*charge/i,amount:"500"}
  ],totals:[]},
 {id:"medikloud_india_filled_final_bill",file:"medikloud.pdf",
  sha256:"4971404d9e42dce325c939ce0bc0797437f27953296602daf1f321693e04055e",
  url:"https://www.medikloud.com/downloads/medikloud-hospital-billing-format.pdf",
  page:4,real_patient_bill:false,source_type:"PUBLISHED_FICTIONAL_FINAL_BILL_IN_INR",
  rows:[
   {label:"ward_bed",match:/ward bed\s/i,amount:"3600"},
   {label:"nursing",match:/\bnursing\s+3\s+days/i,amount:"1200"},
   {label:"doctor_visits",match:/ward visits/i,amount:"1500"},
   {label:"surgeon",match:/surgeon.s fee/i,amount:"18000"},
   {label:"anaesthetist",match:/anaesthetist.s fee/i,amount:"5000"},
   {label:"operating_theatre",match:/operation theatre/i,amount:"6000"},
   {label:"ot_medicines",match:/ot medicines and consumables/i,amount:"4200"},
   {label:"blood_tests",match:/blood tests before surgery/i,amount:"1350"},
   {label:"ultrasound",match:/ultrasound/i,amount:"1500"},
   {label:"medicines",match:/medicines sent to the ward/i,amount:"5850"},
   {label:"admission",match:/admission and registration/i,amount:"300"}
  ],totals:[
   {label:"total_charges",match:/total of all charges/i,amount:"48500"},
   {label:"final_bill",match:/^bill amount/i,amount:"48000"},
   {label:"balance",match:/^balance due/i,amount:"0"}]},
 {id:"onlinebiller_india_fictional_hospital_bill",file:"onlinebiller.pdf",
  sha256:"3e7363093d05e2e5942618211e6a1917c770824880e90dbb3cf9beeabdab64fe",
  url:"https://onlinebiller.in/downloads/resources/hospital-bill/hospital-bill-example-3e7363093d05.pdf",
  page:1,real_patient_bill:false,source_type:"PUBLISHED_FICTIONAL_ITEMIZED_HOSPITAL_BILL_IN_INR",
  rows:[
   {label:"room_days",match:/room\s*\/\s*days/i,amount:"3000"},
   {label:"consultation",match:/consultation/i,amount:"800"},
   {label:"investigation",match:/recorded investigation/i,amount:"1200"}
  ],totals:[
   {label:"subtotal",match:/^subtotal/i,amount:"5000"},
   {label:"deposit",match:/deposit received/i,amount:"2000"},
   {label:"remaining",match:/remaining amount/i,amount:"3000"}]}
];
function getLastAmount(line){
  const found=[...String(line).matchAll(/(?<![\p{L}\p{N}])(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)(?![\p{L}\p{N}])/gu)];
  if(!found.length)return null;
  const s=found[found.length-1][1].replaceAll(",","");
  if(!/^-?\d+(?:\.\d{2})?$/.test(s))return null;
  const [a,b="00"]=s.split(".");
  const cents=BigInt(a)*100n+(a.startsWith("-")?-1n:1n)*BigInt(b);
  return cents.toString();
}
function scoreRows(text,expected){
  const lines=String(text).split(/\r?\n/);
  return expected.map(source=>{
    const candidates=lines.filter(x=>source.match.test(x)&&(!source.reject||!source.reject.test(x)));
    const expectedCents=(BigInt(source.amount)*100n).toString();
    const matched=candidates.some(line=>getLastAmount(line)===expectedCents);
    return {label:source.label,description_line_recognized:candidates.length>0,
      exact_source_row_amount_matched:matched,
      multiple_ambiguous_description_matches:candidates.length>1};
  });
}
function summarize(scores){
  return {expected:scores.length,
    descriptions_present:scores.filter(x=>x.description_line_recognized).length,
    exact_description_and_amount:scores.filter(x=>x.exact_source_row_amount_matched).length};
}
async function main(){
  const name=process.argv[2]||"phase1-indian-public-bill-ocr-v1";
  if(!/^phase1-indian-public-bill-ocr-v[1-9]\d*$/.test(name))throw Error("INVALID_OUTPUT_VERSION");
  const out=path.join(OUT,name+".json");
  const doc=path.join(OUT,name+".md");
  if(fs.existsSync(out)||fs.existsSync(doc))throw Error("NO_OVERWRITE_OLD_REPORT");
  const temp=await fsp.mkdtemp(path.join(os.tmpdir(),"claimsathi-india-samples-"));
  const report={schema_version:"1.0",created_at:new Date().toISOString(),
    status:"PUBLISHED_FICTIONAL_INDIA_HOSPITAL_BILL_LOCAL_OCR_NOT_PRODUCTION_VALIDATION",
    true_patient_invoices_tested:0,
    independent_annotation_gold: false,
    source_reuse_rights_for_commercial_training_verified:false,
    documents_exported_to_hosted_provider:0,
    provider_credits_charged:0,
    cases:[]};
  try{
    for(const source of CASES){
      const pdf=path.join(SRC,source.file);
      const bytes=await fsp.readFile(pdf);
      if(sha(bytes)!==source.sha256)throw Error("PUBLIC_SOURCE_HASH_CHANGED");
      const raster=path.join(temp,source.id);
      await exec("pdftoppm",["-f",String(source.page),"-l",String(source.page),
        "-r","220","-singlefile","-png",pdf,raster],{timeout:40000});
      const img=await fsp.readFile(raster+".png");
      const row={id:source.id,source_url:source.url,source_sha256:source.sha256,
        source_page:source.page,source_type:source.source_type,
        real_patient_invoice:false,source_image_sha256:sha(img),results:[]};
      // Tesseract on macOS may reject the /tmp symlink. Use realpath after
      // rendering (same bytes), never write OCR source/outputs to project docs.
      const resolved=fs.realpathSync(raster+".png");
      for(const psm of [3,6]){
        const start=Date.now();
        const {stdout}=await exec("tesseract",[resolved,"stdout",
          "--psm",String(psm),"-l","eng"],{timeout:65000,maxBuffer:4*1024*1024});
        const rows=scoreRows(stdout,source.rows);
        const totals=scoreRows(stdout,source.totals);
        const result={psm,elapsed_ms:Date.now()-start,
          extracted_text_sha256:sha(Buffer.from(stdout)),
          matched_bill_lines:summarize(rows),
          matched_totals:summarize(totals),
          line_results:rows,total_results:totals};
        row.results.push(result);
        console.log("INDIAN_PUBLIC_BILL_LOCAL_RESULT",JSON.stringify({
          id:source.id,psm,lines:result.matched_bill_lines,totals:result.matched_totals}));
      }
      report.cases.push(row);
    }
    await fsp.writeFile(out,JSON.stringify(report,null,2)+"\n",
      {flag:"wx",mode:0o600});
    const lines=[
      "# ClaimSathi local OCR on published Indian hospital billing examples",
      "",
      "**Status:** "+report.status+". **Not production validation.**",
      "",
      "These are published templates/fictional examples, not independently adjudicated real patient invoices.",
      "No identifying patient data or PDF bytes are embedded in this report. No hosted inference and no credits.",
      "",
      "| Published format | OCR mode | Source line descriptions + amounts | Source financial summaries |",
      "|---|---|---:|---:|",
      ...report.cases.flatMap(c=>c.results.map(r=>
        "| "+c.id+" | Tesseract PSM"+r.psm+" | "+
        r.matched_bill_lines.exact_description_and_amount+"/"+r.matched_bill_lines.expected+
        " | "+r.matched_totals.exact_description_and_amount+"/"+
        r.matched_totals.expected+" |")),
      "",
      "Score requires the printed description and matching last numeric amount on",
      "the **same OCR output line**. These are single-author source transcriptions.",
      "They do not assess the full ClaimSathi OCR→structured itemization pipeline,",
      "actual patient documents, benchmark license for commercial reuse, or independent",
      "double adjudication. Results cannot fulfill 95%/99% production acceptance.",
      ""];
    await fsp.writeFile(doc,lines.join("\n"),{flag:"wx",mode:0o600});
    console.log("INDIA_BILL_SAMPLE_REPORT",out);
  }finally{await fsp.rm(temp,{recursive:true,force:true});}
}
if(require.main===module)main().catch(e=>{
  console.error("INDIAN_PUBLIC_BILL_TEST_FAILED",
    /^[A-Z0-9_]+$/.test(e.message||"")?e.message:"INTERNAL_VALIDATION_ERROR");
  process.exitCode=1;
});
module.exports={CASES,getLastAmount,scoreRows,summarize};
