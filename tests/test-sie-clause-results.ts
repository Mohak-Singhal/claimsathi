// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
// Immutable historical report consistency check. This reads locked evaluation
// outputs and labels for audit only; no labels are fed to a model or optimizer.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(PROJECT_ROOT, "data/evals/insurance-intelligence");
const registry = require("../data/policies/financial-rules-legacy.json");

test("hosted policy-clause retrieval results match frozen labels, source identity and metric denominators", () => {
  const sourceBytes = fs.readFileSync(path.join(root, "clause-heldout.json"));
  const reference = JSON.parse(sourceBytes.toString("utf8"));
  const report = require("../data/evals/insurance-intelligence/sie-clause-results.json");
  const split = report.splits.heldout;
  assert.equal(report.synthetic_only, true);
  assert.equal(report.labels_sent_to_model, false);
  assert.equal(report.source.uin, registry.uin);
  assert.equal(report.source.sha256, registry.source_sha256);
  assert.equal(report.source.url, registry.source_url);
  assert.equal(split.dataset_sha256, crypto.createHash("sha256").update(sourceBytes).digest("hex"));
  assert.equal(split.cases.length, reference.cases.length);
  assert.equal(report.candidate_count, 11);
  const known = new Set(report.candidate_pool.map((item) => item.rule_id));
  assert.equal(known.size, 11);
  assert.equal(report.candidate_pool.filter((item) => item.candidate_kind === "non_executable_financial_rule_contract").length, 9);
  let total = 0, hits = 0, top1 = 0, successful = 0;
  for (const [i, ref] of reference.cases.entries()) {
    const actual = split.cases[i];
    assert.equal(actual.id, ref.id);
    assert.equal(actual.query, ref.query);
    assert.deepEqual(actual.expected_rule_ids, ref.expected_rule_ids);
    assert.deepEqual(actual.printed_pages, ref.printed_pages);
    assert.equal(actual.error, null);
    assert.equal(typeof actual.latency_ms, "number");
    const ranked = actual.sie_rerank_top5 || [];
    assert.equal(ranked.length, 5);
    assert.equal(new Set(ranked.map((item) => item.rule_id)).size, 5);
    assert.ok(ranked.every((item) => known.has(item.rule_id)));
    successful++;
    const gold = new Set(ref.expected_rule_ids);
    total += gold.size;
    hits += ranked.filter((item) => gold.has(item.rule_id)).length;
    top1 += gold.has(ranked[0].rule_id) ? 1 : 0;
  }
  const metrics = split.metrics.sie_reranker;
  assert.equal(metrics.relevant_total, total);
  assert.equal(metrics.relevant_hits, hits);
  assert.equal(metrics.top1_correct, top1);
  assert.equal(metrics.queries, reference.cases.length);
  assert.equal(metrics.recall_at_5, hits / total);
  assert.equal(metrics.top1_accuracy, top1 / reference.cases.length);
  assert.equal(report.totals.failures, 0);
  assert.equal(report.totals.queries, successful);
  assert.equal(report.totals.heldout_recall_at_5, hits / total);
  assert.equal(hits, 36);
  assert.equal(top1, 32);
  // A metric or full-text rule applicability must never be inferred here.
  assert.equal(report.policy_coverage_or_admissibility, "not evaluated");
});
