"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluateWorkflow } = require("./workflow-evaluator");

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

test("expense normalization preserves an exact alias and exposes ranking conflict", () => {
  const result = evaluateWorkflow({ id: "messy", sources: [src("bill-photo.png", "hospital_bill", {}, "RMO VIS CHG")], matching: { rows: [
    { source_phrase: "RMO VIS CHG", present_in_source: true, sie: { category: "room charges", score: 0.88 } },
  ] } });
  assert.equal(result.status, "needs_human_mapping");
  assert.equal(result.expense_mappings[0].normalized_category, "medical_records_or_visit_charges");
  assert.equal(result.expense_mappings[0].sie_candidate, "room");
  assert.equal(result.expense_mappings[0].requires_human_confirmation, true);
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
});

test("unsupported evidence holds instead of guessing", () => {
  const result = evaluateWorkflow({ id: "unknown", sources: [] });
  assert.equal(result.status, "ON_HOLD");
  assert.equal(result.policy_decision, null);
  assert.ok(result.questions.length > 0);
});
