// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ingestPolicy } = require("../src/policy-fulltext");
const { ROUTE, createPolicyFulltextApi } = require("../src/policy-fulltext-api");

const wording = "1. Room rent limit\nThis invented clause says room rent limit is recorded in the policy schedule.";
const policy = ingestPolicy({
  insurer: "Synthetic insurer", policy_name: "Synthetic policy", uin: "SYNTH-1", version: "v1",
  source_url: "https://example.invalid/synthetic-policy-v1", text: wording,
  pages: [{ page_number: 1, text: wording }],
});
const selected = {
  insurer: policy.insurer, policy_name: policy.policy_name, uin: policy.uin,
  version: policy.version, source_url: policy.source_url, document_hash: policy.document_hash,
};
const request = (body, extra = {}) => ({ method: "POST", pathname: ROUTE, body, actor: { id: "test-actor" }, ...extra });

test("route requires host-supplied authorization and exact-version lookup", async () => {
  assert.throws(() => createPolicyFulltextApi({}), /getPolicies callback/);
  assert.throws(() => createPolicyFulltextApi({ getPolicies: () => [policy] }), /authorize callback/);
  const api = createPolicyFulltextApi({ authorize: async () => true, getPolicies: async () => [] });
  assert.equal((await api(request({ selected_policy: selected, query: "room rent limit" }))).body.status, "evidence_gap");
});

test("authorized retrieval returns only source-resolving exact-version candidates", async () => {
  let lookedUp;
  const api = createPolicyFulltextApi({
    authorize: async (req) => req.actor?.id === "test-actor",
    getPolicies: async (_req, identity) => { lookedUp = identity; return [policy]; },
  });
  const response = await api(request({ selected_policy: selected, query: "room rent limit" }));
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "candidates_found");
  assert.equal(response.body.candidates[0].source.uin, selected.uin);
  assert.equal(response.body.candidates[0].source.version, selected.version);
  assert.equal(response.body.candidates[0].source.document_hash, selected.document_hash);
  assert.equal(response.body.candidates[0].source.page_number, 1);
  assert.ok(response.body.candidates[0].source.clause_id);
  assert.equal(response.body.candidates[0].source.source_url, selected.source_url);
  assert.equal(response.body.source_resolution_required, true);
  assert.equal(lookedUp, selected);
});

test("denied, malformed, and wrong-route requests do not retrieve wording", async () => {
  let lookups = 0;
  const api = createPolicyFulltextApi({ authorize: async () => false, getPolicies: async () => { lookups++; return [policy]; } });
  assert.equal((await api(request({ selected_policy: selected, query: "room rent" }))).status, 403);
  assert.equal((await api(request({ selected_policy: {}, query: "room rent" }, { pathname: "/api/other" }))).status, 404);
  const allowed = createPolicyFulltextApi({ authorize: async () => true, getPolicies: async () => { lookups++; return [policy]; } });
  assert.equal((await allowed(request({ selected_policy: selected, query: "" }))).status, 400);
  assert.equal((await allowed(request({ selected_policy: selected, query: "x".repeat(1001) }))).status, 400);
  assert.equal(lookups, 0);
});

test("unsupported and ambiguous searches preserve evidence-gap and ambiguity states", async () => {
  const fixture = require("../scripts/evaluate-policy-fulltext").loadFixture();
  const fixturePolicy = fixture.policies.find((p) => p.version === "fixture-v1");
  const fixtureSelected = {
    insurer: fixturePolicy.insurer, policy_name: fixturePolicy.policy_name, uin: fixturePolicy.uin,
    version: fixturePolicy.version, source_url: fixturePolicy.source_url, document_hash: fixturePolicy.document_hash,
  };
  const api = createPolicyFulltextApi({ authorize: async () => true, getPolicies: async () => fixture.policies });
  const unsupportedApi = createPolicyFulltextApi({ authorize: async () => true, getPolicies: async () => [policy] });
  const unsupported = await unsupportedApi(request({ selected_policy: selected, query: "telepathy quantum" }));
  assert.equal(unsupported.body.status, "evidence_gap");
  assert.equal(unsupported.body.reason, "no_relevant_passage");
  const ambiguous = await api(request({ selected_policy: fixtureSelected, query: "room rent limit schedule amount" }));
  assert.equal(ambiguous.body.status, "ambiguous");
  assert.equal(ambiguous.body.automatic_coverage_decision, false);
});
