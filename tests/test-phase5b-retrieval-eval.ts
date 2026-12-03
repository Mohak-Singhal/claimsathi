// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { evaluateFixture, loadFixture, toCsv, toMarkdown, verifyCitation, writeReports } = require("../scripts/evaluate-policy-fulltext");
const { ingestPolicy, retrieveClauses } = require("../src/policy-fulltext");

test("synthetic full-text harness reports fixture recall and exact source-resolving citations", () => {
  const report = evaluateFixture();
  assert.equal(report.status, "ENGINEERING_FIXTURE_ONLY_NOT_INDEPENDENTLY_VALIDATED");
  assert.equal(report.synthetic_only, true);
  assert.equal(report.independently_validated, false);
  assert.equal(report.qualifies_95_percent_gate, false);
  assert.equal(report.labeled_retrieval_query_count, 4);
  assert.equal(report.fixture_recall_at_5, 1);
  assert.equal(report.expected_status_match_count, report.query_count);
  assert.equal(report.citations_all_resolve, true);
  assert.equal(report.queries.find((q) => q.id === "fixture-q2").ambiguous, true);
  assert.equal(report.queries.find((q) => q.id === "fixture-q5").evidence_gap, true);
  assert.equal(report.queries.find((q) => q.id === "fixture-q6").reason, "exact_policy_wording_unavailable");
  assert.equal(report.coverage_decision, null);
  assert.equal(report.payable_amount, null);
});

test("unsupported query stays an evidence gap and near-tied clauses are explicitly ambiguous", () => {
  const { policies } = loadFixture();
  const policy = policies[0];
  const selected = { insurer:policy.insurer,policy_name:policy.policy_name,uin:policy.uin,version:policy.version,
    document_hash:policy.document_hash,source_url:policy.source_url };
  assert.equal(retrieveClauses(policies, selected, "quantum telepathy").status, "evidence_gap");
  assert.equal(retrieveClauses(policies, selected, "room rent limit schedule amount").status, "ambiguous");
  assert.throws(() => retrieveClauses(policies, selected, "room rent", { ambiguityRatio: 2 }), /ambiguityRatio/);
});

test("citation checker rejects a passage whose page coordinates are altered", () => {
  const { policies } = loadFixture();
  const policy = policies[0];
  const selected = { insurer:policy.insurer,policy_name:policy.policy_name,uin:policy.uin,version:policy.version,
    document_hash:policy.document_hash,source_url:policy.source_url };
  const candidate = retrieveClauses(policies, selected, "waiting period named condition").candidates[0];
  assert.equal(verifyCitation(candidate, policy), true);
  assert.throws(() => verifyCitation({ ...candidate, source:{ ...candidate.source, start_offset:candidate.source.start_offset + 1 } }, policy), /offsets/);
});

test("JSON, CSV and Markdown report outputs disclose synthetic label status and refuse overwrite", () => {
  const report = evaluateFixture();
  assert.match(toCsv(report), /expected_clause_ids/);
  assert.match(toMarkdown(report), /policy wording, an expert-annotated benchmark/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "claimsathi-phase5b-eval-"));
  const target = path.join(root, "reports");
  try {
    writeReports(target, report);
    for (const name of ["results.json","results.csv","report.md"]) assert.ok(fs.statSync(path.join(target,name)).size > 0);
    assert.throws(() => writeReports(target, report));
    assert.equal(fs.statSync(target).mode & 0o777, 0o700);
  } finally { fs.rmSync(root, { recursive:true, force:true }); }
});
