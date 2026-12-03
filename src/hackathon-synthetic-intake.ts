// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * Fresh OFFLINE synthetic OCR-transcript stress harness, independent of the
 * frozen hosted-SIE evidence. Three invented invoice-layout text formats and
 * Hindi Devanagari numerals are supported.
 *
 * This parser does NOT claim to perform image OCR or a new SIE model call.
 * No patient names, source uploads or real insurance decisions are accepted.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {paise}=require("./financial-ledger");
const {evaluateFictionalPolicy}=require("./fictional-policy-demo");
const root=PROJECT_ROOT;
const fixture=path.join(root,"data","hackathon-fictional");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const need=(v,code)=>{if(!v)throw Error(code);};
const NUMERALS="०१२३४५६७८९";
const normalizeDigits=s=>s.replace(/[०-९]/gu,c=>String(NUMERALS.indexOf(c)));
function amountRu(s){
 need(typeof s==="string"&&s.length<=25,"INTAKE_AMOUNT_TYPE_INVALID");
 const bare=normalizeDigits(s).replace(/^(?:INR\s*|₹\s*)/iu,"").trim();
 need(/^(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)\.[0-9]{2}$/.test(bare),
  "INTAKE_AMOUNT_AMBIGUOUS");
 const normalized=bare.replaceAll(",","");
 const value=paise(normalized);
 need(value>=0n&&value<=100000000000n,"INTAKE_AMOUNT_OUT_OF_RANGE");
 return normalized;
}
function parseSyntheticTranscript(text){
 need(typeof text==="string"&&text.length>70&&text.length<=18000 &&
  /^# (?:SYNTHETIC|FICTIONAL) (?:ITEMIZED )?(?:HOSPITAL )?BILL\b/i.test(text),
  "INTAKE_REJECT_NON_SYNTHETIC_TRANSCRIPT");
 const ref=/\bBill\s+ref\s*[:#-]?\s*([A-Z0-9/._-]{6,65})/i.exec(text);
 need(ref&&/^[A-Z0-9/._-]+$/i.test(ref[1]),"INTAKE_INVOICE_REF_MISSING");
 const lines=text.split(/\r?\n/u);
 const candidates=[],rowIndexes=[];
 let headingFound=false,format=null,total=null,serial=0;
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line||line.startsWith("#")||/^Bill ref\b/i.test(line))continue;
  if(/^\|\s*(?:Description|Charge|Item)\s*\|/i.test(line) ||
    /^Description\s*\|/i.test(line) ||
    /^Description\tAmount$/i.test(line)){
   headingFound=true;continue;
  }
  if(/^\|?\s*[-:| ]{4,}\s*\|?$/u.test(line))continue;
  let desc,raw,kind;
  const html=/^<tr>\s*<td>([^<>]{2,90})<\/td>\s*<td>([^<>]{2,30})<\/td>\s*<\/tr>$/i.exec(line);
  const pipe=/^\|\s*([^|]{2,90})\s*\|\s*([^|]{2,30})\s*\|\s*$/u.exec(line);
  const tab=/^([^\t]{2,90})\t([^\t]{2,30})$/u.exec(line);
  if(html){[,desc,raw]=html;kind="html";}
  else if(pipe){[,desc,raw]=pipe;kind="pipe";}
  else if(tab){[,desc,raw]=tab;kind="tab";}
  else {
   // Whitelisted introductory/closing metadata only, never silently
   // discard broken financial lines.
   if(/^(?:Hospital|Facility|Synthetic note|Patient reference):\s*[\w -]{2,100}$/i.test(line))
    continue;
   need(false,"INTAKE_UNPARSEABLE_ROW");
  }
  if(format!==null)need(format===kind,"INTAKE_MIXED_OCR_LAYOUTS");
  format=kind;
  desc=desc.trim().replace(/\s+/g," ");
  need(/^[\p{L}\p{M}\p{N} .,/()&+-]{2,80}$/u.test(desc),
   "INTAKE_DESCRIPTION_INVALID");
  const amount=amountRu(raw.trim());
  if(/^TOTAL$/i.test(desc)){
   need(total===null,"INTAKE_DUPLICATE_GRAND_TOTAL");
   total=amount;
  }else{
   need(total===null,"INTAKE_ROWS_AFTER_GRAND_TOTAL");
   serial++;
   candidates.push({
    line_id:"UNSEEN-"+serial,
    description:desc,quantity:1,unit_amount_rupees:amount,
    amount_rupees:amount,source_quantity_verified:false,
    ocr_row_index:i,
    original_ocr_excerpt:line,
    original_source_format:kind
   });
   rowIndexes.push(i);
  }
 }
 need(format!==null&&candidates.length>0&&candidates.length<=40,
  "INTAKE_NO_COMPLETE_LINES");
 need(total!==null,"INTAKE_TOTAL_REQUIRED");
 const sum=candidates.reduce((acc,row)=>acc+paise(row.amount_rupees),0n);
 need(sum===paise(total),"INTAKE_INVOICE_TOTAL_CONFLICT");
 return {
  synthetic_only:true,
  format,source_invoice_reference:ref[1],
  invoice_id:"FS-INV-2026-"+ref[1].replace(/[^A-Za-z0-9]+/g,"-"),
  date:null,original_ocr_text_sha256:hash(Buffer.from(text,"utf8")),
  source_date_verified:false,items:candidates,
  bill_total_rupees:total,
  invoice_row_count:candidates.length,
  schema:"claimsathi-unseen-synthetic-ocr-parser-v1",
  hosted_sie_model_used:false,
  observations:["Text-only fixture parser, not model OCR","No service quantity inferred from aggregated charge rows"]
 };
}
function runSyntheticTranscript({name,locale="en"}={}){
 need(["en","hi","hinglish"].includes(locale),"INTAKE_LOCALE_UNSUPPORTED");
 need(typeof name==="string"&&/^[a-z0-9-]{4,60}$/.test(name),
  "INTAKE_CASE_NAME_INVALID");
 const bundle=JSON.parse(fs.readFileSync(path.join(fixture,"synthetic-ocr-challenges.json"),"utf8"));
 need(bundle.synthetic_only===true&&bundle.schema==="claimsathi-unseen-synthetic-stress-v1"&&
  Array.isArray(bundle.cases),"INTAKE_CHALLENGE_FIXTURE_INVALID");
 const sample=bundle.cases.find(c=>c.name===name);
 need(sample&&typeof sample.ocr_text==="string","INTAKE_UNKNOWN_CHALLENGE");
 let parsed=null,evaluation=null,failure=null;
 try{
  parsed=parseSyntheticTranscript(sample.ocr_text);
  const policyBytes=fs.readFileSync(path.join(fixture,"sie-case2-policy.json"));
  const policy=JSON.parse(policyBytes);
  evaluation=evaluateFictionalPolicy({
   policy,invoice:{
    synthetic_only:true,policy_id:policy.policy_id,
    invoice_id:parsed.invoice_id,source_invoice_reference:parsed.source_invoice_reference,
    date:null,items:parsed.items,bill_total_rupees:parsed.bill_total_rupees
   },
   policySource:{reference:"sie-case2-policy.json",sha256:hash(policyBytes)},
   invoiceSource:{reference:"synthetic-ocr-challenges.json",
    sha256:hash(Buffer.from(sample.ocr_text,"utf8"))},
   locale
  });
 }catch(e){
  need(/^(?:INTAKE_|FICTIONAL_)/.test(e.message),"INTAKE_UNEXPECTED_FAILURE");
  failure=e.message;
 }
 const state=failure?"EXTRACTION_HOLD":evaluation?.status||"UNKNOWN";
 return {
  schema:"claimsathi-unseen-synthetic-stress-report-v1",
  synthetic_only:true,case_name:name,case_intent:sample.intent,
  locale,source_type:"OFFLINE_SYNTHETIC_OCR_TRANSCRIPT_NOT_IMAGE_MODEL",
  source_ocr_sha256:hash(Buffer.from(sample.ocr_text,"utf8")),
  previously_seen_hosted_sie_case:false,
  new_hosted_sie_calls:0,
  invoice:parsed,
  evaluation,
  extraction_hold_reason:failure,
  state,local_export_enabled:false,
  outbound_claimant_message:null,outbound_insurer_message:null,
  actual_insurer_payable_paise:null,financial_commitment:false,
  limitations:[
   "These are newly authored fictional OCR text fixtures, NOT independent hosted-SIE OCR results.",
   "A policy illustration is not an insurer coverage decision.",
   "The challenge harness deliberately has no approval or external communication capability."
  ]
 };
}
function benchmark(){
 const bundle=JSON.parse(fs.readFileSync(path.join(fixture,"synthetic-ocr-challenges.json"),"utf8"));
 const outcomes=bundle.cases.map(c=>{
  const r=runSyntheticTranscript({name:c.name});
  return {name:c.name,intent:c.intent,
   expected_status:c.expected_status,observed_status:r.state,
   expected_hold:c.expected_hold||null,
   observed_hold:r.extraction_hold_reason||r.evaluation?.reason||null,
   check_pass:r.state===c.expected_status &&
    (!c.expected_hold || c.expected_hold===(r.extraction_hold_reason||r.evaluation?.reason)),
   source_sha256:r.source_ocr_sha256,
   new_sie_calls:0}
 });
 return {schema:"claimsathi-unseen-synthetic-stress-benchmark-v1",
  synthetic_only:true,
  test_set_label:"newly authored fictional OCR text, not independently labeled real hospital bills",
  sample_count:outcomes.length,
  passed:outcomes.filter(c=>c.check_pass).length,
  failed:outcomes.filter(c=>!c.check_pass).length,
  fresh_paid_sie_calls:0,
  model_ocr_accuracy_measured:false,
  outcomes};
}
module.exports={parseSyntheticTranscript,runSyntheticTranscript,benchmark};
