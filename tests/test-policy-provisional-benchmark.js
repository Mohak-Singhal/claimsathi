"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { BENCHMARK_SHA256, evaluate, loadInputs } = require("../scripts/evaluate-policy-provisional-benchmark");

test("separate synthetic provisional benchmark freezes fixture and label commitment", () => {
  const loaded = loadInputs();
  assert.equal(loaded.benchmark_sha256, BENCHMARK_SHA256);
  assert.equal(loaded.benchmark.independently_verified, false);
  assert.ok(loaded.benchmark.dev.length > 0);
  assert.ok(loaded.benchmark.held_out.length > 0);
  assert.notEqual(loaded.benchmark.dev, loaded.benchmark.held_out);
});

test("synthetic provisional evaluation reports ranking, citation, isolation and negative-case diagnostics without qualifying gate", () => {
  const report = evaluate();
  assert.equal(report.status, "SYNTHETIC_PROVISIONAL_ENGINEERING_ONLY");
  assert.equal(report.independently_verified, false);
  assert.equal(report.qualifies_95_percent_gate, false);
  assert.equal(report.labels_visible_to_retrieval, false);
  assert.equal(report.rows.length, 5);
  assert.ok(Object.hasOwn(report.metrics, "recall_at_1"));
  assert.ok(Object.hasOwn(report.metrics, "recall_at_5"));
  assert.ok(Object.hasOwn(report.metrics, "precision_at_5"));
  assert.ok(Object.hasOwn(report.metrics, "mrr"));
  assert.equal(report.metrics.citation_validity, true);
  assert.equal(report.metrics.version_isolation, true);
  assert.equal(report.metrics.evidence_gap_correct_count, 2);
  assert.equal(report.metrics.ambiguity_correct_count, 1);
});
