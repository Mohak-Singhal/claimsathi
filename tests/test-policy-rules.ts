// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluatePolicyRules, PROFILE } = require("../src/policy-rules");

function fixture(overrides = {}, scheduleText = "UIN HDFHLIP25041V062425") {
  return {
    confirmed: {
      uin: PROFILE.uin,
      patient_name: "Ravi Kumar",
      insured_person_name: "Ravi Kumar",
      policy_start_date: "2026-01-01",
      policy_end_date: "2026-12-31",
      admission_date: "2026-11-20",
      discharge_date: "2026-11-24",
      ...overrides,
    },
    documents: [{ id: "schedule-source-1", kind: "policy_schedule", text_content: scheduleText }],
  };
}

test("reviewed policy profile reports only bounded date and member checks with source evidence", () => {
  const checks = evaluatePolicyRules(fixture());
  assert.equal(checks.length, 3);
  assert.equal(checks[0].rule_id, "POLICY-VERSION-RESOLUTION-01");
  assert.equal(checks[0].resolution.identity_status, "verified_exact_uin");
  assert.equal(checks[0].resolution.selected_profile.source_sha256, PROFILE.source_sha256);
  assert.ok(checks.slice(1).every((check) => check.status === "supported" && check.action === "pass"));
  assert.ok(checks.slice(1).every((check) => check.evidence_refs[0].source_sha256 === PROFILE.source_sha256));
  assert.match(checks[1].summary, /not a coverage decision/i);
  assert.match(checks[2].summary, /premium status still require human verification/i);
});

test("out-of-period dates request human verification without declaring ineligibility", () => {
  const checks = evaluatePolicyRules(fixture({ admission_date: "2027-01-02", discharge_date: "2027-01-03" }));
  assert.equal(checks[1].status, "hold");
  assert.equal(checks[1].action, "ask_clarification");
  assert.doesNotMatch(checks[1].summary, /denied|ineligible|not covered/i);
});

test("mismatched member names hold for clarification", () => {
  const checks = evaluatePolicyRules(fixture({ insured_person_name: "Asha Kumar" }));
  assert.equal(checks[2].status, "hold");
  assert.match(checks[2].question, /check whether the patient is listed/i);
});

test("unsupported UINs and schedule UIN conflicts produce a hold", () => {
  assert.equal(evaluatePolicyRules(fixture({ uin: "HDFHLIP26058V082526" }))[0].status, "hold");
  assert.equal(evaluatePolicyRules(fixture({}, "UIN HDFHLIP26058V082526"))[1].rule_id, "POLICY-UIN-CONFIRMATION-MISMATCH");
});

test("missing schedule dates or member names remain unknown and require clarification", () => {
  const checks = evaluatePolicyRules(fixture({ policy_start_date: "", insured_person_name: "" }));
  assert.ok(checks.slice(1).every((check) => check.status === "hold" && check.question));
});

test("claimant-confirmed legacy UIN cannot override a different schedule UIN", () => {
  const result = evaluatePolicyRules(fixture({ uin: PROFILE.uin }, "UIN HDFHLIP26058V082526"));
  assert.equal(result.length, 2);
  assert.equal(result[0].resolution.identity_status, "claimant_schedule_uin_mismatch");
  assert.equal(result[1].rule_id, "POLICY-UIN-CONFIRMATION-MISMATCH");
  assert.equal(result[1].status, "hold");
  assert.equal(result[1].evidence_refs[0].source_sha256, null);
});

test("multiple UINs in a schedule remain ambiguous", () => {
  const result = evaluatePolicyRules(fixture({}, "UIN HDFHLIP25041V062425 renewed under HDFHLIP26058V082526"));
  assert.equal(result[0].resolution.identity_status, "schedule_uin_ambiguous");
  assert.equal(result[1].rule_id, "POLICY-SCHEDULE-UIN-AMBIGUOUS");
  assert.equal(result[1].status, "hold");
});

test("newer HDFC edition is identified but does not inherit legacy rules", () => {
  const claim = fixture({ uin: "HDFHLIP26058V082526" }, "UIN HDFHLIP26058V082526");
  const result = evaluatePolicyRules(claim);
  assert.equal(result[0].resolution.identity_status, "identified_rules_unsupported");
  assert.equal(result[1].rule_id, "POLICY-PROFILE-UNSUPPORTED");
  assert.equal(result[1].policy_uin, "HDFHLIP26058V082526");
  assert.equal(result[1].evidence_refs[0].source_sha256, null);
});

test("multiple schedules and an endorsement require combined human review", () => {
  const multiple = fixture();
  multiple.documents.push({ id: "renewal", kind: "policy_schedule", text_content: "UIN HDFHLIP25041V062425" });
  assert.equal(evaluatePolicyRules(multiple)[1].rule_id, "POLICY-SCHEDULE-AMBIGUOUS");
  const endorsed = fixture();
  endorsed.documents.push({ id: "endorsement-1", kind: "endorsement", text_content: "UIN HDFHLIP25041V062425" });
  assert.equal(evaluatePolicyRules(endorsed)[1].rule_id, "POLICY-ENDORSEMENT-REVIEW-REQUIRED");
});

test("official wording citation is bound to the selected profile hash and schedule source", () => {
  const result = evaluatePolicyRules(fixture());
  assert.ok(result.every((check) => check.evidence_refs[0].source_url === PROFILE.source_url));
  assert.ok(result.every((check) => check.evidence_refs[0].source_sha256 === PROFILE.source_sha256));
  assert.ok(result.every((check) => check.evidence_refs[0].document_id === "schedule-source-1"));
  assert.ok(result.every((check) => check.evidence_refs[0].source_checked_on === "2026-11-30"));
});

test("profile manifest has source identities and refuses unsupported editions", () => {
  const { PROFILES } = require("../src/policy-rules");
  assert.equal(PROFILES.length, 3);
  assert.equal(PROFILES.filter((p) => p.rule_profile_supported).length, 1);
  assert.ok(PROFILES.every((p) => /^https:\/\//.test(p.source_url)));
  assert.ok(PROFILES.every((p) => /^[a-f0-9]{64}$/.test(p.source_sha256)));
});
