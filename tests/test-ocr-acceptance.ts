// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { assessOcrAcceptance } = require("../src/ocr-acceptance");
function report(precision, recall, f1, sums = 4, totals = 4, verified = true) {
  return { document_count: 4, aggregate: {
    C_layout_normalization_exact_verification: {
      line_items: { precision, recall, f1 },
      fields: Object.fromEntries(["description", "quantity", "unit_price_paise",
        "discount_paise", "tax_paise", "reported_total_paise"]
        .map(name => [name, { f1 }])),
      item_sum_exact: sums, stated_total_exact: totals,
      source_quote_and_identity_valid: verified
    }
  } };
}
test("historical 75% full-population recall cannot pass the provisional OCR gate", () => {
  const r = assessOcrAcceptance(report(1, .75, .857, 3, 3));
  assert.equal(r.numerical_gate_passed, false);
  assert.equal(r.gates.line_recall, false);
  assert.equal(r.gates.item_sum, false);
  assert.equal(r.production_validation_passed, false);
  assert.equal(r.denominator_includes_quality_holds, true);
});
test("perfect synthetic parser counts alone cannot certify production OCR", () => {
  const r = assessOcrAcceptance(report(1, 1, 1),);
  assert.equal(r.numerical_gate_passed, true);
  assert.equal(r.production_validation_passed, false);
  assert.equal(r.gates.live_ocr_measured, false);
  assert.equal(r.gates.independent_annotations, false);
});
test("production gate requires live OCR and independent adjudication", () => {
  const input = report(1, 1, 1);
  const r = assessOcrAcceptance({ ...input,
    live_ocr_measured_in_this_run: true, independent_annotations_verified: true });
  assert.equal(r.numerical_gate_passed, true);
  assert.equal(r.production_validation_passed, true);
  const wrongProvenance = assessOcrAcceptance({
    ...report(1, 1, 1, 4, 4, false),
    live_ocr_measured_in_this_run: true, independent_annotations_verified: true
  });
  assert.equal(wrongProvenance.production_validation_passed, false);
});
test("invalid OCR benchmark data cannot be counted as success", () => {
  assert.throws(() => assessOcrAcceptance({ aggregate: {}, document_count: 0 }),
    /OCR_ACCEPTANCE_INPUT_INVALID/);
});