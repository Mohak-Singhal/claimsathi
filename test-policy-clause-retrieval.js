"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buildPolicyClausePool } = require("./policy-clause-retrieval");
const { PROFILE, PROFILES, evaluatePolicyRules } = require("./policy-rules");

function claim(uin = PROFILE.uin, scheduleText = `UIN ${uin}`) {
  return {
    confirmed: {
      uin,
      patient_name: "Synthetic Patient",
      insured_person_name: "Synthetic Patient",
      policy_start_date: "2026-01-01",
      policy_end_date: "2026-12-31",
      admission_date: "2026-11-20",
      discharge_date: "2026-11-24",
    },
    documents: [{ id: "synthetic-schedule", kind: "policy_schedule", text_content: scheduleText }],
  };
}

test("exact legacy profile retrieves source-bound checks and nine non-executable financial rule contracts", () => {
  const checks = evaluatePolicyRules(claim());
  const profile = checks[0].resolution.selected_profile;
  const pool = buildPolicyClausePool(checks, profile);
  assert.equal(pool.length, 11);
  assert.equal(pool.filter((item) => item.candidate_kind === "reviewed_policy_comparison").length, 2);
  const financial = pool.filter((item) => item.candidate_kind === "non_executable_financial_rule_contract");
  assert.equal(financial.length, 9);
  assert.ok(financial.every((item) => item.policy_uin === PROFILE.uin));
  assert.ok(financial.every((item) => item.policy_version === PROFILE.version));
  assert.ok(financial.every((item) => item.applicability === "candidate_only_requires_human_review"));
  assert.ok(financial.every((item) => item.financial_calculation_allowed === false));
  assert.ok(financial.every((item) => item.evidence_refs[0].source_url === PROFILE.source_url));
  assert.ok(financial.every((item) => item.evidence_refs[0].source_sha256 === PROFILE.source_sha256));
  assert.ok(financial.every((item) => item.evidence_refs[0].policy_pages.length > 0));
  assert.ok(financial.every((item) => item.candidate_text.includes(item.rule_id)));
  assert.ok(!pool.some((item) => item.rule_id === "POLICY-VERSION-RESOLUTION-01"));
});

test("newer HDFC and Star profiles do not inherit legacy financial clause candidates", () => {
  for (const profile of PROFILES.filter((item) => item.uin !== PROFILE.uin)) {
    const checks = evaluatePolicyRules(claim(profile.uin));
    const selected = checks[0].resolution.selected_profile;
    assert.equal(buildPolicyClausePool(checks, selected).some((item) => item.candidate_kind === "non_executable_financial_rule_contract"), false);
  }
});

test("missing, mismatched, or tampered policy identity yields no legacy candidate pool", () => {
  const checks = evaluatePolicyRules(claim());
  assert.deepEqual(buildPolicyClausePool(checks, null), []);
  assert.deepEqual(buildPolicyClausePool(checks, { ...PROFILE, uin: "HDFHLIP26058V082526" }), []);
  assert.deepEqual(buildPolicyClausePool(checks, { ...PROFILE, source_sha256: "0".repeat(64) }), []);
  const conflicting = evaluatePolicyRules(claim(PROFILE.uin, "UIN HDFHLIP26058V082526"));
  assert.deepEqual(buildPolicyClausePool(conflicting, conflicting[0].resolution.selected_profile), []);
});

test("only source-matched, exact-version policy checks enter the retrieval pool", () => {
  const checks = evaluatePolicyRules(claim());
  const profile = checks[0].resolution.selected_profile;
  const unrelated = {
    rule_id: "UNRELATED-CLAUSE",
    policy_uin: profile.uin,
    policy_version: profile.version,
    condition: "Unrelated synthetic condition",
    evidence_refs: [{ source_url: profile.source_url, source_sha256: "0".repeat(64), clause: "tampered reference" }],
  };
  const pool = buildPolicyClausePool([...checks, unrelated], profile);
  assert.equal(pool.some((item) => item.rule_id === unrelated.rule_id), false);
});
