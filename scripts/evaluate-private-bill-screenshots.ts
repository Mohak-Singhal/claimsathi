// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Local-only comparison of user-supplied screenshot data. Never export OCR
// text or identifying fields. Single-reader reference labels live in work/.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {promisify}=require("node:util"),{execFile}=require("node:child_process");
const runProcess=promisify(execFile);
const {inspectImageQuality,buildDocumentRecord,parseBillText}=require("../src/document-intelligence");
const ROOT=path.resolve(__dirname,".."),OUT=path.join(ROOT,"work/ocr-upgrade");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const LABELS=[
 null,
 ["inamdar_provisional","BILL"],
 ["inamdar_provisional","BILL"],
 ["apollo_discharge","SUPPORT"],
 ["newtej_final","BILL"],
 ["sangeetha_discharge","SUPPORT"],
 ["sangeetha_discharge","SUPPORT"],
 ["sangeetha_invoice","BILL"],
 ["sangeetha_invoice","BILL"],
 ["sangeetha_outpatient","BILL"],
 ["sevenhills_final","BILL"],
 ["sevenhills_clinical","SUPPORT"],
 ["sevenhills_clinical","SUPPORT"],
 ["sevenhills_clinical","SUPPORT"],
 ["sevenhills_clinical","SUPPORT"],
 ["sevenhills_settlement","BILL"],
 ["insurance_form","SUPPORT"],
 ["insurance_form","SUPPORT"],
 ["sevenhills_itemized","BILL"],
 ["sevenhills_itemized","BILL"],
 ["sevenhills_itemized","BILL"],
 ["sevenhills_itemized","BILL"],
 ["sevenhills_itemized","BILL"]
];
function sourceKey(name) {
 const m=name.match(/at\s+(\d{1,2})\.(\d{2})\.(\d{2})/);
 if(!m)throw Error("SCREENSHOT_NAME_UNRECOGNIZED");
 return Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
}
function moneyCents(value) {
 const s=String(value||"").replaceAll(",","").trim();
 if(!/^-?\d+(?:\.\d{1,2})?$/.test(s))return null;
 const neg=s.startsWith("-"),[a,b=""]=s.replace("-","").split(".");
 const amount=BigInt(a)*100n+BigInt((b+"00").slice(0,2));
 return (neg?-amount:amount).toString();
}
function finalMoneyOnLine(line){
 const m=[...String(line).matchAll(/(?<![\p{L}\p{N}])(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?)(?![\p{L}\p{N}])/gu)];
 return m.length?moneyCents(m[m.length-1][1]):null;
}
function scoreSelected(raw,truth){
 if(!Array.isArray(truth))throw Error("GOLD_REFERENCE_INVALID");
 const lines=String(raw).split(/\r?\n/),used=new Set();let found=0,matched=0;const missing=[];
 for(const item of truth){
  if(typeof item.key!=="string"||!/^[a-z0-9_]{2,60}$/.test(item.key)||
     typeof item.anchor!=="string"||item.anchor.length>140||
     !/^-?\d+$/.test(item.amount_paise||""))throw Error("GOLD_ROW_INVALID");
  const re=new RegExp(item.anchor,"i");
  const possibilities=lines.map((text,i)=>({text,i})).filter(x=>re.test(x.text));
  if(possibilities.length)found++;
  const hit=possibilities.find(x=>!used.has(x.i)&&finalMoneyOnLine(x.text)===item.amount_paise);
  if(hit){used.add(hit.i);matched++;}
  else missing.push(item.key);
 }
 return {expected:truth.length,description_present:found,exact_same_line_amount:matched,
   partial_gold_recall:truth.length?matched/truth.length:null,unmatched_label_keys:missing};
}
async function evaluate(input,version,goldPath){
 if(!/^phase1-local-user-bills-v[1-9]\d*$/.test(version||""))throw Error("INVALID_RUN_VERSION");
 const file=path.join(OUT,version+".json"),md=path.join(OUT,version+".md");
 if(fs.existsSync(file)||fs.existsSync(md))throw Error("REPORT_ALREADY_EXISTS");
 const real=fs.realpathSync(input);
 const screenshotNames=fs.readdirSync(real).filter(x=>/\.png$/i.test(x))
    .sort((a,b)=>sourceKey(a)-sourceKey(b));
 if(screenshotNames.length!==22)throw Error("EXPECTED_22_SCREENSHOTS");
 const gold=goldPath?JSON.parse(fs.readFileSync(goldPath,"utf8")):null;
 if(gold&&(gold.schema_version!=="1.0"||
   gold.annotation_status!=="SINGLE_READER_NOT_INDEPENDENT"||
   !gold.pages))throw Error("INVALID_REFERENCE_STATUS");
 const report={status:"LOCAL_SCREENSHOT_OCR_EXPLORATORY_NOT_PRODUCTION_VALIDATION",
  created_at:new Date().toISOString(),source:"USER_SUPPLIED_LOCAL_SCREENSHOTS",
  source_page_count:22,source_document_groups:0,
  document_groups_not_independent_patients:true,
  original_images_copied:false,ocr_text_saved:false,
  patient_identifiers_in_report:false,
  external_reuse_permission_confirmed:false,
  independent_annotations_verified:false,patient_privacy_review_passed:false,
  hosted_inference_calls:0,provider_credits_charged:0,
  review_required:true,screenshots:[]};
 for(let i=0;i<screenshotNames.length;i++){
   const index=i+1,name=screenshotNames[i];
   const resolved=fs.realpathSync(path.join(real,name)),rel=path.relative(real,resolved);
   if(rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel))
     throw Error("SOURCE_OUTSIDE_INPUT_DIRECTORY");
   const bytes=fs.readFileSync(resolved);
   if(bytes.length<400||bytes.length>22*1024*1024||
     bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")
     throw Error("INVALID_OR_OVERSIZED_PNG");
   const [group,kind]=LABELS[index],q=inspectImageQuality(bytes,"image/png");
   const page={screenshot_id:"p"+String(index).padStart(2,"0"),
    document_group:group,source_type:kind,source_sha256:hash(bytes),
    byte_count:bytes.length,dimensions:[q.width,q.height],
    dimension_quality_status:q.status,reference_used:false,runs:[]};
   const g=gold?.pages?.[String(index)];
   if(g&&g.source_sha256!==page.source_sha256)throw Error("GOLD_IMAGE_HASH_MISMATCH");
   if(g)page.reference_used=true;
   for(const psm of [3,6]){
     const started=Date.now();
     let ocr;
     try{
      ocr=(await runProcess("tesseract",
        [resolved,"stdout","--psm",String(psm),"-l","eng"],
        {timeout:65000,maxBuffer:4*1024*1024})).stdout;
     }catch(e){
      page.runs.push({psm,status:"LOCAL_OCR_ERROR",
        error_name:/^[a-zA-Z_]{1,36}$/.test(e?.name||"")?e.name:"Error"});continue;
     }
     const doc=buildDocumentRecord({
      id:page.screenshot_id,filename:page.screenshot_id+".png",
      mimeType:"image/png",buffer:bytes,
      pages:[{text:ocr,extraction_method:"tesseract-local"}],
      extraction:{engine:"tesseract-psm"+psm}
     });
     let parsed=null,parseError=false;
     try{parsed=parseBillText(doc);}catch{parseError=true;}
     const run={psm,status:"MEASURED_LOCAL",elapsed_ms:Date.now()-started,
      raw_ocr_sha256:hash(Buffer.from(ocr)),raw_text_chars:ocr.length,
      raw_text_lines:ocr.split(/\r?\n/).length,
      candidate_numeric_tokens:(ocr.match(/(?<!\w)-?\d[\d,]*\.\d{2}(?!\w)/g)||[]).length,
      claimsathi_parser_unverified_item_count:parsed?.items?.length??null,
      claimsathi_parser_reconciliation:parsed?.reconciliation?.status||null,
      claimsathi_parser_failed:parseError,review_required:true};
     if(g){
      run.selected_charge_lines=scoreSelected(ocr,g.rows||[]);
      run.selected_financial_summaries=scoreSelected(ocr,g.totals||[]);
     }
     page.runs.push(run);
     console.log("USER_SCREENSHOT_LOCAL_RUN",JSON.stringify({
      page:page.screenshot_id,kind,psm,
      sampled_rows:run.selected_charge_lines&&
       [run.selected_charge_lines.exact_same_line_amount,run.selected_charge_lines.expected],
      summaries:run.selected_financial_summaries&&
       [run.selected_financial_summaries.exact_same_line_amount,run.selected_financial_summaries.expected],
      parser_candidates:run.claimsathi_parser_unverified_item_count}));
   }
   report.screenshots.push(page);
 }
 report.source_document_groups=new Set(report.screenshots.map(x=>x.document_group)).size;
 report.bill_screenshot_pages=report.screenshots.filter(x=>x.source_type==="BILL").length;
 report.support_screenshot_pages=report.screenshots.filter(x=>x.source_type==="SUPPORT").length;
 report.summary={};
 for(const psm of [3,6]){
   const runs=report.screenshots.flatMap(x=>x.runs.filter(y=>y.psm===psm));
   const total=(key,sub)=>runs.reduce((n,r)=>n+(r[key]?.[sub]||0),0);
   report.summary["psm"+psm]={
    successes:runs.filter(x=>x.status==="MEASURED_LOCAL").length,
    selected_reference_pages:runs.filter(x=>x.selected_charge_lines).length,
    selected_charge_line_matches:total("selected_charge_lines","exact_same_line_amount"),
    selected_charge_line_expected:total("selected_charge_lines","expected"),
    selected_total_matches:total("selected_financial_summaries","exact_same_line_amount"),
    selected_total_expected:total("selected_financial_summaries","expected"),
    parser_unverified_candidate_lines:runs.reduce((n,x)=>n+(x.claimsathi_parser_unverified_item_count||0),0),
    entire_real_patient_invoice_accuracy_NOT_measured:true
   };
 }
 fs.mkdirSync(OUT,{recursive:true,mode:0o700});
 fs.writeFileSync(file,JSON.stringify(report,null,2)+"\n",
    {flag:"wx",mode:0o600,encoding:"utf8"});
 const lines=[
 "# ClaimSathi — local comparison of user-supplied hospital bill screenshots",
 "",
 "**Status:** "+report.status+". **Not production approved.**",
 "",
 "Data: "+report.source_page_count+" screenshot files, "+
 report.bill_screenshot_pages+" billing/financial pages, "+
 report.support_screenshot_pages+" clinical/insurance support pages, and "+
 report.source_document_groups+" document groups (not independent patients).",
 "",
 "Original images stay in the user's data folder, and the evaluation did not",
 "store raw OCR text, patient details, or source images in the project report.",
 "",
 "| OCR mode | Pages recognized | Selected same-line charge matches | Selected summary matches | Unverified app-parser item candidates |",
 "|---|---:|---:|---:|---:|",
 ...[3,6].map(p=>{
  const x=report.summary["psm"+p];
  return "| Tesseract PSM"+p+" | "+x.successes+"/22 | "+
   x.selected_charge_line_matches+"/"+x.selected_charge_line_expected+" | "+
   x.selected_total_matches+"/"+x.selected_total_expected+" | "+
   x.parser_unverified_candidate_lines+" |";
 }),
 "",
 "Selected rows are manually transcribed, single-reader labels from a small",
 "sample of the screenshots. The comparison checks whether an amount appears",
 "beside a matching description on the same OCR output line; it is not all-row",
 "precision, independent annotations, or provider-hosted production accuracy.",
 "The app parser's candidates are not established correct without human review.",
 "A screenshot may include patient identifiers; external reuse/hosted processing",
 "permissions and redaction have not been independently verified.",
 ""
 ];
 fs.writeFileSync(md,lines.join("\n"),{flag:"wx",mode:0o600,encoding:"utf8"});
 console.log("USER_SCREENSHOT_LOCAL_REPORT",JSON.stringify({output:file,summary:report.summary,
  pages:report.source_page_count,billing_pages:report.bill_screenshot_pages,
  support_pages:report.support_screenshot_pages}));
 return report;
}
if(require.main===module){
 const [folder,name,ref]=process.argv.slice(2);
 if(!folder||!name||process.argv.length>5){
  console.error("USAGE_INPUT_FOLDER_REPORT_VERSION_OPTIONAL_PRIVATE_GOLD");process.exitCode=1;
 }else evaluate(folder,name,ref).catch(e=>{
  console.error("USER_SCREENSHOT_EVAL_ERROR",
   /^[A-Z_0-9]{3,110}$/.test(e.message||"")?e.message:"LOCAL_OCR_FAILED");
  process.exitCode=1;
 });
}
module.exports={moneyCents,finalMoneyOnLine,scoreSelected,sourceKey,evaluate,LABELS};
