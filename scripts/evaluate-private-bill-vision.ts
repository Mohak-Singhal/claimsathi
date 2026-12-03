// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Local-only macOS Vision OCR benchmark against the EXACT SAME user-provided
 * 22 screenshots and frozen six-page, one-reader selected-label reference.
 * No hosted OCR calls. Raw OCR text exists only in process memory and is
 * never logged, stored, returned or embedded in reports.
 */
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {promisify}=require("node:util"),{execFile}=require("node:child_process");
const exec=promisify(execFile);
const {buildDocumentRecord,parseBillText}=require("../src/document-intelligence");
const {scoreSelected,sourceKey,LABELS}=require("./evaluate-private-bill-screenshots");
const ROOT=path.resolve(__dirname,".."),OUT=path.join(ROOT,"work/ocr-upgrade");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
function aggregate(pages){
  let totalRows=0,matchedRows=0,totalMoney=0,matchedMoney=0,candidates=0;
  for(const item of pages){
    const run=item.run;
    if(run.selected_charge_lines){
      totalRows+=run.selected_charge_lines.expected;
      matchedRows+=run.selected_charge_lines.exact_same_line_amount;
    }
    if(run.selected_financial_summaries){
      totalMoney+=run.selected_financial_summaries.expected;
      matchedMoney+=run.selected_financial_summaries.exact_same_line_amount;
    }
    candidates+=run.parser_unverified_item_candidates??0;
  }
  return {pages_processed:pages.length,
    selected_charge_matches:matchedRows,selected_charge_expected:totalRows,
    selected_charge_match_ratio:totalRows?matchedRows/totalRows:null,
    selected_financial_summary_matches:matchedMoney,
    selected_financial_summary_expected:totalMoney,
    selected_financial_summary_match_ratio:totalMoney?matchedMoney/totalMoney:null,
    parser_unverified_item_candidates:candidates,
    no_full_invoice_accuracy_claim:true};
}
async function evaluate(dir,version){
  if(!/^phase1-local-user-vision-v[1-9]\d*$/.test(version||""))
    throw Error("INVALID_VISION_REPORT_VERSION");
  const dest=path.join(OUT,version+".json"),markdown=path.join(OUT,version+".md");
  if(fs.existsSync(dest)||fs.existsSync(markdown))throw Error("NO_REPORT_OVERWRITE");
  const binary=path.join(OUT,"claimsathi-local-vision-ocr");
  const binaryStat=fs.statSync(binary);
  if(!binaryStat.isFile()||binaryStat.size<1000)
    throw Error("LOCAL_VISION_EXECUTABLE_NOT_COMPILED");
  const binarySha=hash(fs.readFileSync(binary));
  const input=fs.realpathSync(dir);
  const names=fs.readdirSync(input).filter(n=>n.toLowerCase().endsWith(".png"))
     .sort((a,b)=>sourceKey(a)-sourceKey(b));
  if(names.length!==22)throw Error("EXPECTED_22_USER_IMAGES");
  const baselinePath=path.join(OUT,"phase1-local-user-bills-v1.json");
  const baselineRaw=fs.readFileSync(baselinePath);
  const baseline=JSON.parse(baselineRaw);
  if(baseline.source_page_count!==22||baseline.screenshots.length!==22)
    throw Error("BASELINE_SCREENSHOT_COUNT_CHANGED");
  const referencePath=path.join(OUT,"phase1-private-screenshot-selected-reference-v1.json");
  const referenceRaw=fs.readFileSync(referencePath);
  const reference=JSON.parse(referenceRaw);
  if(reference.annotation_status!=="SINGLE_READER_NOT_INDEPENDENT")
    throw Error("UNVERIFIED_REFERENCE_PROVENANCE");
  const report={
    kind:"LOCAL_ONLY_MACOS_VISION_SAME_SCREENSHOT_COMPARISON",
    status:"RESEARCH_OCR_DIAGNOSTIC_NOT_PRODUCTION_VALIDATED",
    executed_at:new Date().toISOString(),
    original_user_screenshots_copied:false,
    no_raw_ocr_text_retained:true,
    no_patient_identifiers_exported:true,
    hosted_inference_calls:0,
    extra_hosted_provider_credits:0,
    external_reuse_and_vendor_processing_approved:false,
    independent_ground_truth_reviewed:false,
    baseline_report_sha256:hash(baselineRaw),
    frozen_reference_sha256:hash(referenceRaw),
    vision_executable_sha256:binarySha,
    source_document_count_as_independent_patient_records:null,
    original_source_page_count:names.length,
    screenshot_source_group_count:baseline.source_document_groups,
    reference_status:"SIX_SCREENSHOT_SELECTED_ROWS_SINGLE_READER_NON_INDEPENDENT",
    per_page:[]
  };
  for(let i=0;i<names.length;i++){
    const file=fs.realpathSync(path.join(input,names[i]));
    if(path.relative(input,file).startsWith("..")||!file.startsWith(input+path.sep))
      throw Error("SOURCE_PATH_ESCAPE");
    const bytes=fs.readFileSync(file);
    const original=baseline.screenshots[i];
    if(original.source_sha256!==hash(bytes)||original.screenshot_id!=="p"+String(i+1).padStart(2,"0"))
      throw Error("INPUT_IMAGE_NOT_IDENTICAL_TO_FROZEN_BASELINE");
    const started=Date.now();
    let raw=null,errorName=null;
    try{
      raw=(await exec(binary,[file],{timeout:60000,maxBuffer:4*1024*1024})).stdout;
    }catch(error){
      errorName=/^[A-Za-z_]{3,36}$/.test(error?.name||"")?error.name:"Error";
    }
    const g=reference.pages[String(i+1)];
    if(g?.source_sha256&&g.source_sha256!==original.source_sha256)
      throw Error("FROZEN_REFERENCE_PAGES_CHANGED");
    const page={
      page_id:original.screenshot_id,
      original_sha256:original.source_sha256,
      source_group:LABELS[i+1][0],
      document_type:LABELS[i+1][1],
      run:{engine:"apple-vision-accurate-en-US",
        status:raw!==null?"LOCAL_OCR_MEASURED":"LOCAL_OCR_FAILED",
        error_type:errorName,
        duration_ms:Date.now()-started,
        text_sha256:raw!==null?hash(Buffer.from(raw)):null,
        output_character_count:raw!==null?raw.length:0,
        output_line_count:raw!==null?raw.split(/\r?\n/).length:0,
        parser_unverified_item_candidates:null,
        parser_reconciliation_status:null,
        raw_text_written_to_disk:false
      }
    };
    if(raw!==null){
      const doc=buildDocumentRecord({
        id:page.page_id,filename:page.page_id+".png",mimeType:"image/png",
        buffer:bytes,pages:[{text:raw,extraction_method:"local-apple-vision"}],
        extraction:{engine:"apple-vision-accurate-en-US"}
      });
      try{
        const parsed=parseBillText(doc);
        page.run.parser_unverified_item_candidates=parsed.items.length;
        page.run.parser_reconciliation_status=parsed.reconciliation.status;
      }catch{page.run.parser_reconciliation_status="PARSER_ERROR";}
      if(g){
        page.run.selected_charge_lines=scoreSelected(raw,g.rows||[]);
        page.run.selected_financial_summaries=scoreSelected(raw,g.totals||[]);
      }
    }
    report.per_page.push(page);
    console.log("VISION_SAFE_MEASUREMENT",JSON.stringify({
      page:page.page_id,kind:page.document_type,
      charge_check:page.run.selected_charge_lines&&[
        page.run.selected_charge_lines.exact_same_line_amount,
        page.run.selected_charge_lines.expected],
      financial_check:page.run.selected_financial_summaries&&[
        page.run.selected_financial_summaries.exact_same_line_amount,
        page.run.selected_financial_summaries.expected],
      status:page.run.status
    }));
  }
  report.summary=aggregate(report.per_page);
  report.comparator={
    baseline_method:"tesseract-psm3",
    baseline_selected_charge_matches:baseline.summary.psm3.selected_charge_line_matches,
    baseline_selected_charge_expected:baseline.summary.psm3.selected_charge_line_expected,
    baseline_selected_summary_matches:baseline.summary.psm3.selected_total_matches,
    baseline_selected_summary_expected:baseline.summary.psm3.selected_total_expected,
    caveat:"Both candidates are evaluated on the same previously inspected six-page selected-label references; this is a retrospective diagnostic, not an independent held-out accuracy estimate."
  };
  fs.mkdirSync(OUT,{recursive:true,mode:0o700});
  fs.writeFileSync(dest,JSON.stringify(report,null,2)+"\n",
    {flag:"wx",mode:0o600,encoding:"utf8"});
  const s=report.summary,c=report.comparator;
  const lines=[
    "# ClaimSathi — local Apple Vision vs Tesseract on user screenshots",
    "",
    "**Not production accepted.** The same 22 private Indian hospital-document screenshots",
    "were evaluated locally using macOS native Apple Vision. No source files",
    "or patient-identifying details were exported, and there were no hosted API calls.",
    "",
    "| Local OCR | Total screenshots | Selected exact same-line charge matches | Named summary matches |",
    "|---|---:|---:|---:|",
    "| Tesseract PSM3 (frozen baseline) | 22 | "+c.baseline_selected_charge_matches+
      "/"+c.baseline_selected_charge_expected+" | "+
      c.baseline_selected_summary_matches+"/"+c.baseline_selected_summary_expected+" |",
    "| macOS Vision accurate | "+s.pages_processed+" | "+s.selected_charge_matches+
      "/"+s.selected_charge_expected+" | "+s.selected_financial_summary_matches+
      "/"+s.selected_financial_summary_expected+" |",
    "",
    "The single-reader references cover only 6 selected screenshots, have not",
    "been independently adjudicated, and may contain transcription mistakes.",
    "Scoring requires the right monetary amount on the same recognized line as",
    "the expected charge description. Line wrapping and column reordering cause",
    "failures. Parsed candidates are unverified and cannot be used as confirmed items.",
    "",
    "Do not infer 95% true item F1, 99% financial accuracy or acceptance for live",
    "Indian reimbursement claims. Source rights, de-identification, representative",
    "independently adjudicated original invoices and deployment reliability remain",
    "open production gates.", ""
  ];
  fs.writeFileSync(markdown,lines.join("\n"),{flag:"wx",mode:0o600,encoding:"utf8"});
  console.log("VISION_PRIVATE_BILL_REPORT",JSON.stringify({
    report:dest,summary:s,baseline:c,
    production_approved:false
  }));
  return report;
}
if(require.main===module){
  const [dir,version]=process.argv.slice(2);
  if(!dir||!version||process.argv.length!==4){
    console.error("USAGE_LOCAL_INPUT_DIR_OUTPUT_VERSION");process.exitCode=1;
  }else evaluate(dir,version).catch(e=>{
    console.error("VISION_LOCAL_OCR_FAILED",
      /^[A-Z0-9_]{5,100}$/.test(e.message||"")?e.message:"LOCAL_VISION_EVALUATION_ERROR");
    process.exitCode=1;
  });
}
module.exports={aggregate,evaluate};
