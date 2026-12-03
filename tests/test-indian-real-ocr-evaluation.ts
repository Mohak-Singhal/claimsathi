// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { textError, editDistance, aggregate, normalizeText, LANGS } =
  require("../scripts/evaluate-indian-real-ocr");
const { TRUTH, extractCghsRows, score } =
  require("../scripts/evaluate-indian-cghs-rates");

test("real Indic OCR evaluation supports Unicode graphemes without UTF-16 artifact", () => {
  assert.equal(editDistance([...("कख")], [...("कग")]), 1);
  assert.equal(normalizeText("क\n\tख  ग"), "क ख ग");
  const r = textError("हिंदी  अस्पताल", "हिंदी अस्पताल");
  assert.equal(r.char_errors, 0);
  assert.equal(r.word_errors, 0);
  assert.equal(r.exact, true);
  assert.equal(textError("दवा ₹100", "दवा ₹10").exact, false);
  assert.ok(textError("दवा ₹100", "दवा ₹10").char_errors > 0);
  assert.equal(Object.keys(LANGS).length, 6);
});

test("all real public samples contribute to error-rate denominators even on OCR failure", () => {
  const a = textError("example value 10", "example value 10");
  const b = textError("example value 20", "");
  const result = aggregate([
    { metrics: a, pipeline_source_hash_valid: true, pipeline_review_required: true },
    { metrics: b, pipeline_source_hash_valid: false, pipeline_review_required: true,
      error_code: "OCR_FAILED" }
  ]);
  assert.equal(result.cases, 2);
  assert.equal(result.decode_or_pipeline_failures, 1);
  assert.equal(result.pipeline_source_hash_valid, 1);
  assert.equal(result.pipeline_review_required, 2);
  assert.equal(result.exact_count, 1);
  assert.ok(result.word_error_rate > 0);
});

test("CGHS tariff oracle contains 25 manually transcribed real printed rows", () => {
  assert.equal(TRUTH.length, 25);
  assert.deepEqual(TRUTH[0], ["LB022", 298, 350, 350]);
  assert.deepEqual(TRUTH.at(-1), ["LB046", 255, 300, 300]);
  assert.equal(new Set(TRUTH.map(x => x[0])).size, 25);
  const faithful = TRUTH.map(([code, a, b, c], i) =>
    String(i + 25) + " " + code + " Pathology " +
    a + " " + b + " " + c + " Laboratory Investigation").join("\n");
  const report = score(faithful);
  assert.equal(report.rows_expected, 25);
  assert.equal(report.exact_rate_triples, 25);
  assert.equal(report.exact_rate_cells, 75);
  assert.equal(report.row_recall, 1);
});

test("CGHS comparator counts omitted, changed and duplicate codes as errors", () => {
  const changed = [
    "25 LB022 Bone Marrow Smear Examination 298 350 999 Laboratory Investigation",
    "26 LB023 Bone Marrow Smear Examination 680 800 800 Laboratory Investigation",
    "26 LB023 repeated 680 800 800 Laboratory Investigation"
  ].join("\n");
  const parsed = extractCghsRows(changed);
  assert.ok(parsed.ambiguous.includes("LB023"));
  assert.equal(parsed.rows.has("LB023"), false);
  const r = score(changed);
  assert.equal(r.rows_with_code, 1);
  assert.equal(r.exact_rate_triples, 0);
  assert.equal(r.exact_rate_cells, 2);
  assert.equal(r.rows_expected, 25);
});
