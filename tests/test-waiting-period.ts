// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { screenInitialWaitingPeriod, daysBetween } = require("../src/waiting-period");
const { PROFILE } = require("../src/policy-rules");
function claim(confirmed = {}, uin = PROFILE.uin) {
  return {
    confirmed: {
      uin,
      admission_date: "2026-01-15",
      first_policy_commencement_date: "2026-01-01",
      treatment_cause: "illness",
      ...confirmed,
    },
    documents: [{ id: "schedule-synthetic", kind: "policy_schedule", text_content: "UIN " + uin }],
  };
}
test("calendar-day waiting screen identifies only a possible Excl03 review, not denial", () => {
  const s = screenInitialWaitingPeriod(claim());
  assert.equal(s.date_window, "within_first_30_calendar_days");
  assert.equal(s.elapsed_days, 14);
  assert.equal(s.assessment, "REQUIRES_PROFESSIONAL_REVIEW");
  assert.equal(s.policy_decision, null);
  assert.equal(s.estimated_payable_paise, null);
  assert.equal(s.clause_reference.page, 30);
  assert.equal(s.clause_reference.source_sha256, PROFILE.source_sha256);
  assert.ok(s.next_actions.some((x) => /continuity/i.test(x)));
  assert.ok(s.next_actions.some((x) => /enhanced/i.test(x)));
  assert.ok(s.next_actions.some((x) => /may apply/i.test(x)));
});
test("accident exception remains conditional, not automatic coverage", () => {
  const s = screenInitialWaitingPeriod(claim({ treatment_cause: "accident" }));
  assert.equal(s.date_window, "within_first_30_calendar_days");
  assert.ok(s.next_actions.some((x) => /Accident exception requires independent/i.test(x)));
  assert.equal(s.policy_decision, null);
});
test("no inception or invalid date causes clarification, not false initial wait inference", () => {
  const s = screenInitialWaitingPeriod(claim({ first_policy_commencement_date: "" }));
  assert.equal(s.assessment, "NEEDS_CLARIFICATION");
  assert.equal(s.elapsed_days, null);
  assert.equal(s.date_window, "unknown");
});
test("later admission clears only original date window, never enhances benefits", () => {
  const s = screenInitialWaitingPeriod(claim({ admission_date: "2026-03-01" }));
  assert.equal(s.date_window, "outside_first_30_calendar_days");
  assert.equal(s.assessment, "REQUIRES_PROFESSIONAL_REVIEW");
  assert.equal(s.policy_decision, null);
  assert.ok(s.next_actions.some((x) => /enhanced/i.test(x)));
});
test("unsupported HDFC UIN does not inherit legacy Excl03", () => {
  const s = screenInitialWaitingPeriod(claim({}, "HDFHLIP26058V082526"));
  assert.equal(s.assessment, "UNSUPPORTED_POLICY");
  assert.equal(s.clause_reference, null);
  assert.equal(s.elapsed_days, null);
});
test("cross-year and leap-year differences use exact UTC calendar days", () => {
  assert.equal(daysBetween("2024-02-01", "2024-03-01"), 29);
  assert.equal(daysBetween("2026-12-20", "2027-01-02"), 13);
  assert.equal(daysBetween("2026-01-01", "2026-01-31"), 30);
});
test("enhancement or named insured uncertainty does not generate insurance decision", () => {
  const s = screenInitialWaitingPeriod(claim({ treatment_cause: "unknown", admission_date: "2026-01-31" }));
  assert.equal(s.date_window, "outside_first_30_calendar_days");
  assert.equal(s.treatment_cause, "unknown");
  assert.equal(s.policy_decision, null);
});
