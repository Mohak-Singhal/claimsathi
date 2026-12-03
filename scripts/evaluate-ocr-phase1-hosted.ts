// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Phase 1 budget-limited real hosted OCR, on a published Indian CGHS page.
 * Inputs contain no patient records. Never accept inferred monetary values.
 * Create-only evidence, preflight per-model and aggregate credit ceilings.
 * Three live inference calls maximum, sequential, never auto-retry in script.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { SIEClient } = require("@superlinked/sie-sdk");
const { usageMetadata, safeResultText } = require("../src/sie-provider");
function safeMarkdown(result) {
  const text=result?.data?.markdown ?? result?.data?.text ?? result?.text;
  return typeof text==="string"?text:"";
}
const { scoreHostedCghs } = require("./score-hosted-cghs");
const exec = promisify(execFile);
const ROOT = path.resolve(__dirname,"..");
const PUBLIC_SOURCE = path.join(ROOT,"work/ocr-upgrade/indian-cghs-2025.pdf");
const SOURCE_SHA = "85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
const IMAGE_SHA = "104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5";
const MAX_TOTAL_CREDITS = 420n * 1000000n;
const MAX_REQUEST_CREDITS = 250n * 1000000n;
const MODELS = [
  {id:"zai-org/GLM-OCR",option:{labels:[],adapterOptions:{task:"<OCR>"}}},
  {id:"lightonai/LightOnOCR-2-1B",option:{labels:[],adapterOptions:{task:"<OCR>"}}},
  {id:"docling:ocr",option:{labels:[]}}
];
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
function amountMicro(raw) {
  const x=String(raw ?? "");
  if(!/^\d+(?:\.\d{1,6})?$/.test(x)) throw Error("UNPRICED_CREDIT_QUOTE");
  const [left,right=""]=x.split(".");
  return BigInt(left)*1000000n+BigInt((right+"000000").slice(0,6));
}
function formatMicro(x) {
  return (x/1000000n).toString()+"."+(x%1000000n).toString().padStart(6,"0");
}
function paramsForQuote(option) {
  const params = {};
  if(option.labels!==undefined)params.labels=option.labels;
  if(option.adapterOptions!==undefined)params.options=option.adapterOptions;
  return params;
}
function reportMarkdown(report) {
  const lines=[
    "# ClaimSathi hosted OCR Phase 1 — authentic Indian CGHS table",
    "",
    "**Status:** "+report.status+". Not a patient invoice, independent clinical validation, or production accuracy approval.",
    "",
    "All OCR models were offered the **identical 180-DPI PNG of original page 8** from the official 2025 Government of India CGHS medical-rate table. Labels: 25 manually transcribed codes and 75 rupee values (not independently dual-adjudicated).",
    "",
    "| Model | Status | Exact code + three rates | Exact monetary cells | Actual latency (ms) | Reservation ceiling (credits) | Provider-debited credits |",
    "|---|---|---:|---:|---:|---:|---:|"
  ];
  for(const row of report.models) {
    lines.push("| "+row.model+" | "+row.status+" | "+
      (row.metrics?row.metrics.exact_complete_rate_rows+"/25":"—")+" | "+
      (row.metrics?row.metrics.exact_monetary_cells+"/75":"—")+" | "+
      (row.latency_ms??"—")+" | "+
      (row.estimated_credits??"—")+" | "+
      (row.billed_credits_decimal??"unknown")+" |");
  }
  lines.push("", "Per-image hard reservation cap: "+report.budget.per_request_credit_cap+
    " credits; total cap: "+report.budget.aggregate_credit_cap+
    " credits; total quote ceilings reserved for dispatched requests: "+
    report.budget.quoted_ceiling_for_dispatched,
    "",
    "Actual reported charges are taken from SDK request metadata when present. Missing metadata is **unknown, not free**. Provider settle times may differ from wall-clock elapsed time. Errors/holds count as zero recovered rows; no source code O/0 alias or monetary value is silently repaired.",
    "",
    "Text is rendered by each model and scored with a source-row code + three same-line integer amount rule. Alternative Markdown/HTML cell formatting is accepted only when all three source amounts are readable. These results are for a published tariff table and **cannot be interpreted as itemized Indian hospital-bill recall or payable claim accuracy**.",
    "",
    "Previous native PDF text-layer extraction on this same source produced 25/25 original rows (no hosted inference). Do not compare its no-charge born-digital page with hosted raster OCR as a like-for-like operational cost or scan test.",
    "",
    "This experiment does **not** complete independent Phase 1 hospital-bill acceptance. A lawful, de-identified, independently adjudicated *genuine patient invoice corpus* and approved real-document processing arrangements remain outstanding.",
    ""
  );
  return lines.join("\n");
}
function readText(result) {
  const direct=safeMarkdown(result)||safeResultText(result);
  if(typeof direct==="string"&&direct.trim())return direct;
  const pages=result?.data?.pages;
  if(Array.isArray(pages)){
    const s=pages.map(x=>typeof x?.markdown==="string"?x.markdown:
      typeof x?.text==="string"?x.text:"").join("\n");
    if(s.trim())return s;
  }
  return "";
}
function safeError(e) {
  return {error_code:typeof e?.code==="string"&&/^[A-Z0-9_]{2,80}$/.test(e.code)?
    e.code:"INFERENCE_FAILED",
    error_name:/^[A-Z][a-zA-Z0-9]{0,75}$/.test(e?.name||"")?e.name:"Error"};
}
async function main() {
  const name=process.argv[2]||"phase1-hosted-cghs-v1";
  if(!/^phase1-hosted-cghs-v[1-9]\d*$/.test(name))throw Error("INVALID_OUTPUT_NAME");
  const OUT=path.join(ROOT,"work/ocr-upgrade");
  const target=path.join(OUT,name+".json");
  const md=path.join(OUT,name+".md");
  const ledger=path.join(OUT,name+".ledger.jsonl");
  const texts=path.join(OUT,name+"-texts");
  for(const item of [target,md,ledger,texts])
    if(fs.existsSync(item))throw Error("OUTPUT_EXISTS_AND_REFUSING_OVERWRITE");
  if(sha(await fsp.readFile(PUBLIC_SOURCE))!==SOURCE_SHA)throw Error("PUBLIC_SOURCE_HASH_CHANGED");
  if(!process.env.SIE_API_KEY&&fs.existsSync(path.join(ROOT,".env.local")))
    process.loadEnvFile(path.join(ROOT,".env.local"));
  if(!process.env.SIE_API_KEY||
      (process.env.SIE_BASE_URL||"https://api.superlinked.com")!=="https://api.superlinked.com")
    throw Error("OFFICIAL_HOSTED_SIE_CREDENTIALS_REQUIRED");
  const temp=await fsp.mkdtemp(path.join(os.tmpdir(),"claimsathi-phase1-hosted-"));
  let image;
  try {
    await fsp.chmod(temp,0o700);
    const raster=path.join(temp,"public-page-8");
    await exec("pdftoppm",["-f","8","-l","8","-r","180",
      "-singlefile","-png",PUBLIC_SOURCE,raster],{timeout:35000});
    image=await fsp.readFile(raster+".png");
  } finally {await fsp.rm(temp,{recursive:true,force:true});}
  if(sha(image)!==IMAGE_SHA)throw Error("PUBLIC_IMAGE_HASH_CHANGED");
  const client=new SIEClient("https://api.superlinked.com",
    {apiKey:process.env.SIE_API_KEY,timeoutMs:90000,waitForCapacity:false});
  const quoteBody=(option)=>({items:[{images:[{data:image.toString("base64"),format:"png"}]}],
    params:paramsForQuote(option)});
  const preflight=[];
  let totalEstimate=0n;
  // Quotes and metadata are dispatch-free; reserve all three before spending.
  for(const opt of MODELS) {
    const record={model:opt.id,endpoint:"/v1/extract/"+encodeURIComponent(opt.id),
      source_sha256:SOURCE_SHA,image_sha256:IMAGE_SHA, status:"NOT_QUOTED"};
    try {
      const m=await client.getModel(opt.id);
      if(m.state!=="available"||!Array.isArray(m.inputs)||!m.inputs.includes("image"))
        throw Error("MODEL_NOT_AVAILABLE_FOR_IMAGE_INPUT");
      record.model_revision=m.revision||null;
      const body=quoteBody(opt);
      const q=await client.estimate(record.endpoint,body);
      const estimate=amountMicro(q.estimated_credits_decimal??q.estimated_credits);
      record.estimated_credits=formatMicro(estimate);
      record.estimate_microcredits=estimate.toString();
      record.rate_book_version=q.rate_book_version||null;
      record.rate_book_digest=q.rate_book_digest||null;
      record.status=estimate>MAX_REQUEST_CREDITS?"SKIPPED_PER_REQUEST_CAP":
        totalEstimate+estimate>MAX_TOTAL_CREDITS?"SKIPPED_TOTAL_CAP":
        "ELIGIBLE_QUOTED";
      if(record.status==="ELIGIBLE_QUOTED")totalEstimate+=estimate;
    } catch(e) {record.status="QUOTE_OR_CAPABILITY_FAILED";Object.assign(record,safeError(e));}
    preflight.push(record);
  }
  await fsp.mkdir(OUT,{recursive:true,mode:0o700});
  await fsp.mkdir(texts,{recursive:false,mode:0o700});
  await fsp.writeFile(ledger,JSON.stringify({kind:"PRE_DISPATCH_AUDIT",created_at:new Date().toISOString(),
    source_image_sha256:IMAGE_SHA,total_reservation_max:formatMicro(totalEstimate),
    hard_total_credit_cap:formatMicro(MAX_TOTAL_CREDITS),
    hard_per_request_credit_cap:formatMicro(MAX_REQUEST_CREDITS),
    requests:preflight.map(p=>({model:p.model,quoted:p.estimated_credits||null,status:p.status}))})+"\n",
    {flag:"wx",mode:0o600});
  let elapsedReserve=0n, billedKnown=0n, unknownBilledCount=0;
  const results=[];
  for(const plan of preflight) {
    const row={...plan,hosted_dispatch_count:0,patient_data_transmitted:false,
      exact_source_page:true};
    if(plan.status!=="ELIGIBLE_QUOTED"){results.push(row);continue;}
    const amount=BigInt(plan.estimate_microcredits);
    if(elapsedReserve+amount>MAX_TOTAL_CREDITS||
        amount>MAX_REQUEST_CREDITS)throw Error("CREDIT_CAP_INVARIANT_FAILED");
    elapsedReserve+=amount;
    await fsp.appendFile(ledger,JSON.stringify({
      kind:"BEFORE_POTENTIALLY_CHARGEABLE_DISPATCH",
      model:plan.model,quoted_credits:plan.estimated_credits,
      total_reservation_committed:formatMicro(elapsedReserve),
      at:new Date().toISOString()})+"\n",{mode:0o600});
    const started=Date.now();
    row.hosted_dispatch_count=1;
    try {
      const options=MODELS.find(x=>x.id===plan.model).option;
      const result=await client.extract(plan.model,
        {images:[new Uint8Array(image)]}, {...options,waitForCapacity:false});
      row.latency_ms=Date.now()-started;
      if(result?.error){row.status="HOSTED_RESPONSE_ITEM_ERROR";
        row.error_code=/^[A-Z0-9_]{2,80}$/.test(result.error.code||"")?
          result.error.code:"HOSTED_ITEM_ERROR";}
      else {
        const text=readText(result);
        row.returned_content_keys=Object.keys(result?.data||{}).slice(0,25);
        row.output_chars=text.length;
        row.output_sha256=sha(Buffer.from(text,"utf8"));
        row.metrics=scoreHostedCghs(text);
        row.status=text.trim()?"SUCCESS_UNVERIFIED_OCR":"EMPTY_OCR_OUTPUT";
        const pathForText=path.join(texts,plan.model.replace(/[^a-zA-Z0-9_-]/g,"_")+".txt");
        await fsp.writeFile(pathForText,text,{encoding:"utf8",mode:0o600,flag:"wx"});
        row.local_text_path=path.relative(ROOT,pathForText);
      }
      const usage=usageMetadata(result);
      row.usage=usage;
      row.billed_credits_decimal=usage.credits_debited;
      if(usage.credits_debited!=null){
        try{billedKnown+=amountMicro(usage.credits_debited);}
        catch{unknownBilledCount++;}
      }else unknownBilledCount++;
      row.served_model=result?.model||null;
    } catch(e) {
      row.latency_ms=Date.now()-started;
      row.status="HOSTED_DISPATCH_ERROR_BILLING_UNKNOWN";
      Object.assign(row,safeError(e));
      unknownBilledCount++;
    }
    await fsp.appendFile(ledger,JSON.stringify({
      kind:"POST_DISPATCH_RECORDED",model:plan.model,status:row.status,
      reported_credits:row.billed_credits_decimal||null,latency_ms:row.latency_ms,
      output_sha256:row.output_sha256||null,at:new Date().toISOString()})+"\n",{mode:0o600});
    results.push(row);
    console.log("PHASE1_LIVE_OCR_RESULT",JSON.stringify({
      model:row.model,status:row.status,
      rate_rows:row.metrics?.exact_complete_rate_rows??0,
      monetary_cells:row.metrics?.exact_monetary_cells??0,
      latency_ms:row.latency_ms,billed_credits_decimal:row.billed_credits_decimal??null
    }));
  }
  const report={
    schema_version:"1.0",recorded_at:new Date().toISOString(),
    status:"ACTUAL_HOSTED_OCR_PUBLIC_INDIAN_MEDICAL_TARIFF_NOT_HOSPITAL_BILL",
    input: {
      source:"Official CGHS Rate Schedule 2025 public PDF",
      source_url:"https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf",
      original_source_sha256:SOURCE_SHA,page_original:8,image_sha256:IMAGE_SHA,
      raster_dpi:180,real_government_source:true,
      patient_invoices:false,contains_identifiable_patients:false
    },
    reference:{expected_rows:25,expected_amount_cells:75,
      single_author_transcribed_rate_cells:true,
      dual_annotated:false,independent_hospital_bills:false},
    budget:{aggregate_credit_cap:formatMicro(MAX_TOTAL_CREDITS),
      per_request_credit_cap:formatMicro(MAX_REQUEST_CREDITS),
      quoted_ceiling_for_dispatched:formatMicro(elapsedReserve),
      provider_reported_charges_known_sum:formatMicro(billedKnown),
      requests_with_unknown_charge:unknownBilledCount,
      actual_charges_unverified_if_missing_usage:unknownBilledCount>0},
    models:results,dispatch_count:results.reduce((a,r)=>a+r.hosted_dispatch_count,0),
    original_benchmark_not_overwritten:true,
    source_reference_review_required:true,
    real_indian_hospital_bill_validation_completed:false,
    signed_off_for_production:false
  };
  await fsp.writeFile(target,JSON.stringify(report,null,2)+"\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  await fsp.writeFile(md,reportMarkdown(report),{encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("PHASE1_LIVE_COMPLETE",JSON.stringify({
    dispatch_count:report.dispatch_count,budget:report.budget,
    output_json:target,output_md:md}));
  await client.close();
}
if(require.main===module)main().catch(error=>{
  const m=error?.message;
  console.error("PHASE1_HOSTED_EVALUATION_FAILED",
    typeof m==="string"&&/^[A-Z][A-Z0-9_]{3,100}$/.test(m)?m:"UNEXPECTED_ERROR");
  process.exitCode=1;
});
module.exports={amountMicro,formatMicro,paramsForQuote,reportMarkdown,readText};
