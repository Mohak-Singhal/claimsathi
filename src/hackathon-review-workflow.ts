// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * Stateless reviewer correction + exact digest re-evaluation for the fictional
 * SIE-backed sample. The original SIE OCR and PNG are NEVER modified.
 *
 * No real-insurer or patient data; local synthetic JSON export only.
 * Human-attested category mappings are NOT promoted to model confidence.
 * Corrections of monetary amounts never authorize an export unless separately
 * supported by source evidence (not implemented in this synthetic demo).
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {recordedBridge,loadRecorded,parseSIEOcr,ALLOWED_VARIANTS,LOCALES}=
 require("./hackathon-sie-policy-bridge");
const {evaluateFictionalPolicy}=require("./fictional-policy-demo");
const {paise}=require("./financial-ledger");
const root=PROJECT_ROOT;
const fixture=path.join(root,"data","hackathon-fictional");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const need=(ok,code)=>{if(!ok)throw Error(code);};
const PERSON=/^[A-Za-z0-9 _-]{2,40}$/;
const NOTE=/^[^<>\u0000-\u001f]{24,350}$/u;
const ID=/^OCR-([1-9][0-9]?)$/;
const MONEY=/^(?:0|[1-9][0-9]{0,8})\.[0-9]{2}$/;
function validateCorrections(corrections,originalItems,policy){
 need(Array.isArray(corrections)&&corrections.length<=originalItems.length,
  "REVIEW_CORRECTIONS_TOO_MANY");
 const lineMap=new Map(originalItems.map(x=>[x.line_id,x]));
 const clauses=new Map(policy.clauses.map(x=>[x.id,x]));
 const seen=new Set(),changes=[];
 for(const c of corrections){
  need(c&&typeof c==="object"&&!Array.isArray(c)&&
   Object.keys(c).every(k=>["line_id","kind","category","clause_id",
    "amount_rupees","reviewer_alias","evidence_note"].includes(k)) &&
   typeof c.line_id==="string"&&ID.test(c.line_id)&&
   lineMap.has(c.line_id)&&!seen.has(c.line_id),
   "REVIEW_CORRECTION_INVALID_LINE");
  seen.add(c.line_id);
  need(typeof c.reviewer_alias==="string"&&PERSON.test(c.reviewer_alias)&&
   typeof c.evidence_note==="string"&&NOTE.test(c.evidence_note),
   "REVIEW_ATTESTATION_REQUIRED");
  const original=lineMap.get(c.line_id);
  if(c.kind==="category"){
   need(typeof c.category==="string"&&typeof c.clause_id==="string"&&
    !("amount_rupees" in c)&&clauses.get(c.clause_id)?.category===c.category,
    "REVIEW_CATEGORY_MUST_HAVE_EXACT_FICTIONAL_CLAUSE");
   need(original.description.length>0&&original.description.length<=80,
    "REVIEW_ORIGINAL_ALIAS_UNSUPPORTED");
   changes.push({kind:"category",line_id:c.line_id,
    original_description:original.description,category:c.category,
    clause_id:c.clause_id,
    reviewer_alias:c.reviewer_alias,evidence_note:c.evidence_note,
    was_hosted_sie_prediction:false,
    human_attestation_not_original_source_truth:true});
  }else if(c.kind==="amount"){
   need(typeof c.amount_rupees==="string"&&MONEY.test(c.amount_rupees)&&
    !("category" in c)&&!("clause_id" in c)&&
    paise(c.amount_rupees)>=0n && paise(c.amount_rupees)<=100000000000n &&
    c.amount_rupees!==original.amount_rupees,
    "REVIEW_AMOUNT_CORRECTION_INVALID");
   changes.push({kind:"amount",line_id:c.line_id,
    original_ocr_rupees:original.amount_rupees,
    proposed_rupees:c.amount_rupees,
    reviewer_alias:c.reviewer_alias,evidence_note:c.evidence_note,
    amount_not_verified_against_independent_source:true});
  }else need(false,"REVIEW_CORRECTION_KIND_UNSUPPORTED");
 }
 return changes;
}
function prepareReview({variant="without-alias",locale="en",corrections=[]}={}){
 need(ALLOWED_VARIANTS.includes(variant),"REVIEW_VARIANT_UNSUPPORTED");
 need(LOCALES.includes(locale),"REVIEW_LOCALE_UNSUPPORTED");
 const original=recordedBridge(variant,locale);
 const {record}=loadRecorded();
 const parsed=parseSIEOcr(record.ocr_text);
 const sourcePolicyBytes=fs.readFileSync(path.join(fixture,"sie-case2-policy.json"));
 const policy=JSON.parse(sourcePolicyBytes);
 if(variant==="without-alias")policy.local_aliases=[];
 const changes=validateCorrections(corrections,parsed.items,policy);
 const items=structuredClone(parsed.items);
 for(const change of changes){
  const row=items.find(i=>i.line_id===change.line_id);
  if(change.kind==="category"){
   const existing=policy.local_aliases.find(alias=>
    alias.phrase.trim().toUpperCase()===row.description.trim().toUpperCase());
   need(!existing,"REVIEW_CANNOT_OVERRIDE_VERIFIED_POLICY_ALIAS");
   policy.local_aliases.push({
    phrase:row.description,category:change.category,
    basis:"reviewer_confirmed_fictional_alias",
    evidence_text:"For the fictional review only, a human explicitly attests that the source term maps to the named versioned fictional clause. This is not an automated model match.",
    reviewer_alias:change.reviewer_alias,
    reviewer_evidence_note:change.evidence_note
   });
  }else{
   row.amount_rupees=change.proposed_rupees;
   row.unit_amount_rupees=change.proposed_rupees;
  }
 }
 const changedAmounts=changes.some(c=>c.kind==="amount");
 const reviewerPolicyBytes=Buffer.from(JSON.stringify(policy,null,2)+"\n");
 const invoice={
  synthetic_only:true,policy_id:policy.policy_id,
  invoice_id:parsed.invoice_id,
  source_invoice_reference:parsed.source_invoice_reference,
  date:null,bill_total_rupees:parsed.bill_total_rupees,items
 };
 const policySource={
  reference:changes.some(c=>c.kind==="category")?
   "human-attested-fictional-policy-revision.json":
   variant==="without-alias"?"derived-policy-without-alias.json":"sie-case2-policy.json",
  sha256:sha(reviewerPolicyBytes)
 };
 const invoiceSource={reference:"bill-photo.png",sha256:record.source_sha256};
 const hasDuplicate=variant==="duplicate";
 let evaluated;
 if(variant==="unverified-policy"){
  evaluated={status:"CLARIFICATION_REQUIRED",reason:"POLICY_VERSION_UNVERIFIED",
   clarifications:["The fictional schedule/version is not verified."],
   illustrative_after_policy_paise:null,rows:[],clauses_executed:false};
 }else if(changedAmounts){
  // Always hold amount edits unless there is verifiable independent source
  // evidence and a second exact-total reconciliation; this page has neither.
  evaluated={status:"CLARIFICATION_REQUIRED",
   reason:"REVIEWED_AMOUNT_REQUIRES_INDEPENDENT_SOURCE_EVIDENCE",
   clarifications:["The proposed amount differs from historical hosted OCR. Attach independently verified source evidence and reconcile the invoice total before any approval."],
   illustrative_after_policy_paise:null,rows:[],clauses_executed:false};
 }else{
  const prior=hasDuplicate?[{invoice_id:parsed.invoice_id,reimbursed_rupees:"1000.00"}]:[];
  evaluated=evaluateFictionalPolicy({
   policy,invoice,policySource,invoiceSource,
   priorSettlements:prior,locale
  });
 }
 const canExport=evaluated.status==="FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED" &&
   !hasDuplicate&&!changedAmounts&&variant!=="unverified-policy";
 const digest=sha(Buffer.from(JSON.stringify({
  original_sha:record.source_sha256,
  ocr_sha:record.ocr_text_sha256,original_digest:original.review_digest_sha256,
  policy_sha:policySource.sha256,changes,variant,locale,
  evaluation:evaluated
 })));
 return {
  schema:"claimsathi-corrected-fictional-review-v1",
  synthetic_only:true,variant,locale,
  original_ocr_mode:"RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE",
  original_recorded_ocr_sha256:record.ocr_text_sha256,
  original_invoice_image_sha256:record.source_sha256,
  original_package_review_digest_sha256:original.review_digest_sha256,
  revision_digest_sha256:digest,
  policy_revision_sha256:policySource.sha256,
  proposed_corrections:changes,
  corrections_are_human_attestations_not_sie_inferences:true,
  original_ocr_amount_total_paise:paise(parsed.bill_total_rupees).toString(),
  independently_verified_amount_correction:false,
  evaluated_fictional_policy:evaluated,
  reviewer_action:"RECALCULATED_FICTIONAL_REVIEW_NOT_INSURER_COVERAGE",
  ready_for_local_export:canExport,
  local_package_approval_status:"PENDING_HUMAN_CONFIRMATION",
  external_submission_performed:false,financial_commitment_performed:false,
  insurer_payable_paise:null,
  outgoing_messages:{claimant:null,insurer:null},
  new_hosted_sie_calls:0,new_sie_guards:0
 };
}
function approveReview({variant,locale,corrections,
 expected_revision_digest_sha256,confirmed,reviewer_alias}){
 need(confirmed===true,"REVIEW_EXPLICIT_CONFIRMATION_REQUIRED");
 need(typeof reviewer_alias==="string"&&PERSON.test(reviewer_alias),
  "REVIEW_APPROVER_ALIAS_INVALID");
 const current=prepareReview({variant,locale,corrections});
 need(typeof expected_revision_digest_sha256==="string"&&
   /^[0-9a-f]{64}$/.test(expected_revision_digest_sha256) &&
   expected_revision_digest_sha256===current.revision_digest_sha256,
  "REVIEW_STALE_OR_MISMATCHED_REVISION");
 need(current.ready_for_local_export===true,
  "REVIEW_UNRESOLVED_CORRECTIONS_CANNOT_EXPORT");
 return {
  ...current,local_package_approval_status:"SYNTHETIC_CORRECTED_REVIEW_ACKNOWLEDGED_FOR_LOCAL_EXPORT",
  local_reviewer_alias:reviewer_alias,local_export_only:true,
  external_submission_performed:false,financial_commitment_performed:false,
  insurer_payable_paise:null,
  outgoing_messages:{claimant:null,insurer:null}
 };
}
module.exports={prepareReview,approveReview,validateCorrections};
