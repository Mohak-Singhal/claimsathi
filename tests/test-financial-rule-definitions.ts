// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assessFinancialRuleReadiness, assertRegistry } = require("../src/financial-rule-definitions");
const { PROFILE } = require("../src/policy-rules");
const registry = require("../data/policies/financial-rules-legacy.json");
const H = (c) => c.repeat(64);
function fixture(uin = PROFILE.uin, docs = null) {
  return {
    confirmed: { uin },
    documents: docs ?? [
      { id: "schedule-1", kind: "policy_schedule", sha256: "a".repeat(64), text_content: "UIN " + uin },
      { id: "bill-1", kind: "hospital_bill", sha256: "b".repeat(64), text_content: "synthetic expense" },
      { id: "prior-1", kind: "prior_settlement", sha256: "c".repeat(64), text_content: "synthetic prior" },
    ],
  };
}
test("legacy registry is internally consistent and anchored to source hash and UIN", () => {
  assert.doesNotThrow(assertRegistry);
  assert.ok(registry.rules.length >= 8);
  assert.equal(registry.uin, PROFILE.uin);
  assert.equal(registry.source_sha256, PROFILE.source_sha256);
  assert.equal(new Set(registry.rules.map((r) => r.id)).size, registry.rules.length);
  for (const rule of registry.rules) {
    assert.ok(rule.printed_pages.every((n) => n >= 1 && n <= PROFILE.source_pages));
    assert.ok(rule.required_facts.every((f) => f.key && (f.source_kind || f.source_kinds?.length)));
    assert.equal(rule.calculation_status, "not_implemented_requires_review");
  }
  assert.deepEqual(registry.rules.find((r) => r.id === "HDFC-OS-FIN-EXCL-01").printed_pages, [11,30,32]);
  assert.deepEqual(registry.rules.find((r) => r.id === "HDFC-OS-FIN-PED-WAIT-01").printed_pages, [25,28]);
});
test("exact legacy UIN exposes evidence contracts but never financial decisions", () => {
  const result = assessFinancialRuleReadiness(fixture());
  assert.equal(result.status, "REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED");
  assert.equal(result.policy_uin, PROFILE.uin);
  assert.equal(result.rules.length, registry.rules.length);
  assert.equal(result.estimated_payable_paise, null);
  for (const rule of result.rules) {
    assert.equal(rule.assessment, "NEEDS_SOURCE_EVIDENCE");
    assert.equal(rule.rule_execution_allowed, false);
    assert.equal(rule.source_reference.source_sha256, PROFILE.source_sha256);
    assert.equal(rule.source_reference.policy_schedule_document_id, "schedule-1");
    assert.equal(rule.approved_amount_paise, null);
    assert.equal(rule.admissible_amount_paise, null);
    assert.ok(rule.missing_or_unverified_facts.length >= 3);
  }
});
test("room and ICU proportionality retain separate scope and exceptions", () => {
  const rules = assessFinancialRuleReadiness(fixture()).rules;
  const room = rules.find((r) => r.rule_id === "HDFC-OS-FIN-ROOM-01");
  const icu = rules.find((r) => r.rule_id === "HDFC-OS-FIN-ICU-01");
  assert.ok(room.scope.includes("differential"));
  assert.ok(icu.scope.includes("not proportionately reduced"));
  assert.ok(room.required_facts.some((f) => f.key === "hospital.differential_associated_billing"));
  assert.ok(icu.required_facts.some((f) => f.key === "hospital.icu_occupancy_days"));
});
test("aggregate deductible cannot be resolved from nominal schedule sum insured alone", () => {
  const result = assessFinancialRuleReadiness(fixture());
  const ded = result.rules.find((r) => r.rule_id === "HDFC-OS-FIN-AGG-DED-01");
  assert.deepEqual(ded.source_reference.printed_pages, [18,19]);
  assert.ok(ded.required_facts.some((f) => f.key === "history.admissible_spend_this_policy_year"));
  assert.ok(ded.unknowns.some((text) => /floater/i.test(text)));
  assert.equal(ded.deductible_applied_paise, null);
});
test("copay contract names the Tier 2 to Tier 1 exception inputs and leaves percentage use unadjudicated", () => {
  const copay = assessFinancialRuleReadiness(fixture()).rules.find((r) => r.rule_id === "HDFC-OS-FIN-COPAY-01");
  assert.deepEqual(copay.source_reference.printed_pages, [3,40,41]);
  assert.ok(copay.required_facts.some((f) => f.key === "insured.residence_city" && f.source_kinds.includes("policy_schedule")));
  assert.ok(copay.required_facts.some((f) => f.key === "hospital.treatment_city" && f.source_kinds.includes("hospital_bill")));
  assert.ok(copay.unknowns.some((text) => /Tier 2.*Tier 1/.test(text)));
  assert.ok(copay.required_facts.some((f) => f.key === "review.unadjudicated_claim_amount_basis"));
  assert.equal(copay.approved_amount_paise, null);
});
test("exclusion wording, personal schedule exclusions and qualified opinion have separate sources", () => {
  const excl = assessFinancialRuleReadiness(fixture()).rules.find((r) => r.rule_id === "HDFC-OS-FIN-EXCL-01");
  assert.ok(excl.required_facts.some((f) => f.key === "wording.applicable_exclusion_text" && f.source_kinds.includes("policy_wording")));
  assert.ok(excl.required_facts.some((f) => f.key === "schedule.personal_exclusions" && f.source_kinds.includes("endorsement")));
  const reviewerOpinion = excl.required_facts.find((f) => f.key === "review.human_applicability_opinion");
  assert.equal(reviewerOpinion.evidence_state, "missing");
  assert.equal(reviewerOpinion.source_kinds[0], "qualified_review");
  const claim = fixture();
  claim.documents.push({ id: "fake-review", kind: "other", sha256: H("d"), text_content: "unqualified upload" });
  claim.financial_context = { facts: {
    "review.human_applicability_opinion": { value: "approve", source_document_id: "fake-review", source_sha256: H("d") },
  }};
  const after = assessFinancialRuleReadiness(claim).rules.find((r) => r.rule_id === "HDFC-OS-FIN-EXCL-01");
  assert.ok(after.missing_or_unverified_facts.includes("review.human_applicability_opinion"));
});
test("full claimant-referenced facts still require a domain reviewer, not automatic coverage", () => {
  const claim = fixture();
  const contract = registry.rules.find((r) => r.id === "HDFC-OS-FIN-ROOM-01");
  claim.financial_context = { facts: Object.fromEntries(contract.required_facts.map((f) => {
    const acceptedKinds = f.source_kinds || [f.source_kind];
    const doc = claim.documents.find((d) => acceptedKinds.includes(d.kind));
    return [f.key, { value: "Claimant says recorded", source_document_id: doc.id, source_sha256: doc.sha256 }];
  })) };
  const result = assessFinancialRuleReadiness(claim);
  const room = result.rules.find((r) => r.rule_id === contract.id);
  assert.equal(room.assessment, "REQUIRES_QUALIFIED_REVIEW");
  assert.equal(room.missing_or_unverified_facts.length, 0);
  assert.equal(room.rule_execution_allowed, false);
  assert.equal(room.approved_amount_paise, null);
});
test("missing or tampered document hash never satisfies a fact input contract", () => {
  const claim = fixture();
  claim.financial_context = { facts: {
    "schedule.room_limit": {
      value: "at actuals", source_document_id: "schedule-1", source_sha256: "f".repeat(64),
    },
  }};
  let room = assessFinancialRuleReadiness(claim).rules.find((r) => r.rule_id === "HDFC-OS-FIN-ROOM-01");
  assert.equal(room.required_facts[0].evidence_state, "unverified_source");
  claim.financial_context.facts["schedule.room_limit"].source_sha256 = "a".repeat(64);
  room = assessFinancialRuleReadiness(claim).rules.find((r) => r.rule_id === "HDFC-OS-FIN-ROOM-01");
  assert.equal(room.required_facts[0].evidence_state, "source_reference_matched_not_content_verified");
});
test("new UIN, unsupported insurer, missing schedule and conflicting UINs reveal no legacy clauses", () => {
  const newer = assessFinancialRuleReadiness(fixture("HDFHLIP26058V082526"));
  const star = assessFinancialRuleReadiness(fixture("SHAHLIP26046V092526"));
  const missing = assessFinancialRuleReadiness(fixture(PROFILE.uin, []));
  const conflict = assessFinancialRuleReadiness(fixture(PROFILE.uin, [
    { id: "schedule-1", kind: "policy_schedule", text_content: "UIN HDFHLIP26058V082526" },
  ]));
  for (const output of [newer, star, missing, conflict]) {
    assert.equal(output.status, "POLICY_IDENTITY_HOLD");
    assert.deepEqual(output.rules, []);
    assert.equal(output.source_url, null);
    assert.equal(output.estimated_payable_paise, null);
  }
});
test("endorsed or multiple schedules fail closed, even if original UIN appears", () => {
  const endorsed = fixture();
  endorsed.documents.push({ id: "endorsement", kind: "endorsement", text_content: "terms changed" });
  const two = fixture();
  two.documents.push({ id: "schedule-2", kind: "policy_schedule", text_content: "UIN " + PROFILE.uin });
  for (const claim of [endorsed, two]) {
    const result = assessFinancialRuleReadiness(claim);
    assert.deepEqual(result.rules, []);
    assert.equal(result.status, "POLICY_IDENTITY_HOLD");
  }
});
