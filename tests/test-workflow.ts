// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluateWorkflow, normalizeExpensePhrase, getExpenseCandidates, expenseCatalog } = require("../src/workflow-evaluator");

function src(name, kind, structured, text = "") {
  return { name, kind, source_ref: "fixture/" + name, structured, text };
}

test("complete synthetic source set reaches human review without a coverage decision", () => {
  const row = { id: "complete", sources: [
    src("bill.pdf", "hospital_bill", { patient_name: "Asha Rao", hospital: "Sample Hospital", invoice_number: "I-1", total_bill_rupees: "1000.00", admission_date: "20 Nov 2026", discharge_date: "21 Nov 2026" }),
    src("payment-proof.pdf", "payment_receipt", { invoice_number: "I-1", paid_rupees: "1000.00" }),
    src("discharge-summary.pdf", "discharge_summary", { patient_name: "Asha Rao" }),
    src("policy-schedule.pdf", "policy_schedule", { patient_name: "Asha Rao", policy_number: "SYN-1", uin: "SYN-UIN-1" }, "Coverage period: 1 Jan 2026 to 31 Dec 2026"),
  ] };
  const result = evaluateWorkflow(row, "hi");
  assert.equal(result.status, "ready_for_human_review");
  assert.equal(result.policy_decision, null);
  assert.equal(result.submission_allowed, false);
  assert.ok(result.rule_results.some((r) => r.rule_id === "POLICY-PERIOD-EVIDENCE-01" && r.status === "matched"));
});

test("missing schedule in a Hindi voice case asks for policy clarification and abstains", () => {
  const result = evaluateWorkflow({ id: "ambiguous", sources: [
    src("bill.pdf", "hospital_bill", { invoice_number: "I-2" }),
    src("claimant-request.wav", "other", {}, "मेरे पास पॉलिसी शेड्यूल नहीं है"),
  ] }, "hi");
  assert.equal(result.status, "clarification_required");
  assert.equal(result.extracted_record.policy_number, null);
  assert.match(result.questions[0], /शेड्यूल/);
});

test("RMO invoice shorthand maps to an RMO visit suggestion and exposes ranking conflict", () => {
  const result = evaluateWorkflow({ id: "messy", sources: [src("bill-photo.png", "hospital_bill", {}, "RMO VIS CHG")], matching: { rows: [
    { source_phrase: "RMO VIS CHG", present_in_source: true, sie: { category: "room charges", score: 0.88 } },
  ] } });
  assert.equal(result.status, "needs_human_mapping");
  assert.equal(result.expense_mappings[0].normalized_category, "resident_medical_officer_visits");
  assert.equal(result.expense_mappings[0].sie_candidate, "room_accommodation");
  assert.equal(result.expense_mappings[0].mapping_conflict, true);
  assert.equal(result.expense_mappings[0].requires_human_confirmation, true);
  assert.equal(result.expense_mappings[0].terminology_only, true);
  const assessment = result.expense_assessments[0];
  assert.equal(assessment.expense_id, "EXP-001");
  assert.equal(assessment.original_description, "RMO VIS CHG");
  assert.equal(assessment.assessment, "NEEDS_CLARIFICATION");
  assert.equal(assessment.billed_amount_paise, null);
  assert.equal(assessment.policy_reference.uin, null);
  assert.equal(assessment.matching.conflict, true);
  assert.equal(assessment.matching.score_kind, "raw_model_score_not_calibrated_probability");
  assert.equal(result.submission_allowed, false);
  assert.ok(result.expense_mappings[0].catalog_candidates[0].source_note.includes("user-provided invoice example"));
});

test("whole OCR invoice line retains grounded exact alias despite hosted abstention", () => {
  const source = "SYNTHETIC ITEMIZED BILL Aster Vale Hospital RMO VIS CHG 1,200.00 OR/ PROC 8,500.00";
  const result = evaluateWorkflow({ id: "messy-whole-line", sources: [
    src("bill.png", "hospital_bill", {}, source),
  ], matching: { rows: [{ source_phrase: source, alias_phrase: "RMO VIS CHG", present_in_source: true,
    terminology_selection: { status: "NEEDS_HUMAN_TERMINOLOGY_REVIEW", selected_catalogue_id: null,
      human_confirmation_required: true }, sie: null }] } });
  const mapping = result.expense_mappings[0];
  assert.equal(mapping.terminology_selection.match_status, "EXACT_ALIAS_MATCH");
  assert.equal(mapping.terminology_selection.selected_catalogue_id, "resident_medical_officer_visits");
  assert.equal(mapping.requires_human_confirmation, true);
  assert.equal(mapping.mapping_conflict, false);
  assert.equal(result.policy_decision, null);
  assert.equal(result.submission_allowed, false);
});

