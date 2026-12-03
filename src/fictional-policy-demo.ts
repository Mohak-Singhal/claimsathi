// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * STRICTLY FICTIONAL, executable insurance-rule evaluation.
 * Not a real insurer policy. This module never decides admissibility on an
 * actual health claim and does not invoke SIE.
 *
 * The simulator accepts pre-extracted structured records (the same interface
 * that a paid SIE OCR/extract call would populate), not manually entered rules.
 * In unknown, conflicting, or prior-settlement scenarios it abstains.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {paise}=require("./financial-ledger");
const {normalizeExpensePhrase}=require("./workflow-evaluator");

const FIXTURE=path.join(PROJECT_ROOT,"data","hackathon-fictional");
const POLICY="policy.json";
const INVOICE="invoice.json";
const MAX=1000000000000n;
function sha(bytes){return crypto.createHash("sha256").update(bytes).digest("hex");}
function requireValid(ok,code){if(!ok)throw Error(code);}
function paiseOf(s){
 const p=paise(s);
 requireValid(p>=0n&&p<=MAX,"FICTIONAL_AMOUNT_OUT_OF_RANGE");
 return p;
}
function pctBasisPoints(value){
 requireValid(typeof value==="string"&&/^(0|[1-9]\d?)(?:\.\d{1,2})?$/.test(value),
  "FICTIONAL_PERCENT_INVALID");
 const [whole,frac=""]=value.split(".");
 const bp=BigInt(whole)*100n+BigInt(frac.padEnd(2,"0"));
 requireValid(bp<=10000n,"FICTIONAL_PERCENT_OUT_OF_RANGE");
 return bp;
}
function load(){
 const pbytes=fs.readFileSync(path.join(FIXTURE,POLICY));
 const ibytes=fs.readFileSync(path.join(FIXTURE,INVOICE));
 return {
  policy:JSON.parse(pbytes),invoice:JSON.parse(ibytes),
  policySource:{reference:POLICY,sha256:sha(pbytes)},
  invoiceSource:{reference:INVOICE,sha256:sha(ibytes)}
 };
}
function hold(reason,details,sourceRefs=[],rows=[]){
 return {
  synthetic_only:true,kind:"EXECUTABLE_FICTIONAL_POLICY_NOT_REAL_INSURANCE",
  status:"CLARIFICATION_REQUIRED",reason,clarifications:details,
  clauses_executed:false,illustrative_after_policy_paise:null,
  insurer_estimated_payable_paise:null,insurer_approved_payable_paise:null,
  external_submission_performed:false,human_approval_required:true,
  outgoing_guard_status:"NOT_RUN_NO_EXTERNAL_MESSAGE",rows,sources:sourceRefs
 };
}
function evaluateFictionalPolicy({
 policy,invoice,policySource,invoiceSource,priorSettlements=[],
 locale="en"
}){
 const sources=[policySource,invoiceSource];
 requireValid(["en","hi","hinglish"].includes(locale),"FICTIONAL_LOCALE_UNSUPPORTED");
 requireValid(policy?.synthetic_only===true&&invoice?.synthetic_only===true&&
   policy.policy_id==="DEMO-SHIELD-2026"&&
   invoice.policy_id===policy.policy_id &&
   policy.policy_version==="2026-demo-v1","FICTIONAL_EXACT_POLICY_MISMATCH");
 requireValid(Array.isArray(policy.clauses) &&
   policy.clauses.length>=1 && policy.clauses.length<=30,
  "FICTIONAL_CLAUSE_SET_INVALID");
 requireValid(typeof invoice.invoice_id==="string" &&
   /^FS-INV-\d{4}-[A-Za-z0-9-]{1,40}$/.test(invoice.invoice_id) &&
   (invoice.date===null || /^\d{4}-\d{2}-\d{2}$/.test(invoice.date)),
  "FICTIONAL_INVOICE_ID_DATE_INVALID");
 requireValid(Array.isArray(invoice.items)&&invoice.items.length>0&&invoice.items.length<=60,
  "FICTIONAL_INVOICE_LINES_INVALID");
 for(const ref of sources){
  requireValid(typeof ref?.reference==="string"&&/^[\w.-]+$/.test(ref.reference) &&
    /^[0-9a-f]{64}$/.test(ref.sha256),
    "FICTIONAL_DOCUMENT_SOURCE_REQUIRED");
 }
 const seenClause=new Set();
 const clauseByCategory=new Map();
 const billedCategories=new Set();
 // Optional, explicitly listed aliases belong to this exact *fictional*
 // policy version. An OCR abbreviation is never converted by guesswork.
 const policyAliases=new Map();
 for(const alias of policy.local_aliases||[]){
  requireValid(typeof alias.phrase==="string"&&alias.phrase.length<=80 &&
    typeof alias.category==="string"&&
    ["exact_fictional_policy_defined_alias","reviewer_confirmed_fictional_alias"].includes(alias.basis) &&
    typeof alias.evidence_text==="string"&&alias.evidence_text.length>35 &&
    (alias.basis!=="reviewer_confirmed_fictional_alias" ||
     (typeof alias.reviewer_alias==="string" &&
      /^[A-Za-z0-9 _-]{2,40}$/.test(alias.reviewer_alias) &&
      typeof alias.reviewer_evidence_note==="string" &&
      alias.reviewer_evidence_note.length>=24 && alias.reviewer_evidence_note.length<=350)),
    "FICTIONAL_POLICY_ALIAS_INVALID");
  const normalizedAlias=alias.phrase.trim().replace(/\s+/g," ").toUpperCase();
  requireValid(!policyAliases.has(normalizedAlias),"FICTIONAL_POLICY_ALIAS_DUPLICATE");
  policyAliases.set(normalizedAlias,alias);
 }
 for(const clause of policy.clauses){
  requireValid(typeof clause.id==="string"&&!seenClause.has(clause.id) &&
    typeof clause.category==="string" &&
    ["cap_per_unit","cap_total","exclude","allow"].includes(clause.rule) &&
    (clause.grouping_mode===undefined ||
     (clause.rule==="cap_total"&&clause.grouping_mode==="source_order")) &&
    typeof clause.evidence_text==="string" && clause.evidence_text.length>20,
    "FICTIONAL_CLAUSE_INVALID");
  seenClause.add(clause.id);
  requireValid(!clauseByCategory.has(clause.category),"FICTIONAL_CLAUSE_CATEGORY_AMBIGUOUS");
  clauseByCategory.set(clause.category,clause);
 }
 requireValid(typeof policy.deductible?.evidence_text==="string" &&
   typeof policy.copay?.evidence_text==="string",
  "FICTIONAL_DEDUCTIBLE_COPAY_UNSUPPORTED");
 for(const alias of policyAliases.values())
  requireValid(clauseByCategory.has(alias.category),"FICTIONAL_POLICY_ALIAS_WITHOUT_CLAUSE");
 const deductible=paiseOf(policy.deductible.amount_rupees);
 const percent=pctBasisPoints(policy.copay.percent);
 let sum=0n,allowed=0n;
 const allocatedCategoryCaps=new Map();
 const rows=[],seenLines=new Set(),unknown=[];
 const isDuplicate=priorSettlements.some(p=>p?.invoice_id===invoice.invoice_id &&
   typeof p?.reimbursed_rupees==="string" && paiseOf(p.reimbursed_rupees)>0n);
 for(const item of invoice.items){
  requireValid(typeof item.line_id==="string"&&!seenLines.has(item.line_id) &&
    item.line_id.length<=30 && typeof item.description==="string" &&
    item.description.length>0 && item.description.length<=160 &&
    Number.isInteger(item.quantity)&&item.quantity>0&&item.quantity<=100,
    "FICTIONAL_LINE_INVALID");
  seenLines.add(item.line_id);
  const billed=paiseOf(item.amount_rupees);
  const unit=paiseOf(item.unit_amount_rupees);
  requireValid(unit*BigInt(item.quantity)===billed,"FICTIONAL_LINE_TOTAL_MISMATCH");
  sum+=billed;
  const candidate=normalizeExpensePhrase(item.description);
  const literalAlias=policyAliases.get(item.description.trim().replace(/\s+/g," ").toUpperCase());
  const exact=literalAlias || (candidate.normalized_category &&
    ["exact_catalog_alias","invoice_framed_catalog_alias"].includes(candidate.match_method));
  const selectedCategory=literalAlias?.category||candidate.normalized_category;
  const clause=exact?clauseByCategory.get(selectedCategory):null;
  // A per-admission cap must NOT silently reset on a second bill row.
  // Without an explicit grouping allocation rule, hold for review instead.
  if(clause?.rule==="cap_total" && billedCategories.has(clause.category) &&
     clause.grouping_mode!=="source_order")
    unknown.push(item.line_id);
  if(clause)billedCategories.add(clause.category);
  const repeatedCap=clause?.rule==="cap_total"&&unknown.includes(item.line_id);
  let covered=null,adjustment=null,reason="No exact terminology match or exact fictional clause; ask a reviewer.";
  if(clause && !repeatedCap){
   if(clause.rule==="exclude")covered=0n;
   if(clause.rule==="allow")covered=billed;
   if(clause.rule==="cap_total") {
    const cap=paiseOf(clause.cap_rupees);
    const consumed=clause.grouping_mode==="source_order"?
      (allocatedCategoryCaps.get(clause.category)||0n):0n;
    const remaining=consumed<cap?cap-consumed:0n;
    covered=billed<remaining?billed:remaining;
    if(clause.grouping_mode==="source_order")
     allocatedCategoryCaps.set(clause.category,consumed+covered);
   }
   if(clause.rule==="cap_per_unit") {
    // Unverified OCR row aggregation is NOT proof of a room-night count.
    // A per-unit cap cannot be executed until quantity evidence exists.
    if(item.source_quantity_verified===false){
     unknown.push(item.line_id);
     covered=null;
    }else{
     const cap=paiseOf(clause.cap_rupees)*BigInt(item.quantity);
     covered=billed<cap?billed:cap;
    }
   }
   if(covered!==null){
    adjustment=billed-covered;
    allowed+=covered;
    reason=clause.evidence_text;
   }else reason="Per-unit cap requires independently verified service quantity; OCR aggregate count was not verified.";
  }else if(!repeatedCap) unknown.push(item.line_id);
  rows.push({
   line_id:item.line_id,original_description:item.description,quantity:item.quantity,
   billed_amount_paise:billed.toString(),
   terminology:{selected_catalogue_id:exact?selectedCategory:null,
    match_status:literalAlias?.basis==="reviewer_confirmed_fictional_alias"?
      "REVIEWER_CONFIRMED_FICTIONAL_ALIAS":
      literalAlias?"EXACT_FICTIONAL_POLICY_ALIAS":exact?"EXACT_ALIAS_MATCH":"ABSTAIN",
    confidence_kind:literalAlias?.basis==="reviewer_confirmed_fictional_alias"?
      "human_attested_fictional_mapping_not_model_probability":
      literalAlias?"exact_policy_defined_alias_not_probability":
      exact?"verified_catalogue_alias_not_probability":"NO_CALIBRATED_CONFIDENCE",
    policy_alias_basis:literalAlias?.evidence_text||null,
    reviewer_attestation:literalAlias?.basis==="reviewer_confirmed_fictional_alias"?
     {reviewer_alias:literalAlias.reviewer_alias,
      evidence_note:literalAlias.reviewer_evidence_note,
      status:"HUMAN_ATTESTATION_NOT_SOURCE_PROOF"}:null,
    human_confirmation_required:true,
    candidate_list:candidate.candidates.slice(0,3).map(c=>({
      category:c.category,score:c.score,score_kind:c.score_kind
    }))},
   selected_fictional_clause:clause && !repeatedCap&&covered!==null?{
    id:clause.id,rule:clause.rule,grouping_mode:clause.grouping_mode||null,
    verbatim_evidence_text:clause.evidence_text,
    policy_document_sha256:policySource.sha256,policy_source_reference:policySource.reference
   }:null,
   invoice_document_sha256:invoiceSource.sha256,
   invoice_source_reference:invoiceSource.reference,
   illustrative_line_allowed_paise:covered===null?null:covered.toString(),
   illustrative_line_reduction_paise:adjustment===null?null:adjustment.toString(),
   status:clause && !repeatedCap&&covered!==null?"FICTIONAL_RULE_APPLIED":"REQUIRES_CLARIFICATION",
   explanation:reason
  });
 }
 const claimedTotal=paiseOf(invoice.bill_total_rupees);
 requireValid(sum===claimedTotal,"FICTIONAL_INVOICE_GRAND_TOTAL_MISMATCH");
 if(isDuplicate) return hold("DUPLICATE_SETTLEMENT_POSSIBLE",
   ["A settlement with the same invoice ID was found. Check the prior insurer record before creating another claim."],
   sources,rows);
 if(unknown.length)return hold("UNMATCHED_BILL_LINES",
   unknown.map(id=>"Please identify bill line "+id+" and its exact policy clause before any illustration."),
   sources,rows);
 const afterDeductible=allowed>deductible?allowed-deductible:0n;
 const copay=(afterDeductible*percent+5000n)/10000n;
 const afterCopay=afterDeductible-copay;
 const intro=locale==="hi"?"यह केवल काल्पनिक पॉलिसी गणना है। वास्तविक बीमा भुगतान तय नहीं हुआ है।":
  locale==="hinglish"?"Ye sirf fictional policy ka calculation hai. Real insurance payout decide nahi hua.":
  "This is an executable fictional-policy illustration, not a real insurer payout decision.";
 const reviewText=intro+" Human reviewer must approve the package.";
 return {
  synthetic_only:true,kind:"EXECUTABLE_FICTIONAL_POLICY_NOT_REAL_INSURANCE",
  status:"FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED",
  policy_id:policy.policy_id,policy_version:policy.policy_version,
  invoice_id:invoice.invoice_id,
  source_invoice_reference:invoice.source_invoice_reference||invoice.invoice_id,
  invoice_date:invoice.date,locale,
  missing_fields:invoice.date===null?["invoice_date"]:[],
  source_date_unknown:invoice.date===null,
  sources,rows,
  clauses_executed:true,matching_unknown_count:0,
  billed_total_paise:claimedTotal.toString(),
  after_line_caps_and_exclusions_paise:allowed.toString(),
  deductible_paise:deductible.toString(),
  after_deductible_paise:afterDeductible.toString(),
  copay_basis_points:percent.toString(),
  illustrative_copay_paise:copay.toString(),
  illustrative_after_policy_paise:afterCopay.toString(),
  calculation_steps:[
   {operation:"LINE_CLAUSES",before_paise:claimedTotal.toString(),
    after_paise:allowed.toString(),source_policy_sha256:policySource.sha256},
   {operation:"DEDUCTIBLE",before_paise:allowed.toString(),
    adjustment_paise:(allowed-afterDeductible).toString(),
    after_paise:afterDeductible.toString(),clause_id:policy.deductible.id,
    evidence_text:policy.deductible.evidence_text},
   {operation:"COPAY",before_paise:afterDeductible.toString(),
    adjustment_paise:copay.toString(),after_paise:afterCopay.toString(),
    clause_id:policy.copay.id,evidence_text:policy.copay.evidence_text}
  ],
  insurer_estimated_payable_paise:null,insurer_approved_payable_paise:null,
  outgoing_message:null,
  claimant_message_draft_for_review_only:reviewText,
  outgoing_guard_status:"NOT_RUN_NO_EXTERNAL_MESSAGE",
  human_approval_required:true,external_submission_performed:false,
  note:"All figures apply solely to a deliberately invented fictional plan, not to any real HDFC, Star or other insurance policy. The wording preview is held and not released as a guarded outward message."
 };
}
function localDemo(variant="complete",locale="en"){
 if(!["complete","unclear","duplicate","unmatched"].includes(variant))
  throw Error("FICTIONAL_DEMO_VARIANT_UNSUPPORTED");
 const loaded=load();
 const invoice=structuredClone(loaded.invoice);
 if(variant==="unclear")invoice.policy_id="DEMO-POLICY-VERSION-UNKNOWN";
 if(variant==="unmatched")invoice.items[2].description="UNIDENTIFIABLE TREATMENT XYZ";
 if(variant==="unmatched" || variant==="unclear"){
  // This is a derived fictional scenario. Its source hash must not pretend to
  // be the unchanged original input bytes.
  loaded.invoiceSource={
   reference:"generated-"+variant+"-fictional-invoice.json",
   sha256:sha(Buffer.from(JSON.stringify(invoice)))
  };
 }
 const prior=variant==="duplicate"?[{
   invoice_id:invoice.invoice_id,reimbursed_rupees:"1000.00"
 }]:[];
 if(variant==="unclear")return hold("POLICY_VERSION_UNVERIFIED",
  ["Supply the exact policy identifier and current schedule; never invent a policy clause."],
  [loaded.policySource,loaded.invoiceSource]);
 return evaluateFictionalPolicy({...loaded,invoice,
  priorSettlements:prior,locale});
}
module.exports={evaluateFictionalPolicy,localDemo};
