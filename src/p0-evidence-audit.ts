// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const crypto=require("node:crypto");
const {assertUnlabeledManifest}=require("./prospective-expense-benchmark");
const {LABELS}=require("./sie-expense-classifier");
const allowed=new Set(require("../data/expense-catalog/catalog.json").categories.map(c=>c.id));
const hash=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const roles=["reviewer_a","reviewer_b","independent_adjudicator"];
function nonempty(x){return typeof x==="string"&&x.trim().length>=3&&x.length<=1024;}
function evidenceAudit({manifest,worksheets,insurance,privacy,budget}){
 assertUnlabeledManifest(manifest);
 if(manifest.cases.length!==84)throw Error("P0_AUDIT_EXPECTED_84_MANIFEST_CASES");
 const fingerprint=hash(manifest),expectedIds=manifest.cases.map(c=>c.id);
 const roleResults={};
 const signatureReferences=new Set();
 const reviewerIds=new Set();
 const assembled={};
 for(const role of roles){
  const sheet=worksheets?.[role];
  const issues=[];
  if(!sheet||sheet.protocol!=="CLAIMSATHI_P0_INDEPENDENT_ANNOTATION_WORKSHEET_V1"||
    sheet.role!==role||sheet.prospective_manifest_canonical_sha256!==fingerprint||
    sheet.case_count!==84||!Array.isArray(sheet.cases)||sheet.cases.length!==84)
   issues.push("WORKSHEET_MISSING_OR_MANIFEST_MISMATCH");
  if(sheet?.model_predictions_visible!==false||sheet?.previous_reviewer_labels_visible!==false)
   issues.push("REVIEWER_BLINDING_NOT_PRESERVED");
  if(JSON.stringify(sheet?.fixed_terminology_catalog_labels)!==JSON.stringify(LABELS))
   issues.push("CATEGORY_CATALOG_CHANGED");
  if(sheet?.verified_reviewer_identity!==true||
     !nonempty(sheet?.reviewer_identity_reference)||!nonempty(sheet?.qualifications_reference))
   issues.push("EXTERNAL_REVIEWER_IDENTITY_UNVERIFIED");
  if(!nonempty(sheet?.reviewer_signature_reference))
   issues.push("REVIEWER_SIGNATURE_MISSING");
  const reviewerReference=sheet?.reviewer_identity_reference;
  if(nonempty(reviewerReference)){
   if(reviewerIds.has(reviewerReference))issues.push("REVIEWER_NOT_DISTINCT");
   reviewerIds.add(reviewerReference);
  }
  if(nonempty(sheet?.reviewer_signature_reference)){
   if(signatureReferences.has(sheet.reviewer_signature_reference))issues.push("DUPLICATED_SIGNATURE_REFERENCE");
   signatureReferences.add(sheet.reviewer_signature_reference);
  }
  const seen=new Set(),labels=new Map();
  for(const [i,row] of (sheet?.cases||[]).entries()){
   const expected=manifest.cases[i];
   if(!expected||row?.case_id!==expected.id||
      row?.fictional_expense_description!==expected.query||
      seen.has(row?.case_id)){
    issues.push("CASES_ORDER_ID_OR_SOURCE_CHANGED");break;
   }
   seen.add(row.case_id);
   if(allowed.has(row.proposed_category_id)){
    if(!nonempty(row.evidence_or_reason)||!nonempty(row.annotated_at))
      issues.push("ANNOTATION_REASON_OR_DATE_MISSING");
    labels.set(row.case_id,row.proposed_category_id);
   }else if(row.proposed_category_id===null){
    if(role!=="independent_adjudicator")issues.push("ANNOTATION_UNRESOLVED_OR_ABSTAINED");
   }else{
    issues.push("UNKNOWN_CATEGORY_ID");
   }
  }
  if(seen.size!==84)issues.push("CASE_COUNT_INCOMPLETE");
  roleResults[role]={format_valid:!issues.includes("WORKSHEET_MISSING_OR_MANIFEST_MISMATCH"),
   complete_for_external_review:issues.length===0,issue_codes:[...new Set(issues)],
   labeled_cases:labels.size,expected_cases:84};
  assembled[role]=labels;
 }
 let agreement=0,disagreement=0,disagreementNotResolved=0;
 for(const id of expectedIds){
  const a=assembled.reviewer_a.get(id),b=assembled.reviewer_b.get(id);
  const adjudicated=assembled.independent_adjudicator.get(id);
  if(!a||!b)continue;
  if(a===b){agreement++;if(adjudicated&&adjudicated!==a)disagreementNotResolved++;}
  else {disagreement++;if(!adjudicated)disagreementNotResolved++;}
 }
 if(disagreementNotResolved){
  const adjudicator=roleResults.independent_adjudicator;
  adjudicator.issue_codes.push("ADJUDICATION_CONFLICTS_OR_MISSING_DECISIONS");
  adjudicator.complete_for_external_review=false;
 }
 const rules=insurance?.rules||[];
 const missingRuleSignoffs=rules.filter(r=>
   !nonempty(r.identity_check_reference)||!nonempty(r.signature_evidence_reference)||
   !nonempty(r.exact_verified_clause_excerpt)||r.source_page_verified===null||
   r.schedule_and_endorsement_applicability_checked!==true||
   r.financial_precedence_reviewed!==true||!nonempty(r.independent_disposition)).length;
 const insuranceIssues=[];
 if(rules.length!==9)insuranceIssues.push("RULE_MANIFEST_NOT_NINE");
 if(missingRuleSignoffs)insuranceIssues.push("INSURANCE_RULE_SIGNOFF_OR_EVIDENCE_MISSING");
 if(insurance?.professional_signoff_verified!==true)insuranceIssues.push("PROFESSIONAL_SIGNOFF_UNVERIFIED");
 const privacyIssues=[];
 if(privacy?.professional_signoff_verified!==true)privacyIssues.push("PRIVACY_EXTERNAL_REVIEW_UNVERIFIED");
 if(!nonempty(privacy?.external_professional_attestation_reference))privacyIssues.push("PRIVACY_ATTESTATION_MISSING");
 if(!nonempty(privacy?.consent_and_processing_authority_reference))privacyIssues.push("PROCESSING_AUTHORITY_MISSING");
 if(!Array.isArray(privacy?.checks)||privacy.checks.length<5||
  privacy.checks.some(c=>c.verified!==true||!nonempty(c.verifier_identity_reference)))
   privacyIssues.push("SOURCE_AND_CUSTODY_CHECKS_INCOMPLETE");
 const spendingIssues=[];
 if(budget?.approved!==true||budget?.approver_verified!==true||
    !nonempty(budget?.operator_approval_reference))spendingIssues.push("PAYMENT_AUTHORIZATION_NOT_APPROVED");
 if(!nonempty(budget?.privacy_processing_permission_reference))spendingIssues.push("VENDOR_PROCESSING_PERMISSION_MISSING");
 if(!nonempty(budget?.requested_total_credit_budget)||!budget?.approved_per_request_caps)
   spendingIssues.push("BUDGET_OR_PER_REQUEST_CAPS_MISSING");
 const evidenceComplete=roles.every(role=>roleResults[role].complete_for_external_review)&&
  disagreementNotResolved===0&&!insuranceIssues.length&&!privacyIssues.length&&!spendingIssues.length;
 // A file can claim signatures/approval without independent identity verification.
 // An offline tool has no authority to attest those claims; always require
 // a separate organizational verifier before changing the release gate.
 return {
  protocol:"CLAIMSATHI_P0_EVIDENCE_COMPLETENESS_AUDIT_V1",
  manifest_sha256:fingerprint,case_count:84,
  reviewer_evidence:roleResults,
  reviewer_agreements:agreement,reviewer_disagreements:disagreement,
  adjudication_conflicts:disagreementNotResolved,
  insurance:{rules_found:rules.length,missing_or_incomplete_rules:missingRuleSignoffs,issue_codes:insuranceIssues},
  privacy:{checks_found:privacy?.checks?.length||0,issue_codes:privacyIssues},
  spending:{issue_codes:spendingIssues},
  submitted_documents_form_complete:evidenceComplete,
  independently_verified_by_this_tool:false,
  insurer_policy_decision_authorized:false,
  real_patient_processing_authorized:false,
  paid_inference_authorized_by_this_tool:false,
  p0_external_gates_closed:false,
  reason:"This local audit validates only file structure and completeness. Professional identities, independent annotations, insurance signoffs, legal authority and payment permissions require authenticated external verification."
 };
}
module.exports={evidenceAudit};
