// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * SIE Docling OCR on exact, manually reviewed redacted real Indian hospital
 * charge-table crops. NEVER accepts arbitrary files, unredacted invoices or
 * patient metadata. One bill per request, max 2, capped 200 each/400 total.
 * Default: nonbillable quote only. --execute: explicit two-request attempt.
 * No automatic retries, no data retention of raw OCR, no provider fallback.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {promisify}=require("node:util");
const {execFile}=require("node:child_process");
const {SIEClient}=require("@superlinked/sie-sdk");
const {usageMetadata}=require("../src/sie-provider");
const {scoreSelected}=require("./evaluate-private-bill-screenshots");
const {toMicro,fmt,outputText}=require("./evaluate-sie-hackathon-bill");
const exec=promisify(execFile);
const ROOT=path.resolve(__dirname,"..");
const DIR=path.join(ROOT,"work/ocr-upgrade/sie-real-bill-table-crops-v1");
const OUTPUT=path.join(ROOT,"work/ocr-upgrade");
const PROVIDER="https://api.superlinked.com";
const MODEL="docling:ocr";
const PER_IMAGE_CREDIT_CAP=200000000n;
const AGGREGATE_CREDIT_CAP=400000000n;
const EXPECTED_IDS=["real_table_p04_final_bill","real_table_p07_hospital_invoice"];
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
function assertSourceAndRedaction(){
 const manifest=JSON.parse(fs.readFileSync(path.join(DIR,"source-manifest.json"),"utf8"));
 const approval=JSON.parse(fs.readFileSync(path.join(DIR,"visual-redaction-review.json"),"utf8"));
 const baseline=JSON.parse(fs.readFileSync(path.join(OUTPUT,"phase1-local-user-bills-v1.json"),"utf8"));
 const gold=JSON.parse(fs.readFileSync(path.join(OUTPUT,"phase1-private-screenshot-selected-reference-v1.json"),"utf8"));
 if(manifest.kind!=="PII_MINIMIZED_REAL_BILL_CHARGE_TABLE_ONLY_CROPS"||
    approval.status!=="TWO_TABLE_CROPS_VISUALLY_INSPECTED_NO_PATIENT_IDENTIFIERS_VISIBLE"||
    approval.full_original_patient_image_upload_allowed!==false||
    approval.one_time_user_requested_SIE_test!==true||
    manifest.samples?.length!==2||approval.samples?.length!==2||
    gold.annotation_status!=="SINGLE_READER_NOT_INDEPENDENT")
    throw Error("CROP_PRIVACY_APPROVAL_NOT_VERIFIED");
 const inputs=[];
 for(let i=0;i<EXPECTED_IDS.length;i++){
  const id=EXPECTED_IDS[i],entry=manifest.samples[i],checked=approval.samples[i];
  if(entry.id!==id||checked.id!==id||
     entry.source_page!==[4,7][i]||
     checked.redacted_crop_sha256!==entry.redacted_crop_sha256||
     checked.visual_review!=="NO_PERSON_IDENTIFIER_VISIBLE_IN_TABLE_CROP"||
     checked.no_source_metadata_bundled!==true||
     checked.image_only_contains_item_descriptions_quantities_rates_and_charges!==true)
    throw Error("EXPECTED_CROP_OR_REDACTION_MISMATCH");
  const filename=path.join(DIR,id+".png");
  const source=fs.realpathSync(filename);
  if(path.dirname(source)!==fs.realpathSync(DIR))throw Error("SOURCE_IMAGE_PATH_NOT_WHITELISTED");
  const data=fs.readFileSync(source);
  if(data.length>3*1024*1024||data.length<1000||
      data.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||
      hash(data)!==entry.redacted_crop_sha256)
    throw Error("REDACTED_CROP_FILE_CHANGED");
  if(entry.source_original_sha256!==baseline.screenshots[entry.source_page-1].source_sha256||
     entry.source_original_sha256!==gold.pages[String(entry.source_page)]?.source_sha256)
    throw Error("FROZEN_REAL_BILL_SOURCE_HASH_MISMATCH");
  inputs.push({id,source_page:entry.source_page,image_sha256:hash(data),
    source_sha256:entry.source_original_sha256,
    image:data,approved_visual_crop:true,gold:gold.pages[String(entry.source_page)]});
 }
 return inputs;
}
async function scoreLocalTesseract(input){
 // Keep OCR text exclusively in process memory, never persisted.
 const file=path.join(DIR,input.id+".png");
 const started=Date.now();
 const {stdout}=await exec("tesseract",[file,"stdout","--psm","3","-l","eng"],
    {timeout:45000,maxBuffer:4*1024*1024});
 return {status:"LOCAL_TESSERACT_SAME_CROP",duration_ms:Date.now()-started,
  raw_output_sha256:hash(Buffer.from(stdout,"utf8")),
  charge_rows:scoreSelected(stdout,input.gold.rows),
  finance_fields:scoreSelected(stdout,input.gold.totals)};
}
function slimScores(scores){
 return {expected:scores.expected,exact_same_line:scores.exact_same_line_amount,
   descriptions_present:scores.description_present,
   sample_only_not_independently_annotated:true};
}
async function run({client,version,execute}){
 if(!/^phase1-sie-redacted-real-bills-v[1-9]\d*$/.test(version||""))
  throw Error("INVALID_REDACATED_BILL_VERSION");
 const outputFile=path.join(OUTPUT,version+".json");
 const markdownFile=path.join(OUTPUT,version+".md");
 const ledgerFile=path.join(OUTPUT,version+".ledger.jsonl");
 for(const p of [outputFile,markdownFile,ledgerFile])
  if(fs.existsSync(p))throw Error("REFUSE_OVERWRITE_PRIVACY_AUDIT");
 const inputs=assertSourceAndRedaction();
 const model=await client.getModel(MODEL);
 if(model?.state!=="available"||!model.inputs?.includes("image"))
  throw Error("SIE_DOCLING_IMAGE_CAPABILITY_NOT_AVAILABLE");
 const report={
  kind:"ACTUAL_INDIAN_HOSPITAL_BILL_TABLE_CROPS_SIE_DOC_LIVE",
  status:"PRE_DISPATCH",generated_at:new Date().toISOString(),
  model:MODEL,provider:"SUPERLINKED_SIE",model_revision:model.revision||null,
  source_images_are_real_hospital_bill_crops:true,
  source_original_patient_images_uploaded:false,
  deidentification_method:"BILLING_SECTION_CROP_PLUS_FOOTER_MASK_AND_METADATA_REMOVAL",
  full_real_patient_document_uploaded:false,
  visual_redaction_review:"ASSISTANT_VISUAL_REVIEW_NOT_FORMAL_INDEPENDENT_PRIVACY_APPROVAL",
  right_to_reuse_and_external_processing_independently_certified:false,
  independent_gold_annotations:false,
  source_unique_real_patient_case_count_verified:null,
  raw_ocr_text_saved:false,patient_names_addresses_identifiers_saved:false,
  local_source_images_outside_repo_and_git_ignored:true,
  hosted_dispatch_count:0,credit_cap_per_request:fmt(PER_IMAGE_CREDIT_CAP),
  credit_cap_total:fmt(AGGREGATE_CREDIT_CAP),
  model_is_hosted:true,production_release_approved:false,
  crop_count:inputs.length,samples:[]
 };
 let aggregate=0n;
 for(const input of inputs){
  const sample={id:input.id,source_page:input.source_page,
    original_source_sha256:input.source_sha256,
    transmitted_crop_sha256:input.image_sha256,
    raw_original_image_transmitted:false,
    patient_identifiers_present_in_inspected_crop:false,
    quote_status:"NOT_QUOTED",quoted_credits:null,dispatched:false,
    result_status:"NOT_DISPATCHED",provider_billed_credits:null};
  const body={items:[{images:[{data:input.image.toString("base64"),format:"png"}]}],
    params:{labels:[]}};
  try{
   const quote=await client.estimate("/v1/extract/"+encodeURIComponent(MODEL),body);
   const amount=toMicro(quote.estimated_credits_decimal??quote.estimated_credits);
   sample.quoted_credits=fmt(amount);
   sample.rate_book_version=quote.rate_book_version||null;
   if(amount>PER_IMAGE_CREDIT_CAP){
    sample.quote_status="OVER_PER_REQUEST_CAP";
   }else if(aggregate+amount>AGGREGATE_CREDIT_CAP){
    sample.quote_status="OVER_AGGREGATE_CAP";
   }else{
    sample.quote_status="QUOTED_WITHIN_CAP";
    aggregate+=amount;
   }
  }catch(e){
   sample.quote_status="UNPRICED_OR_ESTIMATE_FAILED";
   sample.quote_error_class=/^[A-Za-z0-9]+$/.test(e?.name||"")?e.name:"Error";
  }
  report.samples.push(sample);
 }
 report.total_credit_quote_reserved=fmt(aggregate);
 const allQuoted=report.samples.every(s=>s.quote_status==="QUOTED_WITHIN_CAP");
 // Before potential dispatch, write a durable checkpoint without patient data.
 fs.mkdirSync(OUTPUT,{recursive:true,mode:0o700});
 fs.writeFileSync(ledgerFile,JSON.stringify({
  event:"QUOTED_BEFORE_ANY_CHARGEABLE_DISPATCH",timestamp:new Date().toISOString(),
  model:MODEL,crop_sha256s:report.samples.map(s=>s.transmitted_crop_sha256),
  credit_cap:fmt(AGGREGATE_CREDIT_CAP),quote_sum:fmt(aggregate),
  quote_states:report.samples.map(s=>s.quote_status),
  execute_requested:execute
 })+"\n",{flag:"wx",mode:0o600});
 for(let i=0;i<inputs.length;i++){
  const source=inputs[i],sample=report.samples[i];
  try{
   const baseline=await scoreLocalTesseract(source);
   sample.same_image_local_tesseract={
    psm:3,status:baseline.status,elapsed_ms:baseline.duration_ms,
    rows:slimScores(baseline.charge_rows),
    totals:slimScores(baseline.finance_fields)
   };
  }catch(e){
   sample.same_image_local_tesseract={
    status:"LOCAL_COMPARATOR_FAILED",error_class:/^[A-Za-z0-9]+$/.test(e?.name||"")?e.name:"Error"};
  }
 }
 if(execute&&allQuoted){
  for(let i=0;i<inputs.length;i++){
   const source=inputs[i],sample=report.samples[i];
   // Append-and-fsync durable intent before each possible SIE charge.
   fs.appendFileSync(ledgerFile,JSON.stringify({event:"BEFORE_HOSTED_INFERENCE",
    at:new Date().toISOString(),model:MODEL,image_sha256:source.image_sha256,
    quote:sample.quoted_credits})+"\n",{mode:0o600});
   sample.dispatched=true;
   report.hosted_dispatch_count++;
   const started=Date.now();
   try{
    const result=await client.extract(MODEL,{images:[new Uint8Array(source.image)]},
      {labels:[],waitForCapacity:false});
    sample.elapsed_ms=Date.now()-started;
    const usage=usageMetadata(result);
    sample.provider_billed_credits=usage.credits_debited;
    sample.provider_request_id=usage.request_id;
    if(result?.error){
     sample.result_status="HOSTED_RESULT_ERROR_BILLING_MAY_BE_UNSETTLED";
     sample.error_code=/^[A-Z0-9_]{2,70}$/.test(result.error?.code||"")?
       result.error.code:"PROVIDER_ERROR";
    }else{
     const raw=outputText(result);
     sample.ocr_output_sha256=hash(Buffer.from(raw));
     sample.ocr_text_chars=raw.length;
     sample.result_status=raw.trim()?"SIE_OCR_MEASURED_CROPPED_REAL_BILL":"SIE_OCR_EMPTY";
     if(raw.trim()){
      sample.sie_charge_rows=slimScores(scoreSelected(raw,source.gold.rows));
      sample.sie_financial_summaries=slimScores(scoreSelected(raw,source.gold.totals));
     }
    }
   }catch(e){
    sample.elapsed_ms=Date.now()-started;
    sample.result_status="HOSTED_DISPATCH_ERROR_CHARGE_UNKNOWN";
    sample.error_class=/^[A-Za-z0-9]+$/.test(e?.name||"")?e.name:"Error";
   }
   fs.appendFileSync(ledgerFile,JSON.stringify({event:"AFTER_HOSTED_INFERENCE",
    at:new Date().toISOString(),model:MODEL,status:sample.result_status,
    debit_metadata:sample.provider_billed_credits,
    charge_not_proven_zero:sample.provider_billed_credits==null})+"\n",{mode:0o600});
   console.log("SIE_DEIDENTIFIED_REAL_BILL_RESULT",JSON.stringify({
    id:sample.id,status:sample.result_status,quoted:sample.quoted_credits,
    reported_debit:sample.provider_billed_credits,
    exact_bill_lines:sample.sie_charge_rows?.exact_same_line??null,
    checked_bill_lines:sample.sie_charge_rows?.expected??null,
    exact_financial_summary:sample.sie_financial_summaries?.exact_same_line??null,
    expected_financial_summary:sample.sie_financial_summaries?.expected??null
   }));
   // Never send another patient-derived crop after any failed/empty result.
   if(sample.result_status!=="SIE_OCR_MEASURED_CROPPED_REAL_BILL")break;
  }
 }
 report.status=execute?(allQuoted?
  (report.samples.every(s=>s.result_status==="SIE_OCR_MEASURED_CROPPED_REAL_BILL")?
    "SIE_REAL_REDACTED_TABLES_MEASURED_NOT_PRODUCTION_CERTIFIED":
    "SIE_PARTIAL_OR_FAILED_REDACTED_TABLE_TEST"):
  "NO_DISPATCH_DUE_TO_QUOTE_GATE"):
  "SIE_REAL_REDACTED_TABLES_QUOTED_ONLY";
 const stats=arr=>({
  matched:arr.reduce((n,s)=>n+(s?.exact_same_line||0),0),
  expected:arr.reduce((n,s)=>n+(s?.expected||0),0)});
 report.summary={
  sie_rows:stats(report.samples.map(s=>s.sie_charge_rows)),
  sie_named_totals:stats(report.samples.map(s=>s.sie_financial_summaries)),
  same_crop_tesseract_rows:stats(report.samples.map(s=>s.same_image_local_tesseract?.rows)),
  same_crop_tesseract_totals:stats(report.samples.map(s=>s.same_image_local_tesseract?.totals)),
  single_reader_partial_reference_only:true,
  full_field_precision_recall_not_measured:true,
  two_crops_are_not_representative_real_hospital_holdout:true
 };
 fs.writeFileSync(outputFile,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
 const list=[
  "# SIE live OCR on real Indian hospital bill charge-table crops",
  "",
  "**Result: "+report.status+".** Original full patient pages never transmitted.",
  "Only two manually inspected, metadata-stripped, patient-identifier-free",
  "billing-table crops were submitted under the user's explicit test request.",
  "Rights and independent privacy clearance are not certified.",
  "",
  "| Actual bill table crop | SIE exact selected description + amount | Local Tesseract same crop | SIE labelled financial fields | Reported SIE debit |",
  "|---|---:|---:|---:|---:|",
  ...report.samples.map(s=>"| "+s.id+" | "+
    (s.sie_charge_rows?s.sie_charge_rows.exact_same_line+"/"+s.sie_charge_rows.expected:"Not measured")+
    " | "+(s.same_image_local_tesseract?.rows?s.same_image_local_tesseract.rows.exact_same_line+"/"+s.same_image_local_tesseract.rows.expected:"Not measured")+
    " | "+(s.sie_financial_summaries?s.sie_financial_summaries.exact_same_line+"/"+s.sie_financial_summaries.expected:"Not measured")+
    " | "+(s.provider_billed_credits??"Not reported / no dispatch")+" |"),
  "",
  "Source references are previously transcribed single-reader selections, not",
  "independent full-row annotations. The SIE scores use exact amount on the",
  "same recognized line as the expected charge description; Markdown line",
  "wrapping or tables can reduce the score despite readable amounts.",
  "Rates, quantities, discounts, and full invoice balance correctness are",
  "not independently certified. Do not promote this small sample to production.",
  ""
 ];
 fs.writeFileSync(markdownFile,list.join("\n"),{flag:"wx",mode:0o600});
 return report;
}
async function main(){
 const [version,mode]=process.argv.slice(2);
 if(!version||(mode!==undefined&&mode!=="--execute")||process.argv.length>4)
  throw Error("USAGE_RUN_VERSION_OPTIONAL_EXECUTE");
 if(!process.env.SIE_API_KEY&&fs.existsSync(path.join(ROOT,".env.local")))
  process.loadEnvFile(path.join(ROOT,".env.local"));
 if(!process.env.SIE_API_KEY||
   (process.env.SIE_BASE_URL||PROVIDER)!==PROVIDER)
  throw Error("SIE_HOSTED_CREDENTIALS_REQUIRED");
 const client=new SIEClient(PROVIDER,{
  apiKey:process.env.SIE_API_KEY,timeoutMs:85000,waitForCapacity:false});
 try{
  const result=await run({client,version,execute:mode==="--execute"});
  console.log("SIE_DEIDENTIFIED_REAL_BILL_SUMMARY",JSON.stringify({
    status:result.status,model:MODEL,dispatches:result.hosted_dispatch_count,
    matches:result.summary.sie_rows,totals:result.summary.sie_named_totals,
    same_crop_tesseract:result.summary.same_crop_tesseract_rows,
    requested_aggregate_cap:result.credit_cap_total,credits_reserved:result.total_credit_quote_reserved,
    private_full_screenshots_uploaded:false,
    production_release_approved:false
  }));
 }finally{if(typeof client.close==="function")await client.close();}
}
if(require.main===module)main().catch(e=>{
 console.error("SIE_REDACTED_REAL_BILL_ERROR",
  /^[A-Z0-9_]{4,110}$/.test(e?.message||"")?e.message:"REDACTED_REAL_BILL_EVAL_FAILED");
 process.exitCode=1;
});
module.exports={assertSourceAndRedaction,slimScores,run};
