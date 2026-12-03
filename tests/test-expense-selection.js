"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { selectExpenseTerm, removeInvoiceFraming } = require("../src/expense-selection");
const { normalizeExpensePhrase, getExpenseCandidates, evaluateWorkflow } = require("../src/workflow-evaluator");
const dev = require("../data/evals/insurance-intelligence/expense-dev.json");
const baseline = require("../data/evals/insurance-intelligence/sie-expense-results.json");

test("frozen development aliases are source-linked suggestions, not coverage", () => {
  assert.equal(dev.cases.length, 10);
  for (const item of dev.cases) {
    const found = selectExpenseTerm(item.query);
    assert.equal(found.suggested_category, item.expected, item.id);
    assert.equal(found.evidence_kind, "exact_catalog_alias");
    assert.equal(found.human_confirmation_required, true);
    assert.equal(found.insurance_coverage_decision, null);
    assert.equal(found.estimated_payable_paise, null);
  }
});
test("generic invoice framing removal handles row numbering, amounts and Unicode rupee marks", () => {
  const samples = [
    ["01. RMO VIS CHG ₹1,200.00", "resident_medical_officer_visits"],
    ["7) OT CHGS INR 450.00", "operating_theatre_charges"],
    ["004- ICU BED CHG 12000.00", "icu_charges"],
    ["ATTND FOOD Rs. 350.00", "attendant_expenses"],
    ["09. CBC 150.00", "diagnostics"],
    ["MEDS INR 200", "medicines"],
    ["ROOM CHARGES INR 6,000.00", "room_accommodation"],
    ["CONS FEE 750.00", "medical_practitioner_fees"],
    ["SURGERY CHARGES ₹50,000.00", "surgery_charges"],
    ["AMBULANCE ₹800", "ambulance"],
  ];
  for (const [source, expected] of samples) {
    const result = selectExpenseTerm(source);
    assert.equal(result.suggested_category, expected, source);
    assert.equal(result.evidence_kind, "exact_alias_after_invoice_amount_or_row_prefix_removal");
    assert.equal(result.original_text, source);
  }
  assert.equal(removeInvoiceFraming("01. CBC 150.00"), "CBC");
});
test("production terminology normalizer preserves source and confirms review-only invoice matching", () => {
  const source = "021. OT CHGS INR 1,250.00";
  const normalized = normalizeExpensePhrase(source);
  assert.equal(normalized.original_text, source);
  assert.equal(normalized.normalized_category, "operating_theatre_charges");
  assert.equal(normalized.match_method, "invoice_framed_catalog_alias");
  assert.equal(normalized.requires_human_confirmation, true);
  assert.equal(normalized.terminology_only, true);
  const candidates = getExpenseCandidates(source);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].category, "operating_theatre_charges");
  assert.equal(candidates[0].score_kind, "exact_normalized_alias_match_not_probability");
});
test("non-amount date and unsupported strings are not forcibly converted", () => {
  assert.equal(selectExpenseTerm("mysterious transfer 2026-11-30").status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW");
  assert.equal(selectExpenseTerm("opaque OCR 1lI0 O").status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW");
  assert.equal(selectExpenseTerm("ROOM 101").status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW",
    "Unmarked integer could be a room number, not an invoice amount");
  assert.equal(selectExpenseTerm(" ").status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW");
  assert.equal(selectExpenseTerm("z".repeat(401)).status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW");
});
test("ranker agreement is a reviewable suggestion, disagreement requires a human", () => {
  const agree = selectExpenseTerm("synthetic miscellaneous clinical item", {
    rankedDense: [{ category: "diagnostics" }],
    rankedRerank: [{ category: "diagnostics" }],
  });
  assert.equal(agree.suggested_category, "diagnostics");
  assert.equal(agree.evidence_kind, "independent_model_rankers_agree_not_probability");
  assert.equal(agree.estimated_payable_paise, null);
  const disagree = selectExpenseTerm("synthetic miscellaneous clinical item", {
    rankedDense: [{ category: "diagnostics" }],
    rankedRerank: [{ category: "medicines" }],
  });
  assert.equal(disagree.status, "NEEDS_HUMAN_TERMINOLOGY_REVIEW");
  assert.equal(disagree.suggested_category, null);
  assert.equal(disagree.evidence_kind, "dense_reranker_disagree");
  assert.equal(disagree.human_confirmation_required, true);
  const missing = selectExpenseTerm("unrecognized item", {
    rankedDense: [{ category: "made_up" }],
    rankedRerank: [{ category: "diagnostics" }],
  });
  assert.equal(missing.suggested_category, null);
});
test("production workflow escalates ranker disagreement without suggesting an insurer decision", () => {
  const result = evaluateWorkflow({
    id: "independent-nonadjudicative-example",
    sources: [{ name:"bill.pdf", kind:"hospital_bill", source_ref:"synthetic-bill",
      structured:{}, text:"ROOM CHARGES INR 850.00" }],
    matching:{ rows:[{
      present_in_source:true,
      source_phrase:"ROOM CHARGES INR 850.00",
      alias_phrase:"ROOM CHARGES",
      sie:{ category:"room_accommodation",score:0.8 },
      terminology_selection:{
        status:"NEEDS_HUMAN_TERMINOLOGY_REVIEW",
        evidence_kind:"dense_reranker_disagree",
        suggested_category:null,
        insurance_coverage_decision:null,
        estimated_payable_paise:null,
      },
    }]},
  });
  assert.equal(result.expense_assessments.length,1);
  assert.equal(result.expense_assessments[0].assessment,"NEEDS_CLARIFICATION");
  assert.equal(result.expense_mappings[0].mapping_conflict,true);
  assert.equal(result.expense_mappings[0].terminology_selection.suggested_category,null);
  assert.equal(result.expense_assessments[0].billed_amount_paise,null);
  assert.equal(result.expense_assessments[0].policy_reference.clause,null);
  assert.equal(result.submission_allowed,false);
});
test("retrospective held-out data is explicitly not used for development assertions", () => {
  const split = baseline.splits.heldout;
  assert.equal(split.cases.length, 42);
  assert.equal(split.metrics.sie_rerank_top1_accuracy.correct, 37);
  // No expected labels or held-out query strings are inspected here.
  assert.equal(split.metrics.sie_rerank_top1_accuracy.evaluated, 42);
});
