"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {evidenceAudit}=require("../src/p0-evidence-audit");
const {prepare}=require("../scripts/p0-prepare-blind-annotation");
const manifest=require("../work/prospective-expense/unlabeled.json");
const insurance=require("../work/public-phase2-4/phase2-qualified-review-template-v1.json");
const privacy=require("../work/public-phase2-4/phase3-authenticity-review-template-v1.json");
const budget=require("../work/release-readiness/sie-spending-authorization-v1.json");
function sample(){
 return {manifest,worksheets:prepare(manifest).worksheets,insurance:structuredClone(insurance),
  privacy:structuredClone(privacy),budget:structuredClone(budget)};
}
test("actual P0 evidence reports missing reviewers, nine expert rule signatures, privacy and spending",()=>{
 const out=evidenceAudit(sample());
 assert.equal(out.case_count,84);
 assert.equal(out.p0_external_gates_closed,false);
 assert.equal(out.submitted_documents_form_complete,false);
 assert.equal(out.independently_verified_by_this_tool,false);
 assert.equal(out.reviewer_evidence.reviewer_a.labeled_cases,0);
 assert.equal(out.insurance.rules_found,9);
 assert.equal(out.insurance.missing_or_incomplete_rules,9);
 assert.ok(out.privacy.issue_codes.includes("PROCESSING_AUTHORITY_MISSING"));
 assert.ok(out.spending.issue_codes.includes("PAYMENT_AUTHORIZATION_NOT_APPROVED"));
});
test("tampered manifest hash or reviewer role cannot be accepted",()=>{
 const evidence=sample();
 evidence.worksheets.reviewer_b.prospective_manifest_canonical_sha256="f".repeat(64);
 const out=evidenceAudit(evidence);
 assert.ok(out.reviewer_evidence.reviewer_b.issue_codes.includes("WORKSHEET_MISSING_OR_MANIFEST_MISMATCH"));
});
test("forged form-level reviewer flags never authorize patient data, paid inference or release",()=>{
 const evidence=sample();
 for(const role of ["reviewer_a","reviewer_b","independent_adjudicator"]){
  const r=evidence.worksheets[role];
  r.verified_reviewer_identity=true;r.reviewer_identity_reference="reference-"+role;
  r.qualifications_reference="qualifications-"+role;r.reviewer_signature_reference="signature-"+role;
  for(const item of r.cases){
   item.proposed_category_id="room_accommodation";
   item.evidence_or_reason="Fictional test reason";item.annotated_at="2026-12-01T00:00:00Z";
  }
 }
 const out=evidenceAudit(evidence);
 assert.equal(out.reviewer_evidence.reviewer_a.complete_for_external_review,true);
 assert.equal(out.independently_verified_by_this_tool,false);
 assert.equal(out.real_patient_processing_authorized,false);
 assert.equal(out.p0_external_gates_closed,false);
});
test("adjudicator handles disagreements only, and blank agreed cases are allowed",()=>{
 const evidence=sample();
 for(const role of ["reviewer_a","reviewer_b","independent_adjudicator"]){
  const sheet=evidence.worksheets[role];
  sheet.verified_reviewer_identity=true;
  sheet.reviewer_identity_reference="identity-"+role;
  sheet.qualifications_reference="qualification-"+role;
  sheet.reviewer_signature_reference="signed-"+role;
 }
 for(const role of ["reviewer_a","reviewer_b"]){
  for(const row of evidence.worksheets[role].cases){
   row.proposed_category_id="room_accommodation";
   row.evidence_or_reason="Fictional example category justification";
   row.annotated_at="2026-12-01T00:00:00Z";
  }
 }
 const agreed=evidenceAudit(evidence);
 assert.equal(agreed.reviewer_agreements,84);
 assert.equal(agreed.reviewer_disagreements,0);
 assert.equal(agreed.reviewer_evidence.independent_adjudicator.complete_for_external_review,true);
 evidence.worksheets.reviewer_b.cases[0].proposed_category_id="icu_charges";
 const disputed=evidenceAudit(evidence);
 assert.equal(disputed.reviewer_disagreements,1);
 assert.ok(disputed.reviewer_evidence.independent_adjudicator.issue_codes.includes("ADJUDICATION_CONFLICTS_OR_MISSING_DECISIONS"));
 evidence.worksheets.independent_adjudicator.cases[0].proposed_category_id="icu_charges";
 evidence.worksheets.independent_adjudicator.cases[0].evidence_or_reason="Adjudicated independently";
 evidence.worksheets.independent_adjudicator.cases[0].annotated_at="2026-12-01T01:00:00Z";
 const resolved=evidenceAudit(evidence);
 assert.equal(resolved.adjudication_conflicts,0);
 assert.equal(resolved.reviewer_evidence.independent_adjudicator.complete_for_external_review,true);
 assert.equal(resolved.p0_external_gates_closed,false);
});
test("duplicate reviewer identity references are flagged",()=>{
 const evidence=sample();
 evidence.worksheets.reviewer_a.reviewer_identity_reference="duplicate-ref";
 evidence.worksheets.reviewer_b.reviewer_identity_reference="duplicate-ref";
 const out=evidenceAudit(evidence);
 assert.ok(out.reviewer_evidence.reviewer_b.issue_codes.includes("REVIEWER_NOT_DISTINCT"));
});
