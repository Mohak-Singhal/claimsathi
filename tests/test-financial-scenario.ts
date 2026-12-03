// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { simulate, percentBasisPoints } = require("../src/financial-scenario");
const { PROFILE } = require("../src/policy-rules");
const H = (c) => c.repeat(64);
function caseFile(uin = PROFILE.uin) {
  return {
    confirmed: { uin },
    documents: [
      { id: "sched-1", kind: "policy_schedule", sha256: H("a"), text_content: "UIN " + uin },
      { id: "bill-1", kind: "hospital_bill", sha256: H("b"), text_content: "Invented bill" },
      { id: "prev-1", kind: "prior_settlement", sha256: H("c"), text_content: "Invented prior" },
    ],
  };
}
function draft(base = "1000.00") {
  return {
    acknowledge_hypothetical_only: true,
    base_rupees: base,
    base_source: { document_id: "bill-1", source_sha256: H("b") },
    stages: [
      { operation: "CAP", rule_id: "HDFC-OS-FIN-ROOM-01", amount_rupees: "800.00", source: { document_id: "sched-1", source_sha256: H("a") }},
      { operation: "DEDUCTIBLE", rule_id: "HDFC-OS-FIN-AGG-DED-01", amount_rupees: "100.00", source: { document_id: "sched-1", source_sha256: H("a") }},
      { operation: "COPAY", rule_id: "HDFC-OS-FIN-COPAY-01", rate_percent: "10.00", source: { document_id: "sched-1", source_sha256: H("a") }},
    ],
  };
}
test("independent integer-paise oracle: 1000 -> 800 cap -> 700 deductible -> 630 after 10% example", () => {
  const result = simulate(caseFile(), draft());
  assert.equal(result.status, "ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW");
  assert.deepEqual(result.steps.map((x) => [x.before_paise, x.adjustment_paise, x.after_paise]), [
    ["100000", "20000", "80000"], ["80000", "10000", "70000"], ["70000", "7000", "63000"],
  ]);
  assert.equal(result.illustrative_remaining_paise, "63000");
  assert.equal(result.estimated_payable_paise, null);
  assert.equal(result.verified_admissible_paise, null);
  assert.equal(result.insurer_approved_settlement_paise, null);
  assert.equal(result.policy_order_verified, false);
  assert.ok(result.steps.every((s) => s.policy_applicability_verified === false));
});
test("pure decimal parsing and no floating-point rounding: sub-paise rounding is half up", () => {
  assert.equal(percentBasisPoints("0.01"), 1n);
  assert.equal(percentBasisPoints("99.99"), 9999n);
  assert.equal(percentBasisPoints("100.00"), 10000n);
  for (const bad of ["1.001", "1e1", "NaN", ".5", "-1", "100.01", 10, " 5"]) {
    assert.throws(() => percentBasisPoints(bad));
  }
  const input = draft("0.01");
  input.stages = [input.stages[2]];
  input.stages[0].rate_percent = "50.00";
  const result = simulate(caseFile(), input);
  assert.equal(result.steps[0].adjustment_paise, "1");
  assert.equal(result.illustrative_remaining_paise, "0");
});
test("cap never inflates a smaller amount and deductible never makes amounts negative", () => {
  const input = draft("1.25");
  input.stages[0].amount_rupees = "999.00";
  input.stages[1].amount_rupees = "9999.00";
  const result = simulate(caseFile(), input);
  assert.equal(result.steps[0].adjustment_paise, "0");
  assert.equal(result.steps[1].adjustment_paise, "125");
  assert.equal(result.illustrative_remaining_paise, "0");
});
test("stage order is explicitly assumed and changes arithmetic, not policy validation", () => {
  const first = draft();
  const second = draft();
  second.stages = [second.stages[1], second.stages[0], second.stages[2]];
  const a = simulate(caseFile(), first);
  const b = simulate(caseFile(), second);
  assert.equal(a.illustrative_remaining_paise, "63000");
  assert.equal(b.illustrative_remaining_paise, "72000");
  assert.deepEqual(b.submitted_stage_order, ["DEDUCTIBLE", "CAP", "COPAY"]);
  assert.equal(a.policy_order_verified, false);
  assert.equal(b.policy_order_verified, false);
});
test("missing or tampered evidence returns a held scenario with no intermediate numbers", () => {
  const input = draft();
  input.stages[1].source.source_sha256 = H("f");
  const result = simulate(caseFile(), input);
  assert.equal(result.status, "ON_HOLD");
  assert.equal(result.code, "STAGE_SCHEDULE_REFERENCE_INVALID");
  assert.deepEqual(result.steps, []);
  assert.equal(result.illustrative_remaining_paise, null);
});
test("unsupported UIN, endorsement, schedule mismatch, no acknowledgment all fail closed", () => {
  const newer = simulate(caseFile("HDFHLIP26058V082526"), draft());
  assert.equal(newer.code, "POLICY_IDENTITY_HOLD");
  assert.equal(newer.policy_uin, null);
  const altered = caseFile();
  altered.documents[0].text_content = "UIN HDFHLIP26058V082526";
  assert.equal(simulate(altered, draft()).code, "POLICY_IDENTITY_HOLD");
  const endorsed = caseFile();
  endorsed.documents.push({ id: "e", kind: "endorsement", text_content: "Changed" });
  assert.equal(simulate(endorsed, draft()).code, "POLICY_IDENTITY_HOLD");
  const noConsent = draft();
  noConsent.acknowledge_hypothetical_only = false;
  assert.equal(simulate(caseFile(), noConsent).code, "EXPLICIT_SCENARIO_ACKNOWLEDGMENT_REQUIRED");
});
test("invalid amount, percent, operation, duplicate operation and >12 stages all hold", () => {
  const scenarios = [];
  const bad = draft(); bad.stages[0].amount_rupees = "800.001"; scenarios.push([bad,"STAGE_AMOUNT_INVALID"]);
  const p = draft(); p.stages[2].rate_percent = "110"; scenarios.push([p,"PERCENTAGE_INVALID"]);
  const wrong = draft(); wrong.stages[0].rule_id = "HDFC-OS-FIN-COPAY-01"; scenarios.push([wrong,"UNSUPPORTED_SCENARIO_OPERATION"]);
  const dupe = draft(); dupe.stages.push({...dupe.stages[0]}); scenarios.push([dupe,"REPEATED_OPERATION_REQUIRES_REVIEW"]);
  const many = draft(); many.stages = Array(13).fill(many.stages[0]); scenarios.push([many,"SCENARIO_STAGES_REQUIRED"]);
  const large = draft(); large.base_rupees = "99999999999999999.99"; scenarios.push([large,"BASE_AMOUNT_INVALID"]);
  for (const [draft, code] of scenarios) {
    const result = simulate(caseFile(), draft);
    assert.equal(result.code, code);
    assert.deepEqual(result.steps, []);
    assert.equal(result.estimated_payable_paise, null);
  }
});
test("15 independently specified synthetic arithmetic oracles match exact paise, never policy decisions", () => {
  const corpus = require("../data/evals/financial-scenario-oracles.json");
  assert.equal(corpus.cases.length, 15);
  assert.equal(corpus.synthetic_only, true);
  for (const expected of corpus.cases) {
    const input = draft(expected.base_rupees);
    input.stages[0].amount_rupees = expected.cap_rupees;
    input.stages[1].amount_rupees = expected.deductible_rupees;
    input.stages[2].rate_percent = expected.copay_percent;
    const output = simulate(caseFile(), input);
    assert.equal(output.illustrative_remaining_paise, expected.expected_remaining_paise, expected.id);
    assert.equal(output.estimated_payable_paise, null, expected.id);
    assert.equal(output.policy_order_verified, false, expected.id);
  }
});

test("every output is explicitly non-adjudicative, including a mathematically zero result", () => {
  const scenario = draft("0.00");
  const result = simulate(caseFile(), scenario);
  assert.equal(result.illustrative_remaining_paise, "0");
  assert.equal(result.estimated_payable_paise, null);
  assert.equal(result.covered_amount_paise, null);
  assert.ok(result.explanation.includes("NOT"));
});
