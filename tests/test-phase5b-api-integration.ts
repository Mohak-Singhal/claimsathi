// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ROUTE, createPolicyFulltextApi } = require("../src/policy-fulltext-api");
const fixture = require("../scripts/evaluate-policy-fulltext").loadFixture();
const policy = fixture.policies.find((item) => item.version === "fixture-v1");
const selected = {
  insurer: policy.insurer, policy_name: policy.policy_name, uin: policy.uin,
  version: policy.version, source_url: policy.source_url, document_hash: policy.document_hash,
};
function request(body, overrides = {}) {
  return { method: "POST", pathname: ROUTE, body, actor: { user_id: "synthetic-claimant" }, ...overrides };
}

test("policy API serves only injected exact-version synthetic passages with full citations", async () => {
  const api = createPolicyFulltextApi({
    authorize: async (req) => req.body.claim_id === "synthetic-claim" && req.actor?.user_id === "synthetic-claimant",
    getPolicies: async () => fixture.policies,
  });
  const result = await api(request({ claim_id: "synthetic-claim", selected_policy: selected, query: "inpatient medical expenses hospital treatment" }));
  assert.equal(result.status, 200);
  assert.equal(result.body.status, "candidates_found");
  const cited = result.body.candidates[0];
  assert.equal(cited.source.uin, selected.uin);
  assert.equal(cited.source.version, selected.version);
  assert.equal(cited.source.document_hash, selected.document_hash);
  assert.equal(cited.source.source_url, selected.source_url);
  assert.equal(cited.source.page_number, 1);
  assert.match(cited.source.clause_id, /Hospitalisation expenses/);
  assert.match(cited.passage, /invented clause/);
  assert.equal(cited.applicability, "candidate_only_requires_human_review");
  assert.equal(result.body.automatic_coverage_decision, false);

  const wrongHash = await api(request({ claim_id: "synthetic-claim", selected_policy: { ...selected, document_hash: "f".repeat(64) }, query: "inpatient medical expenses" }));
  assert.equal(wrongHash.body.status, "evidence_gap");
  assert.equal(wrongHash.body.reason, "exact_policy_wording_unavailable");
  assert.equal(wrongHash.body.candidates.length, 0);
});

test("production empty corpus preserves exact-wording evidence gap and authorization", async () => {
  let lookupCount = 0;
  const api = createPolicyFulltextApi({
    authorize: async (req) => req.body.claim_id === "synthetic-claim",
    getPolicies: async () => { lookupCount++; return []; },
  });
  const denied = await api(request({ claim_id: "other-claim", selected_policy: selected, query: "waiting period" }));
  assert.equal(denied.status, 403);
  assert.equal(lookupCount, 0);
  const missing = await api(request({ claim_id: "synthetic-claim", selected_policy: selected, query: "waiting period" }));
  assert.equal(missing.body.status, "evidence_gap");
  assert.equal(missing.body.reason, "exact_policy_wording_unavailable");
  assert.equal(missing.body.candidates.length, 0);
});

test("claim UI exposes exact-identity retrieval as a cited candidate search", () => {
  const app = fs.readFileSync(path.join(PROJECT_ROOT, "public/app.js"), "utf8");
  assert.match(app, /Search exact-version policy text · candidates only/);
  assert.match(app, /document_hash: profile\.document_hash \|\| profile\.source_sha256/);
  assert.match(app, /api\("\/policy\/retrieve"/);
  assert.match(app, /candidate\.source\.document_hash/);
  assert.match(app, /candidate only; applicability needs qualified human review/);
  assert.match(app, /No licensed full-text corpus is connected yet/);
});