test("an explicit alias phrase normalizes while the original bill line stays in the evidence", () => {
  const result = evaluateWorkflow({ id: "alias-input", sources: [src("bill.pdf", "hospital_bill", {}, "RMO VIS CHG : 2 x Rs 900")], matching: { rows: [
    { source_phrase: "RMO VIS CHG : 2 x Rs 900", alias_phrase: "RMO VIS CHG", present_in_source: true, sie: { category: "resident_medical_officer_visits", score: 0.81 } },
  ] } });
  const mapping = result.expense_mappings[0];
  assert.equal(mapping.source_phrase, "RMO VIS CHG : 2 x Rs 900");
  assert.equal(mapping.normalized_category, "resident_medical_officer_visits");
  assert.equal(mapping.sie_candidate, "resident_medical_officer_visits");
  assert.equal(mapping.mapping_conflict, false);
  assert.equal(mapping.evidence[0].value, "RMO VIS CHG : 2 x Rs 900");
  const assessment = result.expense_assessments[0];
  assert.equal(assessment.assessment, "REQUIRES_PROFESSIONAL_REVIEW");
  assert.equal(assessment.billed_amount_paise, null, "do not guess unit price or quantity from the description");
  assert.equal(assessment.policy_reference.clause, null, "do not invent a policy clause from a terminology match");
  assert.equal(assessment.evidence[0].value, mapping.source_phrase);
});

test("expense catalog maps requested abbreviations without implying coverage", () => {
  const cases = [
    ["OT CHGS", "operating_theatre_charges"],
    ["ICU BED CHG", "icu_charges"],
    ["ATTND FOOD", "attendant_expenses"],
    ["CBC", "diagnostics"],
  ];
  for (const [phrase, expected] of cases) {
    const result = normalizeExpensePhrase(phrase);
    assert.equal(result.normalized_category, expected);
    assert.equal(result.requires_human_confirmation, true);
    assert.equal(result.terminology_only, true);
  }
  assert.match(expenseCatalog.purpose, /does not define private-policy coverage/i);
});

test("unknown and OCR-corrupted expense text abstain while lexical candidates remain hints", () => {
  const unknown = normalizeExpensePhrase("xq 7vv / ?");
  assert.equal(unknown.normalized_category, null);
  assert.equal(unknown.review_status, "unresolved");
  assert.equal(unknown.match_method, "abstain");

  const ocr = normalizeExpensePhrase("ICU BED CHG 1CU");
  assert.equal(ocr.normalized_category, null);
  assert.equal(ocr.review_status, "unresolved");
  assert.ok(ocr.candidates.length > 0);
  assert.ok(ocr.candidates.every((candidate) => candidate.score_kind === "lexical_token_overlap_not_probability"));
});

test("catalog candidates retain first-party references and do not treat rates as private benefits", () => {
  const candidates = getExpenseCandidates("operation theatre charge");
  assert.equal(candidates[0].category, "operating_theatre_charges");
  assert.ok(candidates[0].source_evidence.some((ref) => ref.source_url === "https://dgehs.delhi.gov.in/sites/default/files/inline-files/cghs_rate.pdf"));
  assert.ok(candidates[0].source_evidence[0].references.some((ref) => ref.page === 315));
});

test("exact previous invoice, hospital and settled amount produce a neutral duplicate hold", () => {
  const result = evaluateWorkflow({ id: "duplicate", sources: [
    src("current-bill.pdf", "hospital_bill", { invoice_number: "I-3", hospital: "Sample Hospital", total_bill_rupees: "500.00" }),
    src("previous-settlement.pdf", "prior_settlement", { invoice_number: "I-3", hospital: "Sample Hospital", reimbursed_rupees: "500.00" }),
  ] });
  assert.equal(result.status, "duplicate_possible_hold");
  assert.equal(result.submission_allowed, false);
  assert.match(result.outgoing_message, /not a fraud finding/);
});

test("partial settlement uses integer paise and a neutral Hinglish query draft", () => {
  const result = evaluateWorkflow({ id: "partial", sources: [
    src("bill.pdf", "hospital_bill", { patient_name: "Mira Das", invoice_number: "I-4", total_bill_rupees: "64,000.00" }),
    src("policy-schedule.pdf", "policy_schedule", { patient_name: "Mira Das", policy_number: "SYN-4", uin: "SYN-UIN-4" }),
    src("settlement-statement.pdf", "settlement_statement", { invoice_number: "I-4", reimbursed_rupees: "INR 58,000.00" }),
  ] }, "hinglish");
  assert.equal(result.status, "review_query_draft");
  assert.equal(result.extracted_record.unexplained_balance_paise, "600000");
  assert.match(result.query_draft, /₹6000\.00/);
  assert.match(result.query_draft, /galat denial/);
  assert.match(result.query_draft, /insurer claims team/i);
  assert.match(result.outgoing_message, /₹6000\.00/);
  assert.notEqual(result.query_draft,result.outgoing_message,
    "claimant update and insurer query must use distinct recipient-specific text");
  assert.doesNotMatch(result.outgoing_message,/galat denial ka aarop/i);
});

test("unsupported evidence holds instead of guessing", () => {
  const result = evaluateWorkflow({ id: "unknown", sources: [] });
  assert.equal(result.status, "ON_HOLD");
  assert.equal(result.policy_decision, null);
  assert.ok(result.questions.length > 0);
});
