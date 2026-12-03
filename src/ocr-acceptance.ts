"use strict";

// Explicit provisional engineering gate, not clinical or insurer certification.
const THRESHOLDS = Object.freeze({
  line_precision: 0.95, line_recall: 0.95, field_f1: 0.95,
  item_sum_exact_ratio: 0.99, stated_total_exact_ratio: 0.99,
  source_provenance_ratio: 1
});
type OcrMetric = { precision: number; recall: number };
type AggregateMetrics = {
  C_layout_normalization_exact_verification?: {
    line_items?: OcrMetric;
    fields?: Record<string, { f1: number }>;
    item_sum_exact: number;
    stated_total_exact: number;
    source_quote_and_identity_valid: boolean;
  };
};
type AcceptanceInput = {
  aggregate?: AggregateMetrics;
  document_count: number;
  independent_annotations_verified?: boolean;
  live_ocr_measured_in_this_run?: boolean;
};
function assessOcrAcceptance({ aggregate, document_count, independent_annotations_verified = false,
  live_ocr_measured_in_this_run = false }: AcceptanceInput) {
  if (!aggregate || !Number.isInteger(document_count) || document_count < 1)
    throw Error("OCR_ACCEPTANCE_INPUT_INVALID");
  const output = aggregate.C_layout_normalization_exact_verification;
  if (!output?.line_items || !output.fields) throw Error("OCR_ACCEPTANCE_METRICS_MISSING");
  const itemF1 = Object.values(output.fields).map(m => m.f1);
  const gates = {
    line_precision: output.line_items.precision >= THRESHOLDS.line_precision,
    line_recall: output.line_items.recall >= THRESHOLDS.line_recall,
    per_field_f1: itemF1.length === 6 && itemF1.every(v => v >= THRESHOLDS.field_f1),
    item_sum: output.item_sum_exact / document_count >= THRESHOLDS.item_sum_exact_ratio,
    stated_total: output.stated_total_exact / document_count >= THRESHOLDS.stated_total_exact_ratio,
    source_references: output.source_quote_and_identity_valid === true,
    live_ocr_measured: live_ocr_measured_in_this_run === true,
    independent_annotations: independent_annotations_verified === true
  };
  return { provisional_thresholds: THRESHOLDS, gates,
    numerical_gate_passed: Object.entries(gates).filter(([name]) =>
      !["live_ocr_measured", "independent_annotations"].includes(name))
      .every(([, value]) => value),
    production_validation_passed: Object.values(gates).every(Boolean),
    status: Object.values(gates).every(Boolean) ? "ACCEPTED" :
      "NOT_ACCEPTED_MISSING_MEASUREMENT_OR_THRESHOLD",
    denominator_includes_quality_holds: true };
}
module.exports = { THRESHOLDS, assessOcrAcceptance };