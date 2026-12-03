// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ingestPolicy, retrieveClauses, evaluateRecallAt5, sha256 } = require("../src/policy-fulltext");

const body = [
  "1. Hospitalisation expenses\nThe insurer may reimburse eligible inpatient medical expenses subject to the policy terms and the schedule.",
  "2. Room rent limit\nRoom rent is limited to the amount shown in the policy schedule. Associated charges may be proportionately adjusted where the wording provides.",
  "3. Waiting period\nSpecified illnesses are subject to the applicable waiting period stated in this policy.",
].join("\n\n");
function policy(version = "v1", text = body, source = `https://example.test/policy-${version}`) {
  return ingestPolicy({ insurer: "Synthetic Insurance", policy_name: "Synthetic Health", uin: "SYNTH001V012026", version, source_url: source, text, pages: [{ page_number: 1, text }], source_checked_on: "2026-11-30" });
}
function selected(p) { return { insurer: p.insurer, policy_name: p.policy_name, uin: p.uin, version: p.version, document_hash: p.document_hash, source_url: p.source_url }; }

test("ingestion hashes wording and produces page and clause-addressable passages", () => {
  const p = policy();
  assert.equal(p.document_hash, sha256(body));
  assert.ok(p.chunks.length >= 3);
  const rent = p.chunks.find((c) => /Room rent is limited/.test(c.text));
  assert.equal(rent.page_number, 1);
  assert.match(rent.clause_id, /2/);
  assert.equal(body.slice(rent.start_offset, rent.end_offset), rent.text);
});

test("retrieval returns exact cited passages and candidate-only handling", () => {
  const p = policy();
  const result = retrieveClauses([p], selected(p), "room rent limit and proportionate adjustment");
  assert.equal(result.status, "candidates_found");
  assert.match(result.candidates[0].passage, /Room rent is limited/);
  assert.equal(result.candidates[0].source.document_hash, p.document_hash);
  assert.equal(result.candidates[0].applicability, "candidate_only_requires_human_review");
  assert.equal(result.automatic_coverage_decision, false);
});

test("exact version isolation rejects another version and conflicting hashes", () => {
  const old = policy("v1");
  const newer = policy("v2", body.replace("Room rent is limited", "Room rent has no limit"));
  assert.equal(retrieveClauses([old, newer], selected(newer), "room rent").candidates[0].source.version, "v2");
  const mismatch = retrieveClauses([old, newer], { ...selected(newer), document_hash: old.document_hash }, "room rent");
  assert.equal(mismatch.status, "evidence_gap");
  assert.equal(mismatch.reason, "exact_policy_wording_unavailable");
});

test("missing source wording and irrelevant query are reported as evidence gaps", () => {
  const p = policy();
  assert.equal(retrieveClauses([], selected(p), "room rent").status, "evidence_gap");
  assert.equal(retrieveClauses([p], selected(p), "quantum teleportation").reason, "no_relevant_passage");
  assert.equal(retrieveClauses([p], null, "room rent").reason, "policy_identity_or_query_missing");
});

test("ingestion rejects altered hashes and page text that does not reconcile", () => {
  assert.throws(() => ingestPolicy({ insurer: "X", policy_name: "Y", uin: "Z", version: "1", source_url: "https://x", document_hash: "0".repeat(64), text: body, pages: [{ page_number: 1, text: body }] }), /hash mismatch/);
  assert.throws(() => ingestPolicy({ insurer: "X", policy_name: "Y", uin: "Z", version: "1", source_url: "https://x", text: body, pages: [{ page_number: 2, text: "different" }] }), /does not reconcile/);
});

test("retrieval rebuilds passages from hash-bound pages and rejects modified source pages", () => {
  const p = policy();
  const id = selected(p);
  p.chunks[0].text = "FORGED competing clause";
  const intact = retrieveClauses([p], id, "room rent limit");
  assert.match(intact.candidates[0].passage, /Room rent is limited/);
  assert.equal(intact.candidates.some((c) => /FORGED/.test(c.passage)), false);

  const altered = policy();
  altered.pages[0].text = altered.pages[0].text.replace("Room rent is limited", "Room rent is unlimited");
  assert.equal(retrieveClauses([altered], selected(altered), "room rent").reason,
    "exact_policy_wording_unavailable");
});

test("ingestion rejects duplicate page numbers and non-HTTPS source links", () => {
  assert.throws(() => ingestPolicy({
    insurer: "Synthetic Insurance", policy_name: "Synthetic Health", uin: "SYNTH001V012026",
    version: "v1", source_url: "https://example.test/policy", text: "same\nsame",
    pages: [{ page_number: 1, text: "same" }, { page_number: 1, text: "same" }],
  }), /pages with page_number/);
  assert.throws(() => ingestPolicy({
    insurer: "Synthetic Insurance", policy_name: "Synthetic Health", uin: "SYNTH001V012026",
    version: "v1", source_url: "http://example.test/policy", text: body,
    pages: [{ page_number: 1, text: body }],
  }), /HTTPS/);
});

test("recall@5 evaluation reports whether labels are independently validated", () => {
  const p = policy();
  const result = evaluateRecallAt5([{ id: "q1", selected_policy: selected(p), query: "room rent limit", relevant_clause_ids: [p.chunks.find((c) => /Room rent is limited/.test(c.text)).clause_id] }], [p]);
  assert.equal(result.eligible, 1);
  assert.equal(result.recall_at_5, 1);
  assert.equal(result.independently_validated, false);
});
