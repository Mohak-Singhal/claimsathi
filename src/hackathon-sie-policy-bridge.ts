// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * Frozen hosted-SIE OCR -> freshly executed local fictional rules -> JSON review.
 *
 * The OCR text is an exact recorded hosted Superlinked result from a
 * source-hashed fictional PNG. It is NOT a fresh inference on each page load.
 * The same buildFromSIEOutput() boundary accepts newly authorized OCR output
 * later; it never substitutes a fake "live" SIE result.
 *
 * No outgoing message, insurer submission, or money movement exists here.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {paise}=require("./financial-ledger");
const {evaluateFictionalPolicy}=require("./fictional-policy-demo");

const ROOT=PROJECT_ROOT;
const FILES=path.join(ROOT,"data","hackathon-fictional");
const EVIDENCE_FILE=path.join(FILES,"recorded-sie-case2-ocr.json");
const POLICY_FILE=path.join(FILES,"sie-case2-policy.json");
const PUBLIC_SNAPSHOT=path.join(ROOT,"public","hackathon-recorded-evidence.json");
const PINNED_EVIDENCE_SHA="390757be2887260410e06360686be00dd65a8a59f3ad00d34f7409ac631cd25a";
const ALLOWED_VARIANTS=Object.freeze(["complete","without-alias","duplicate","unverified-policy"]);
const LOCALES=Object.freeze(["en","hi","hinglish"]);
const hash=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const requireValid=(ok,code)=>{if(!ok)throw Error(code);};

function loadRecorded(){
 const original=fs.readFileSync(EVIDENCE_FILE);
 requireValid(hash(original)===PINNED_EVIDENCE_SHA,"BRIDGE_FROZEN_OCR_EVIDENCE_TAMPERED");
 const r=JSON.parse(original);
 const preview=JSON.parse(fs.readFileSync(PUBLIC_SNAPSHOT,"utf8"));
 const old=preview.cases.find(c=>c.id==="case-02-messy-references");
 requireValid(
   r.schema==="claimsathi-recorded-sie-ocr-bridge-v1" &&
   r.synthetic_only===true && r.evidence_mode==="RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE" &&
   preview.synthetic_only===true && old &&
   old.source_record_sha256===r.recorded_case_sha256 &&
   old.input_sources.some(s=>s.name==="bill-photo.png"&&s.sha256===r.source_sha256) &&
   r.recorded_run_id===preview.frozen_run_id &&
   r.model_names.includes("lightonai/LightOnOCR-2-1B") &&
   r.model_names.includes("fastino/gliner2-base-v1") &&
   Array.isArray(r.model_run_ids) && r.model_run_ids.length>=1 &&
   r.ocr_text.startsWith("# SYNTHETIC ITEMIZED BILL") &&
   hash(Buffer.from(r.ocr_text,"utf8"))===r.ocr_text_sha256,
   "BRIDGE_RECORDED_HOSTED_PROVENANCE_MISMATCH"
 );
 requireValid(/^data\/evals\/m2\/case-02-messy-references\/bill-photo\.png$/.test(r.source_file),
   "BRIDGE_UNEXPECTED_SOURCE");
 const bytes=fs.readFileSync(path.join(ROOT,r.source_file));
 requireValid(hash(bytes)===r.source_sha256,"BRIDGE_SOURCE_IMAGE_HASH_MISMATCH");
 return {record:r,sourceBytes:bytes};
}

