// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Pure aggregation on already-scored, source-matched benchmark cases.
// This module never calls a provider or decides monetary acceptance.
const FIELDS = ["description", "quantity", "unit_price_paise", "discount_paise", "tax_paise", "reported_total_paise"];
function ratios(tp, fp, fn) {
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
  return { tp, fp, fn, precision, recall, f1 };
}
function wilson(successes, total, z = 1.96) {
  if (!total) return null;
  const p = successes / total, zz = z * z;
  const center = (p + zz / (2 * total)) / (1 + zz / total);
  const half = (z / (1 + zz / total)) *
    Math.sqrt(p * (1 - p) / total + zz / (4 * total * total));
  return { lower: Math.max(0, center - half), upper: Math.min(1, center + half) };
}
function summarizeArm(records, key) {
  const rows = records.map(r => r[key]).filter(Boolean);
  if (!rows.length) return { measured_documents: 0, status: "NOT_MEASURED" };
  const counts = rows.reduce((s, r) => {
    s.tp += r.line_items.true_positive;
    s.fp += r.line_items.false_positive;
    s.fn += r.line_items.false_negative;
    s.exactRows += Number(r.exact_row_count);
    s.exactSums += Number(r.exact_item_sum);
    if (r.total_scored) { s.totalCases++; s.exactTotals += Number(r.exact_stated_total); }
    return s;
  }, { tp: 0, fp: 0, fn: 0, exactRows: 0, exactSums: 0, totalCases: 0, exactTotals: 0 });
  const fields = {};
  for (const field of FIELDS) {
    const withLabels = rows.filter(r => r.fields?.[field] != null);
    const sums = withLabels.reduce((s, r) => {
      const x = r.fields[field];
      s[0] += x.true_positive; s[1] += x.false_positive; s[2] += x.false_negative;
      return s;
    }, [0, 0, 0]);
    fields[field] = { ...ratios(...sums), labeled_documents: withLabels.length };
  }
  return {
    measured_documents: rows.length,
    line_items: { ...ratios(counts.tp, counts.fp, counts.fn),
      recall_wilson_95: wilson(counts.tp, counts.tp + counts.fn) },
    fields, exact_row_counts: { correct: counts.exactRows, denominator: rows.length },
    exact_item_sums: { correct: counts.exactSums, denominator: rows.length },
    exact_stated_totals: { correct: counts.exactTotals, denominator: counts.totalCases,
      wilson_95: wilson(counts.exactTotals, counts.totalCases) },
    status: "SYNTHETIC_DIAGNOSTIC_ONLY_NOT_ACCEPTED"
  };
}
function summarize(results) {
  const strata = [...new Set(results.map(r => r.quality_stratum || "unclassified"))];
  const latency = results.map(r => r.latency_ms).filter(x => Number.isFinite(x));
  const ordered = [...latency].sort((a, b) => a - b);
  const median = ordered.length ? ordered[Math.floor((ordered.length - 1) / 2)] : null;
  const p95 = ordered.length >= 20 ? ordered[Math.ceil(ordered.length * .95) - 1] : null;
  return {
    paired_cases: results.length,
    arm_a: summarizeArm(results, "arm_a"),
    arm_b: summarizeArm(results, "arm_b"),
    arm_c: {
      status: results.some(r => r.arm_c?.actual_retry_calls > 0) ?
        "HOSTED_ALTERNATIVE_PROPOSALS_UNVERIFIED_NOT_AUTOMERGED" : "NOT_MEASURED",
      actual_hosted_retry_requests: results.reduce((n, r) => n + (r.arm_c?.actual_retry_calls || 0), 0),
      local_reparse_cases: results.filter(r => r.arm_c?.strategy === "REPARSE_EXISTING_OCR").length,
      known_correct_newly_recovered_rows: null,
      automatically_accepted_monetary_corrections: 0
    },
    arm_d: { status: "NOT_PLANNED_NO_FULL_SECOND_PASS" },
    by_quality_stratum: Object.fromEntries(strata.map(s => [s, {
      case_count: results.filter(r => (r.quality_stratum || "unclassified") === s).length,
      arm_b: summarizeArm(results.filter(r => (r.quality_stratum || "unclassified") === s), "arm_b")
    }])),
    primary_latency_ms: {
      sample_count: ordered.length, median,
      p95: p95 === null ? "INSUFFICIENT_SAMPLE_FOR_STABLE_P95" : p95,
      max: ordered.length ? ordered.at(-1) : null
    },
    independent_production_accuracy_accepted: false
  };
}
module.exports = { summarize, summarizeArm, ratios, wilson };
