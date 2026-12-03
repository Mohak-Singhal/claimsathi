// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// A counterfactual arithmetic workbook, NOT an insurer calculation. All amounts
// and ordering are explicit assumptions; no external insurance meaning is inferred.
const { paise } = require("./financial-ledger");
const { assessFinancialRuleReadiness } = require("./financial-rule-definitions");
const MAX = 999999999999999999n;
const OP_RULES = Object.freeze({
  CAP: new Set(["HDFC-OS-FIN-ROOM-01", "HDFC-OS-FIN-ICU-01", "HDFC-OS-FIN-SUBLIMIT-01"]),
  DEDUCTIBLE: new Set(["HDFC-OS-FIN-AGG-DED-01"]),
  COPAY: new Set(["HDFC-OS-FIN-COPAY-01"]),
});
function percentBasisPoints(value) {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d?\d?)(?:\.\d{1,2})?$/.test(value))
    throw new TypeError("Percentage must be a decimal string with at most two places");
  const [whole, frac = ""] = value.split(".");
  const points = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  if (points > 10000n) throw new RangeError("Percent must not exceed 100");
  return points;
}
function reference(claim, value, kind) {
  const document = (claim?.documents || []).find((d) =>
    d.kind === kind && d.id === value?.document_id);
  return Boolean(document && /^[a-f0-9]{64}$/.test(document.sha256 || "") &&
    value?.source_sha256 === document.sha256);
}
function held(code, details, identity = null) {
  return {
    status: "ON_HOLD", code, details,
    policy_uin: identity?.policy_uin || null,
    financial_type: "counterfactual_assumptions_only",
    illustrative_remaining_paise: null,
    estimated_payable_paise: null,
    insurer_approved_settlement_paise: null,
    steps: [],
  };
}
function simulate(claim, draft) {
  const readiness = assessFinancialRuleReadiness(claim);
  if (readiness.status !== "REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED")
    return held("POLICY_IDENTITY_HOLD", readiness.identity_status);
  if (draft?.acknowledge_hypothetical_only !== true)
    return held("EXPLICIT_SCENARIO_ACKNOWLEDGMENT_REQUIRED", "Explicitly acknowledge this is not a claim estimate.", readiness);
  if (!Array.isArray(draft?.stages) || draft.stages.length < 1 || draft.stages.length > 12)
    return held("SCENARIO_STAGES_REQUIRED", "Provide 1–12 explicit ordered arithmetic assumptions.", readiness);
  if (!reference(claim, draft.base_source, "hospital_bill"))
    return held("BASE_BILL_REFERENCE_INVALID", "Select a matching uploaded hospital bill and its SHA-256.", readiness);
  let current;
  try { current = paise(draft.base_rupees); }
  catch { return held("BASE_AMOUNT_INVALID", "The assumed base must be an exact rupee decimal string.", readiness); }
  const base = current;
  const steps = [];
  const used = new Set();
  for (const [index, stage] of draft.stages.entries()) {
    const operation = stage?.operation;
    const id = stage?.rule_id;
    const rule = readiness.rules.find((r) => r.rule_id === id);
    if (!OP_RULES[operation]?.has(id) || !rule ||
        rule.rule_execution_allowed !== false)
      return held("UNSUPPORTED_SCENARIO_OPERATION", { index }, readiness);
    if (used.has(operation))
      return held("REPEATED_OPERATION_REQUIRES_REVIEW", { index, operation }, readiness);
    used.add(operation);
    if (!reference(claim, stage.source, "policy_schedule"))
      return held("STAGE_SCHEDULE_REFERENCE_INVALID", { index, operation }, readiness);
    const before = current;
    let applied, rate = null;
    if (operation === "COPAY") {
      try { rate = percentBasisPoints(stage.rate_percent); }
      catch { return held("PERCENTAGE_INVALID", { index }, readiness); }
      // Explicit half-up rounding to a single paise, never float arithmetic.
      applied = (current * rate + 5000n) / 10000n;
      current -= applied;
    } else {
      let amount;
      try { amount = paise(stage.amount_rupees); }
      catch { return held("STAGE_AMOUNT_INVALID", { index }, readiness); }
      if (operation === "CAP") {
        current = current < amount ? current : amount;
        applied = before - current;
      } else {
        applied = current < amount ? current : amount;
        current -= applied;
      }
    }
    if (current < 0n || current > MAX || current + applied !== before)
      return held("SCENARIO_ARITHMETIC_INVALID", { index }, readiness);
    steps.push({
      index, operation, contract_id: id, assumed_order: index + 1,
      before_paise: before.toString(), adjustment_paise: applied.toString(),
      after_paise: current.toString(),
      rate_basis_points: rate === null ? null : rate.toString(),
      source_document_id: stage.source.document_id,
      policy_applicability_verified: false,
      qualified_interpretation: "NOT_REVIEWED",
    });
  }
  return {
    status: "ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW",
    policy_uin: readiness.policy_uin,
    policy_version: readiness.policy_version,
    source_sha256: readiness.source_sha256,
    financial_type: "counterfactual_assumptions_only",
    base_paise: base.toString(),
    submitted_stage_order: draft.stages.map((s) => s.operation),
    steps,
    illustrative_remaining_paise: current.toString(),
    covered_amount_paise: null,
    verified_admissible_paise: null,
    estimated_payable_paise: null,
    insurer_approved_settlement_paise: null,
    policy_order_verified: false,
    material_unknowns: [
      "Original claimant amounts are not verified against the source document contents.",
      "Assumed stage order, selected plan benefits, exceptions and policy applicability are unreviewed.",
      "Prior settlements and annual benefit utilization are not verified by the arithmetic scenario.",
      "A matched file hash does not validate the medical evidence, bill value or policy interpretation.",
    ],
    explanation: "Counterfactual arithmetic only. The last amount is NOT eligible, payable, insurer-approved or even a provisional claim estimate.",
  };
}
module.exports = { simulate, percentBasisPoints };