function parseSIEOcr(text){
 requireValid(typeof text==="string"&&text.length<=20000&&
   /^# SYNTHETIC ITEMIZED BILL\b/u.test(text),"BRIDGE_OCR_TEXT_NOT_SYNTHETIC");
 const ref=/\bBill ref\s+([A-Z0-9/._-]{6,70})/i.exec(text);
 requireValid(ref&&ref[1]==="AVH/O/26-77","BRIDGE_UNSUPPORTED_INVOICE_REFERENCE");
 const segments=[...text.matchAll(/<tr>\s*<td>([^<>\n]{1,80})<\/td>\s*<td>([0-9][0-9,.]{0,22})<\/td>\s*<\/tr>/gu)];
 requireValid(segments.length>=2&&segments.length<=30&&
   (text.match(/<tr>/g)||[]).length===segments.length,
   "BRIDGE_OCR_ROW_PARSE_INCOMPLETE");
 const items=[];let total=null;
 const rows=[];
 for(const [i,m] of segments.entries()){
  const desc=m[1].trim(),amount=m[2].trim();
  requireValid(/^(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\.[0-9]{2}$/.test(amount),
   "BRIDGE_OCR_AMOUNT_UNREADABLE");
  const normalized=amount.replace(/,/g,"");
  const cents=paise(normalized);
  requireValid(cents>=0n&&cents<=100000000000n,"BRIDGE_AMOUNT_OUT_OF_RANGE");
  const excerpt=m[0].replace(/\s+/g," ").trim();
  rows.push({ocr_row_index:i,raw_row_excerpt:excerpt,
    source_line_text:desc,source_line_amount_rupees:normalized});
  if(desc==="TOTAL"){
   requireValid(total===null&&i===segments.length-1,"BRIDGE_TOTAL_ROW_NOT_LAST");
   total=cents;
  }else{
   requireValid(total===null&&desc.length>1,"BRIDGE_OCR_UNEXPECTED_TRAILING_ROW");
   const lineId="OCR-"+String(items.length+1);
   items.push({
    line_id:lineId,description:desc,quantity:1,
    unit_amount_rupees:normalized,amount_rupees:normalized,
    original_ocr_row_index:i,original_ocr_excerpt:excerpt,
    source_quantity_verified:false,
    quantity_assumption:"one aggregated invoice row; NOT a confirmed room-night or service-unit count"
   });
  }
 }
 const sum=items.reduce((s,item)=>s+paise(item.amount_rupees),0n);
 requireValid(total!==null && items.length>=1 && sum===total,
   "BRIDGE_OCR_BILL_TOTAL_MISMATCH");
 requireValid(items.some(i=>i.description==="RMO VIS CHG"),
   "BRIDGE_EXPECTED_MESSY_REFERENCE_ABSENT");
 return {source_invoice_reference:ref[1],
  invoice_id:"FS-INV-2026-"+ref[1].replace(/[^A-Za-z0-9]+/g,"-"),
  bill_total_rupees:(total/100n).toString()+"."+(total%100n).toString().padStart(2,"0"),
  items,rows,invoice_date:null,source_fields_missing:["invoice_date"],
  patient_ocr_text_not_used_for_policy:true};
}

function buildFromSIEOutput({
 ocrText,sourceBytes,sourceReference,policy,policyBytes,
 receipt,variant="complete",locale="en",priorSettlements=[],
 priorSettlementSource=null
}){
 requireValid(ALLOWED_VARIANTS.includes(variant),"BRIDGE_VARIANT_UNSUPPORTED");
 requireValid(LOCALES.includes(locale),"BRIDGE_LOCALE_UNSUPPORTED");
 requireValid(Buffer.isBuffer(sourceBytes)&&sourceBytes.length>50&&sourceBytes.length<=10_000_000,
   "BRIDGE_IMAGE_BYTES_INVALID");
 requireValid(typeof sourceReference==="string"&&/^[\w.-]{1,80}$/.test(sourceReference),
   "BRIDGE_SOURCE_REFERENCE_INVALID");
 requireValid(Buffer.isBuffer(policyBytes) && hash(policyBytes)===hash(Buffer.from(JSON.stringify(policy,null,2)+"\n")),
   "BRIDGE_POLICY_BYTES_NOT_CANONICAL");
 requireValid(policy?.synthetic_only===true&&
   policy.policy_id==="DEMO-SHIELD-2026"&&
   policy.policy_version==="2026-demo-v1",
   "BRIDGE_POLICY_VERSION_UNVERIFIED");
 requireValid(receipt?.mode==="RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE" ||
   receipt?.mode==="AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT" ||
   receipt?.mode==="SYNTHETIC_TEST_PROVIDER_NOT_SIE",
   "BRIDGE_SIE_RECEIPT_MISSING");
 requireValid(typeof receipt?.ocr_sha256==="string" &&
   hash(Buffer.from(ocrText,"utf8"))===receipt.ocr_sha256,
   "BRIDGE_OCR_RECEIPT_HASH_MISMATCH");
 if(receipt.mode==="AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT")
  requireValid(Array.isArray(receipt.request_ids) && receipt.request_ids.length>=1 &&
    Array.isArray(receipt.models) && receipt.models.length>=1,
    "BRIDGE_ACTUAL_HOSTED_PROVIDER_RECEIPT_REQUIRED");
 const parsed=parseSIEOcr(ocrText);
 const actualImageSHA=hash(sourceBytes);
 requireValid(receipt.source_sha256===actualImageSHA,
   "BRIDGE_SOURCE_RECEIPT_HASH_MISMATCH");
 const invoice={
  synthetic_only:true,policy_id:policy.policy_id,
  invoice_id:parsed.invoice_id,
  source_invoice_reference:parsed.source_invoice_reference,
  date:null,bill_total_rupees:parsed.bill_total_rupees,items:parsed.items
 };
 const policySource={reference:variant==="without-alias"?
    "derived-policy-without-alias.json":"sie-case2-policy.json",
   sha256:hash(policyBytes)};
 const invoiceSource={reference:sourceReference,sha256:actualImageSHA};
 const evaluation=variant==="unverified-policy"
  ? {
    synthetic_only:true,status:"CLARIFICATION_REQUIRED",reason:"POLICY_VERSION_UNVERIFIED",
    clarifications:["Supply the exact fictional policy schedule before assessing the charges."],
    insurer_estimated_payable_paise:null,insurer_approved_payable_paise:null,
    illustrative_after_policy_paise:null,
    rows:[],sources:[policySource,invoiceSource],
    human_approval_required:true,external_submission_performed:false,
    outgoing_message:null,outgoing_guard_status:"NOT_RUN_NO_EXTERNAL_MESSAGE",
   }
  :evaluateFictionalPolicy({
    policy,invoice,policySource,invoiceSource,locale,priorSettlements
   });
 const mode=receipt.mode;
 const visibleRows=evaluation.rows.map((r,i)=>({
   ...r,
   ocr_source_row_index:parsed.items[i]?.original_ocr_row_index??null,
   ocr_source_excerpt:parsed.items[i]?.original_ocr_excerpt??null,
   extraction_was_local_row_parsing:true
 }));
 const sources=[
  {kind:"image",reference:sourceReference,sha256:actualImageSHA,
   mime:"image/png",provenance:"fictional-original-image"},
  {kind:"ocr_transcript",reference:"recorded-sie-case2-ocr.json",
   sha256:hash(Buffer.from(ocrText,"utf8")),model_names:receipt.models||[],
   provenance:mode},
  {kind:"fictional_policy",reference:policySource.reference,
   sha256:policySource.sha256}
 ];
 if(priorSettlementSource){
  requireValid(priorSettlementSource.reference==="sie-case2-prior-settlement.json"&&
    /^[a-f0-9]{64}$/.test(priorSettlementSource.sha256),
    "BRIDGE_SETTLEMENT_SOURCE_NOT_VERIFIED");
  sources.push({kind:"fictional_prior_settlement",
   reference:priorSettlementSource.reference,
   sha256:priorSettlementSource.sha256,
   provenance:"invented-history-fixture-not-real-insurer-payment"});
 }
 const finance={...evaluation,rows:visibleRows};
 const result={
  schema:"claimsathi-source-linked-approval-package-v1",
  synthetic_only:true,case_id:"case-02-messy-references",
  locale,variant,processing_mode:mode,
  sie_inference_triggered_by_this_request:
   mode==="AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT",
  sie_receipts:{mode,recorded_run_id:receipt.run_id||null,
   request_ids:receipt.request_ids||[],
   model_names:receipt.models||[],source_sha256:receipt.source_sha256,
   ocr_sha256:receipt.ocr_sha256,
   model_guard_for_new_message:"NOT_RUN"},
  source_invoice_reference:parsed.source_invoice_reference,
  typed_invoice:{
   invoice_reference:parsed.source_invoice_reference,invoice_date:null,
   bill_total_paise:paise(parsed.bill_total_rupees).toString(),
   extracted_items:parsed.items.map(item=>({
    line_id:item.line_id,description:item.description,
    amount_paise:paise(item.amount_rupees).toString(),
    ocr_row_index:item.original_ocr_row_index,
    quantity_verified:false
   }))
  },
  evidence_sources:sources,
  source_rows:parsed.rows,
  financial_rule_review:finance,
  guard:{
   claimant:"NOT_RUN_NO_EXTERNAL_MESSAGE",insurer:"NOT_RUN_NO_EXTERNAL_MESSAGE",
   mandatory_before_any_outbound_delivery:true,
   historical_case_claimant_guard_not_reused:true
  },
  messages:{
   outgoing_claimant:null,outgoing_insurer:null,
   draft_for_local_human_review_only:evaluation.claimant_message_draft_for_review_only||null
  },
  state:evaluation.status,
  human_approval_required:true,
  local_package_approval_status:"PENDING_HUMAN_CONFIRMATION",
  external_submission_performed:false,financial_commitment_performed:false,
  insurer_coverage_decision:null,insurer_payable_paise:null,
  limitations:[
   "The OCR was performed by hosted SIE in a prior, synthetic run; this request performs fresh local parsing and rule evaluation only.",
   "The fictional policy is not the original claim's insurer policy. All financial calculations are illustrative only.",
   "The original OCR has no invoice date or verified room-night quantity; do not invent either.",
   "No newly generated message has received an SIE Guard verdict, so no message is released.",
   "Any reviewer click confirms only a local synthetic export, never a real claim or money movement."
  ]
 };
 const digestFields={
  schema:result.schema,variant,locale,receipt:result.sie_receipts,
  sources:result.evidence_sources,finance:result.financial_rule_review
 };
 result.review_digest_sha256=hash(Buffer.from(JSON.stringify(digestFields)));
 result.ready_for_local_export=evaluation.status==="FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED";
 return result;
}

function recordedBridge(variant="complete",locale="en"){
 requireValid(ALLOWED_VARIANTS.includes(variant),"BRIDGE_VARIANT_UNSUPPORTED");
 requireValid(LOCALES.includes(locale),"BRIDGE_LOCALE_UNSUPPORTED");
 const {record,sourceBytes}=loadRecorded();
 const policyBytes=fs.readFileSync(POLICY_FILE);
 const policy=JSON.parse(policyBytes);
 let currentPolicy=policy,currentBytes=policyBytes;
 if(variant==="without-alias"){
  currentPolicy=structuredClone(policy);
  currentPolicy.local_aliases=[];
  currentBytes=Buffer.from(JSON.stringify(currentPolicy,null,2)+"\n");
 }
 const parsed=parseSIEOcr(record.ocr_text);
 let prior=[],priorSettlementSource=null;
 if(variant==="duplicate"){
  const file=fs.readFileSync(path.join(FILES,"sie-case2-prior-settlement.json"));
  const record=JSON.parse(file);
  requireValid(record.synthetic_only===true &&
    record.invoice_id===parsed.invoice_id &&
    record.original_invoice_reference===parsed.source_invoice_reference &&
    record.status==="SETTLED_IN_THIS_SYNTHETIC_SCENARIO",
    "BRIDGE_SETTLEMENT_HISTORY_NOT_SYNTHETIC");
  prior=[{invoice_id:record.invoice_id,
   reimbursed_rupees:record.reimbursed_rupees}];
  priorSettlementSource={
   reference:"sie-case2-prior-settlement.json",sha256:hash(file)
  };
 }
 return buildFromSIEOutput({
  ocrText:record.ocr_text,sourceBytes,
  sourceReference:"bill-photo.png",policy:currentPolicy,
  policyBytes:currentBytes,
  receipt:{
   mode:"RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE",
   run_id:record.recorded_run_id,
   source_sha256:record.source_sha256,
   ocr_sha256:record.ocr_text_sha256,
   models:record.model_names,
   request_ids:record.model_run_ids
  },variant,locale,priorSettlements:prior,priorSettlementSource
 });
}
function approveSyntheticExport({variant="complete",locale="en",
 expected_review_digest_sha256,confirmed,reviewer_alias}){
 requireValid(confirmed===true,"BRIDGE_EXPLICIT_HUMAN_CONFIRMATION_REQUIRED");
 requireValid(typeof reviewer_alias==="string"&&
   /^[A-Za-z0-9 _-]{2,40}$/.test(reviewer_alias),
   "BRIDGE_SYNTHETIC_REVIEWER_ALIAS_INVALID");
 const current=recordedBridge(variant,locale);
 requireValid(typeof expected_review_digest_sha256==="string"&&
   /^[a-f0-9]{64}$/.test(expected_review_digest_sha256) &&
   current.review_digest_sha256===expected_review_digest_sha256,
   "BRIDGE_SOURCE_OR_REVIEW_STATE_STALE");
 requireValid(current.ready_for_local_export===true,
   "BRIDGE_CLARIFICATION_REQUIRED_NO_EXPORT");
 return {
  ...current,
  local_package_approval_status:"SYNTHETIC_REVIEWER_ACKNOWLEDGED_FOR_LOCAL_EXPORT",
  local_reviewer_alias:reviewer_alias,
  review_digest_confirmed:current.review_digest_sha256,
  local_export_only:true,
  insurer_coverage_decision:null,insurer_payable_paise:null,
  messages:{...current.messages,outgoing_claimant:null,outgoing_insurer:null},
  external_submission_performed:false,financial_commitment_performed:false
 };
}
module.exports={
 recordedBridge,approveSyntheticExport,
 buildFromSIEOutput,parseSIEOcr,loadRecorded,ALLOWED_VARIANTS,LOCALES
};
