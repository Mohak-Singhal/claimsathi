// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/** SIE-first OCR on an original fictional INR bill, never private photos.
 * Quote-only by default; --execute performs one capped paid request without retry.
 */
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {SIEClient}=require("@superlinked/sie-sdk");
const {usageMetadata}=require("../src/sie-provider");
const ROOT=path.resolve(__dirname,"..");
const INPUT=path.join(ROOT,"work/ocr-upgrade/sie-hackathon-original-synthetic");
const OUT=path.join(ROOT,"work/ocr-upgrade");
const MODEL="docling:ocr",API="https://api.superlinked.com";
const MAX_MICRO=200000000n;
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
function toMicro(x){
 const s=String(x??"");
 if(!/^\d+(?:\.\d{1,6})?$/.test(s))throw Error("UNPRICED_CREDIT_QUOTE");
 const [a,b=""]=s.split(".");
 return BigInt(a)*1000000n+BigInt((b+"000000").slice(0,6));
}
function fmt(n){return (n/1000000n).toString()+"."+(n%1000000n).toString().padStart(6,"0");}
function outputText(result){
 const direct=result?.data?.markdown??result?.data?.text??result?.text;
 if(typeof direct==="string"&&direct.trim())return direct;
 if(Array.isArray(result?.data?.pages))return result.data.pages.map(x=>x?.markdown||x?.text||"").join("\n");
 return "";
}
function escapeRe(value){
 return String(value).replace(/[-/\\^$*+?.()|[\]{}]/g,"\\$&");
}
function amountRegex(amount){
 const n=Number(amount);
 const options=[n.toFixed(2),n.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}),String(n),n.toLocaleString("en-IN")];
 return new RegExp("(?<![\\d])(?:"+[...new Set(options)].map(escapeRe).join("|")+")(?![\\d])");
}
function scoreSynthetic(text,gold){
 const lines=String(text).replace(/<\/tr>/gi,"\n").replace(/<[^>]+>/g," ").split(/\r?\n/);
 const rows=gold.rows.map(item=>{
  const expected=new RegExp(escapeRe(item.label).replace(/\s+/g,"\\s+"),"i");
  const matches=lines.filter(line=>expected.test(line));
  return {key:hash(item.label).slice(0,12),description_seen:matches.length>0,
   same_line_amount_correct:matches.some(line=>amountRegex(item.total_inr).test(line))};
 });
 const labels={
  subtotal:/SUBTOTAL/i,discount:/DISCOUNT/i,tax:/\bTAX\b/i,grand_total:/GRAND\s*TOTAL/i,
  advance:/ADVANCE\s*PAID/i,balance_due:/BALANCE\s*DUE/i
 };
 const summary=Object.entries(gold.financial).map(([key,value])=>{
  const matches=lines.filter(line=>labels[key].test(line));
  return {key,label_found:matches.length>0,
   same_line_amount_correct:matches.some(line=>amountRegex(value).test(line))};
 });
 return {rows_expected:rows.length,rows_exact_same_line:rows.filter(x=>x.same_line_amount_correct).length,
  financial_fields_expected:summary.length,
  financial_fields_exact_same_line:summary.filter(x=>x.same_line_amount_correct).length,
  row_audit:rows,financial_audit:summary,independently_annotated:false};
}
async function evaluate({client,version,execute}){
 if(!/^phase1-sie-hackathon-bill-v[1-9]\d*$/.test(version||""))
  throw Error("INVALID_RUN_NAME");
 const reportFile=path.join(OUT,version+".json");
 const mdFile=path.join(OUT,version+".md");
 const ledger=path.join(OUT,version+".ledger.jsonl");
 for(const f of [reportFile,mdFile,ledger])if(fs.existsSync(f))throw Error("REPORT_EXISTS_NO_OVERWRITE");
 const gold=JSON.parse(fs.readFileSync(path.join(INPUT,"original-indian-hospital-bill.labels.json"),"utf8"));
 const buffer=fs.readFileSync(path.join(INPUT,"original-indian-hospital-bill.png"));
 if(gold.kind!=="ORIGINAL_SYNTHETIC_NOT_REAL_PATIENT"||
    hash(buffer)!==gold.source_sha256||
    buffer.subarray(0,8).toString("hex")!=="89504e470d0a1a0a")
   throw Error("SOURCE_NOT_ORIGINAL_NONPATIENT_BILL");
 const report={
  kind:"SIE_FIRST_ORIGINAL_FICTIONAL_INDIA_BILL",
  model:MODEL,primary_ocr:"SUPERLINKED_SIE",source_kind:gold.kind,
  original_image_sha256:gold.source_sha256,
  source_patient_count:0,private_screenshots_uploaded:0,
  apple_vision_used:false,hosted_dispatch_count:0,
  one_call_credit_cap:fmt(MAX_MICRO),quote_credits:null,
  actual_debit_credits:null,source_ground_truth_independently_reviewed:false,
  production_approved:false,at:new Date().toISOString(),status:"NOT_QUOTED"
 };
 let quoteMicro=null;
 try{
  const model=await client.getModel(MODEL);
  if(model.state!=="available"||!model.inputs?.includes("image"))throw Error("MODEL_NOT_IMAGE_AVAILABLE");
  report.model_revision=model.revision||null;
  const quote=await client.estimate("/v1/extract/"+encodeURIComponent(MODEL),
   {items:[{images:[{data:buffer.toString("base64"),format:"png"}]}],params:{labels:[]}});
  quoteMicro=toMicro(quote.estimated_credits_decimal??quote.estimated_credits);
  report.quote_credits=fmt(quoteMicro);
  report.rate_book_version=quote.rate_book_version||null;
  report.status=quoteMicro>MAX_MICRO?"QUOTE_OVER_LIMIT_NO_DISPATCH":"SIE_PRIMARY_QUOTED";
 }catch(e){
  report.status="CAPABILITY_OR_ESTIMATE_FAILED_NO_DISPATCH";
  report.error_class=/^[a-zA-Z0-9]{1,50}$/.test(e.name||"")?e.name:"Error";
 }
 fs.mkdirSync(OUT,{recursive:true,mode:0o700});
 fs.writeFileSync(ledger,JSON.stringify({kind:"PRE_DISPATCH",at:new Date().toISOString(),
  model:MODEL,source_sha256:report.original_image_sha256,
  quoted:report.quote_credits,cap:report.one_call_credit_cap,
  approved_to_dispatch:execute,status:report.status})+"\n",{flag:"wx",mode:0o600});
 if(execute&&report.status==="SIE_PRIMARY_QUOTED"){
  fs.appendFileSync(ledger,JSON.stringify({kind:"BEFORE_PAID_DISPATCH",
    at:new Date().toISOString(),model:MODEL,source_sha256:report.original_image_sha256,
    quote_credits:report.quote_credits})+"\n",{mode:0o600});
  report.hosted_dispatch_count=1;
  const started=Date.now();
  try{
   const response=await client.extract(MODEL,{images:[new Uint8Array(buffer)]},
    {labels:[],waitForCapacity:false});
   report.duration_ms=Date.now()-started;
   const usage=usageMetadata(response);
   report.actual_debit_credits=usage.credits_debited;
   report.request_id=usage.request_id;
   report.served_model=response?.model||null;
   if(response?.error){
    report.status="INFERENCE_RESULT_ERROR_BILLING_UNKNOWN_IF_NO_USAGE";
   }else{
    const raw=outputText(response);
    report.ocr_output_sha256=hash(Buffer.from(raw));
    report.ocr_output_character_count=raw.length;
    report.status=raw.trim()?"SIE_PRIMARY_MEASURED_FICTIONAL_ONLY":"SIE_NO_TEXT_RETURNED";
    if(raw.trim())report.synthetic_score=scoreSynthetic(raw,gold);
   }
  }catch(e){
   report.status="DISPATCH_FAILED_BILLING_UNKNOWN";
   report.duration_ms=Date.now()-started;
   report.error_class=/^[a-zA-Z0-9]{1,50}$/.test(e?.name||"")?e.name:"Error";
  }
  fs.appendFileSync(ledger,JSON.stringify({kind:"AFTER_DISPATCH",
    at:new Date().toISOString(),status:report.status,model:MODEL,
    debit_credits:report.actual_debit_credits,
    billing_unknown:report.actual_debit_credits==null})+"\n",{mode:0o600});
 }
 fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+"\n",
  {flag:"wx",encoding:"utf8",mode:0o600});
 const s=report.synthetic_score;
 const lines=[
  "# SIE-first ClaimSathi hackathon OCR test",
  "","**Status:** "+report.status+". Model: **"+MODEL+"**.",
  "Original fictional Indian hospital bill, generated by project script.",
  "No patients, no private screenshots, no Apple Vision dependency.",
  "",
  "| Measure | Observed |","|---|---|",
  "| Host calls | "+report.hosted_dispatch_count+" |",
  "| Estimated SIE credits | "+(report.quote_credits??"Unavailable")+" |",
  "| Provider-reported debit | "+(report.actual_debit_credits??"Unknown/not dispatched")+" |",
  "| Correct same-line fictional service amounts | "+(s?s.rows_exact_same_line+"/"+s.rows_expected:"Not measured")+" |",
  "| Correct same-line fictional summary amounts | "+(s?s.financial_fields_exact_same_line+"/"+s.financial_fields_expected:"Not measured")+" |",
  "",
  "All hosted requests are individually quoted, bounded to 200 SIE credits,",
  "checkpointed in a ledger and never automatically retried or routed to LightOn.",
  "Results are from an original fictional bill, not an independently labeled",
  "real Indian medical claim holdout. Production signoff remains blocked.",""
 ];
 fs.writeFileSync(mdFile,lines.join("\n"),{flag:"wx",encoding:"utf8",mode:0o600});
 return report;
}
async function main(){
 const args=process.argv.slice(2);
 if(args.length<1||args.length>2)throw Error("USAGE_VERSION_OPTIONAL_EXECUTE");
 const [version,mode]=args;
 if(mode!==undefined&&mode!=="--execute")throw Error("INVALID_DISPATCH_FLAG");
 if(!process.env.SIE_API_KEY&&fs.existsSync(path.join(ROOT,".env.local")))
  process.loadEnvFile(path.join(ROOT,".env.local"));
 if(!process.env.SIE_API_KEY||
   (process.env.SIE_BASE_URL||API)!==API)throw Error("SIE_HOSTED_CREDENTIAL_MISSING");
 const client=new SIEClient(API,{apiKey:process.env.SIE_API_KEY,
  timeoutMs:70000,waitForCapacity:false});
 try{
  const result=await evaluate({client,version,execute:mode==="--execute"});
  console.log("SIE_FIRST_HACKATHON",JSON.stringify({
   status:result.status,model:result.model,credits_quoted:result.quote_credits,
   credits_reported:result.actual_debit_credits,dispatches:result.hosted_dispatch_count,
   same_line_bill_rows:result.synthetic_score?.rows_exact_same_line??null,
   expected_bill_rows:result.synthetic_score?.rows_expected??null,
   original_fictional_only:true}));
 }finally{if(typeof client.close==="function")await client.close();}
}
if(require.main===module)main().catch(e=>{
 console.error("SIE_FIRST_EVALUATION_ERROR",
  /^[A-Z0-9_]{4,100}$/.test(e.message||"")?e.message:"SIE_EVALUATION_FAILED");
 process.exitCode=1;
});
module.exports={toMicro,fmt,outputText,amountRegex,scoreSynthetic,evaluate};
