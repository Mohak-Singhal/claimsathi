// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildScorecard, PILOT_INPUT_SCHEMA } = require("../src/commercial-pilot-scorecard");

const h = character => character.repeat(64);
function sample() {
  return { schema_version: 1, pilot_token_sha256: h("a"),
    governance: { customer_authorized: true, privacy_reviewed: true, deidentified: true,
      authorization_ref_sha256: h("b"), privacy_review_ref_sha256: h("c"), human_approval_recorded: true },
    cases: [{ case_token_sha256: h("d"), baseline_manual_minutes: 40, assisted_review_minutes: 25,
      money_fields_reviewed: 10, money_fields_corrected: 2, money_fields_unresolved: 1,
      hold_reason: "financial_conflict", rework_round_trips: 1, financial_review_status: "unresolved",
      sie_usage: { billing_status: "unknown", credits_quoted: 7, credits_debited: null } }] };
}

test("scorecard measures operations and keeps accuracy explicitly unmeasured", () => {
  const report = buildScorecard(sample());
  assert.equal(report.operations.observed_minutes_saved, 15);
  assert.equal(report.operations.baseline_p90_minutes_per_case, 40);
  assert.equal(report.operations.assisted_p90_minutes_per_case, 25);
  assert.equal(report.operations.cases_slower_with_assistance, 0);
  assert.equal(report.operations.median_minutes_saved_per_case, 15);
  assert.equal(report.operations.hold_rate_percent, 100);
  assert.equal(report.reviewer_observations.monetary_field_correction_rate_percent, 20);
  assert.equal(report.hosted_usage.confirmed_debited_credits, 0);
  assert.equal(report.hosted_usage.cases_with_settled_credit_records, 0);
  assert.equal(report.hosted_usage.cases_with_unknown_billing, 1);
  assert.match(report.limitations[0], /does not measure OCR accuracy/);
  assert.equal(Object.hasOwn(report, "cases"), false);
});

test("missing customer authorization, privacy review, or human approval fails closed", () => {
  for (const key of ["customer_authorized", "privacy_reviewed", "deidentified", "human_approval_recorded"]) {
    const input = sample(); input.governance[key] = false;
    assert.throws(() => buildScorecard(input), new RegExp("GOVERNANCE_GATE_NOT_ATTESTED_" + key.toUpperCase()));
  }
});

test("patient fields and arbitrary text are rejected instead of copied into the report", () => {
  const input = sample(); input.cases[0].patient_name = "fictional placeholder";
  assert.throws(() => buildScorecard(input), /UNSUPPORTED_FIELD_patient_name/);
});

test("correction counts, duplicate case tokens, and unsettled charges are validated", () => {
  const over = sample(); over.cases[0].money_fields_corrected = 11;
  assert.throws(() => buildScorecard(over), /INVALID_CORRECTED_FIELD_COUNT/);
  const dup = sample(); dup.cases.push({ ...dup.cases[0] });
  assert.throws(() => buildScorecard(dup), /DUPLICATE_CASE_TOKEN/);
  const charge = sample(); charge.cases[0].sie_usage.credits_debited = 0;
  assert.throws(() => buildScorecard(charge), /UNSETTLED_CREDITS_MUST_BE_NULL/);
  const conflict = sample(); conflict.cases[0].financial_review_status = "reconciled";
  assert.throws(() => buildScorecard(conflict), /RECONCILED_WITH_UNRESOLVED_MONEY/);
  const noHold = sample(); noHold.cases[0].hold_reason = "none";
  assert.throws(() => buildScorecard(noHold), /UNRESOLVED_MONEY_REQUIRES_HOLD/);
});

test("zero baselines and zero reviewed fields have null percentages", () => {
  const input = sample(); input.cases[0].baseline_manual_minutes = 0;
  input.cases[0].money_fields_reviewed = 0; input.cases[0].money_fields_corrected = 0;
  input.cases[0].money_fields_unresolved = 0;
  const report = buildScorecard(input);
  assert.equal(report.operations.observed_minutes_saved_percent, null);
  assert.equal(report.reviewer_observations.monetary_field_correction_rate_percent, null);
});

test("published JSON Schema matches the closed, content-free input contract", () => {
  assert.equal(PILOT_INPUT_SCHEMA.additionalProperties, false);
  assert.deepEqual(PILOT_INPUT_SCHEMA.properties.cases.items.additionalProperties, false);
  assert.equal(PILOT_INPUT_SCHEMA.properties.cases.items.properties.sie_usage.allOf.length, 3);
  assert.ok(PILOT_INPUT_SCHEMA.properties.cases.items.properties.case_token_sha256.pattern.includes("64"));
  assert.ok(!Object.hasOwn(PILOT_INPUT_SCHEMA.properties.cases.items.properties, "patient_name"));
});

console.log("commercial pilot scorecard tests passed");
