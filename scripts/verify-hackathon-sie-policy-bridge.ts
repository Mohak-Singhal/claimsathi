#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Re-run local rules from the immutable, previously hosted Superlinked OCR
 * snapshot. This is additional proof; NOT a new paid SIE inference.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {recordedBridge,approveSyntheticExport,LOCALES,ALLOWED_VARIANTS}=require(
 "../hackathon-sie-policy-bridge");
const root=path.resolve(__dirname,"..");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const assert=(ok,code)=>{if(!ok)throw Error(code);};
function evaluate(){
 const scenarios=[];
 for(const variant of ALLOWED_VARIANTS){
  for(const locale of LOCALES){
   const r=recordedBridge(variant,locale);
   const expected=variant==="complete"?
    "FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED":"CLARIFICATION_REQUIRED";
   assert(r.state===expected,"HACKATHON_BRIDGE_STATUS_UNEXPECTED");
   assert(r.typed_invoice.bill_total_paise==="2800000","HACKATHON_BRIDGE_TOTAL_CHANGED");
   assert(r.typed_invoice.extracted_items.length===6,"HACKATHON_BRIDGE_ROW_COUNT_CHANGED");
   assert(r.sie_inference_triggered_by_this_request===false,
    "HACKATHON_UNBUDGETED_SIE_DISPATCH_FORBIDDEN");
   assert(r.messages.outgoing_claimant===null&&r.messages.outgoing_insurer===null,
    "HACKATHON_NEW_UNGUARDED_MESSAGE_RELEASED");
   assert(r.external_submission_performed===false&&r.financial_commitment_performed===false,
    "HACKATHON_REAL_MONEY_ACTION_FORBIDDEN");
   assert(r.evidence_sources[0].sha256===r.sie_receipts.source_sha256,
    "HACKATHON_OCR_SOURCE_NOT_BOUND");
   if(variant==="complete"){
    assert(r.financial_rule_review.illustrative_after_policy_paise==="1971000",
     "HACKATHON_LINE_CLAUSES_ARITHMETIC_CHANGED");
    const approved=approveSyntheticExport({
     variant,locale,expected_review_digest_sha256:r.review_digest_sha256,
     confirmed:true,reviewer_alias:"Synthetic Judge"
    });
    assert(approved.local_export_only===true &&
     approved.messages.outgoing_claimant===null,
     "HACKATHON_LOCAL_APPROVAL_BOUNDARY_CHANGED");
   }else{
    assert(r.ready_for_local_export===false &&
     r.financial_rule_review.illustrative_after_policy_paise===null,
     "HACKATHON_UNCERTAINTY_NOT_HELD");
   }
   scenarios.push({
    variant,locale,typed_items:r.typed_invoice.extracted_items.length,
    source_billed_total_paise:r.typed_invoice.bill_total_paise,
    source_invoice_reference:r.typed_invoice.invoice_reference,
    status:r.state,
    hold_reason:r.financial_rule_review.reason||null,
    illustrative_after_policy_paise:r.financial_rule_review.illustrative_after_policy_paise||null,
    source_image_sha256:r.evidence_sources[0].sha256,
    recorded_sie_ocr_sha256:r.evidence_sources[1].sha256,
    fictional_policy_sha256:r.evidence_sources[2].sha256,
    fictional_prior_history_sha256:r.evidence_sources[3]?.sha256||null,
    matched_clause_ids:r.financial_rule_review.rows.map(x=>x.selected_fictional_clause?.id||null),
    match_statuses:r.financial_rule_review.rows.map(x=>x.terminology?.match_status||"UNKNOWN"),
    human_approval_required:r.human_approval_required,
    local_export_acknowledgement_possible:r.ready_for_local_export,
    new_hosted_sie_calls:0,
    new_guard_model_calls:0,
    outgoing_messages_released:0,
    insurer_submission:false,payout_performed:false
   });
  }
 }
 const old=JSON.parse(fs.readFileSync(path.join(root,"public",
  "hackathon-recorded-evidence.json"),"utf8"));
 assert(old.synthetic_only===true&&old.cases.length===5&&
  old.acceptance_checks.pass===47,"HACKATHON_HISTORICAL_FIVE_CASE_SOURCE_INVALID");
 const ablation=JSON.parse(fs.readFileSync(path.join(root,
  "docs/hackathon-submission/matching-ablation.json"),"utf8"));
 assert(ablation.metrics.lexical_token_overlap.correct===25 &&
  ablation.metrics.sie_reranker.correct===37,
  "HACKATHON_TERMINOLOGY_BASELINE_CHANGED");
 return {
  schema:"claimsathi-bridge-proof-v1",
  synthetic_only:true,
  historical_hosted_sie_cases:5,
  historical_hosted_sie_acceptance:{pass:47,total:47},
  historical_ocr_case_id:"case-02-messy-references",
  processing_mode:"RECORDED_HOSTED_SIE_OUTPUT_TO_FRESH_LOCAL_RULES",
  test_variants:ALLOWED_VARIANTS,
  languages:LOCALES,
  evaluated_synthetic_variations:scenarios.length,
  source_line_items_from_original_recorded_sie_ocr:6,
  fictional_billed_total_paise:"2800000",
  fictional_after_rules_paise:"1971000",
  insurer_payable_paise:null,
  new_paid_calls:0,new_provider_guards:0,
  direct_outgoing_messages:0,real_insurer_submissions:0,money_committed:false,
  prior_42_case_comparison:{
   lexical_top1:25,sie_rerank_top1:37,total:42,
   rerank_errors:5,scores_are_calibrated_probabilities:false
  },
  scenarios
 };
}
if(require.main===module){
 try{
  const result=evaluate();
  const target=path.join(root,"docs/hackathon-submission",
   "source-to-policy-proof.json");
  const bytes=Buffer.from(JSON.stringify(result,null,2)+"\n");
  fs.writeFileSync(target,bytes);
  console.log(JSON.stringify({
   status:"HISTORICAL_SIE_TO_CURRENT_FICTIONAL_POLICY_BRIDGE_VERIFIED",
   scenario_variations:result.evaluated_synthetic_variations,
   source_rows:result.source_line_items_from_original_recorded_sie_ocr,
   historical_five_cases:result.historical_hosted_sie_cases,
   historical_case_checks:result.historical_hosted_sie_acceptance,
   fictional_result_paise:result.fictional_after_rules_paise,
   new_paid_calls:0,
   output_sha256:hash(bytes),
   output:target
  }));
 }catch(e){
  console.error("HACKATHON_BRIDGE_VERIFICATION_BLOCKED:"+e.message);
  process.exitCode=2;
 }
}
module.exports={evaluate};
