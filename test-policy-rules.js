"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluatePolicyRules, PROFILE } = require("./policy-rules");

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
  assert.equal(checks.length, 2);
  assert.ok(checks.every((check) => check.status === "supported" && check.action === "pass"));
  assert.ok(checks.every((check) => check.evidence_refs[0].source_sha256 === PROFILE.source_sha256));
  assert.match(checks[0].summary, /not a coverage decision/i);
  assert.match(checks[1].summary, /premium status still require human verification/i);
});

test("out-of-period dates request human verification without declaring ineligibility", () => {
  const checks = evaluatePolicyRules(fixture({ admission_date: "2027-01-02", discharge_date: "2027-01-03" }));
  assert.equal(checks[0].status, "hold");
  assert.equal(checks[0].action, "ask_clarification");
  assert.doesNotMatch(checks[0].summary, /denied|ineligible|not covered/i);
});

test("mismatched member names hold for clarification", () => {
  const checks = evaluatePolicyRules(fixture({ insured_person_name: "Asha Kumar" }));
  assert.equal(checks[1].status, "hold");
  assert.match(checks[1].question, /check whether the patient is listed/i);
});

test("unsupported UINs and schedule UIN conflicts produce a hold", () => {
  assert.equal(evaluatePolicyRules(fixture({ uin: "HDFHLIP26058V082526" }))[0].status, "hold");
  assert.equal(evaluatePolicyRules(fixture({}, "UIN HDFHLIP26058V082526"))[0].rule_id, "HDFC-OS-SCHEDULE-UIN-01");
});

test("missing schedule dates or member names remain unknown and require clarification", () => {
  const checks = evaluatePolicyRules(fixture({ policy_start_date: "", insured_person_name: "" }));
  assert.ok(checks.every((check) => check.status === "hold" && check.question));
});
