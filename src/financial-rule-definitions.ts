// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Reviewed wording contracts: source-linked applicability QUESTIONS, not executable
// insurer decisions. Claimant-provided evidence references never prove eligibility.
const manifest = require("../data/policies/manifest.json");
const registry = require("../data/policies/financial-rules-legacy.json");
const { resolveProfile } = require("./policy-rules");

function assertRegistry() {
  const profile = manifest.profiles.find((p) => p.id === registry.profile_id);
  if (!profile || !profile.rule_profile_supported ||
      profile.uin !== registry.uin || profile.version !== registry.policy_version ||
      profile.source_url !== registry.source_url || profile.source_sha256 !== registry.source_sha256)
    throw new Error("FINANCIAL_RULE_REGISTRY_PROFILE_MISMATCH");
  const ids = new Set();
  for (const rule of registry.rules) {
    if (ids.has(rule.id) || !/^HDFC-OS-FIN-[A-Z-]+-\d{2}$/.test(rule.id))
      throw new Error("FINANCIAL_RULE_DUPLICATE_OR_INVALID_ID");
    ids.add(rule.id);
    if (!rule.clause || !rule.printed_pages?.length || rule.printed_pages.some(
      (n) => !Number.isInteger(n) || n < 1 || n > profile.source_pages))
      throw new Error("FINANCIAL_RULE_SOURCE_REFERENCE_INVALID");
    if (!Array.isArray(rule.required_facts) || !rule.required_facts.length ||
        rule.required_facts.some((f) => !f.key || !(f.source_kind || f.source_kinds?.length)) ||
        rule.calculation_status !== "not_implemented_requires_review")
      throw new Error("FINANCIAL_RULE_INPUT_CONTRACT_INVALID");
  }
}
assertRegistry();

function evidenceStatus(fact, claim, kinds) {
  if (!fact || typeof fact !== "object" || Array.isArray(fact) ||
      fact.value == null || String(fact.value).trim() === "")
    return "missing";
  const acceptedKinds = Array.isArray(kinds) ? kinds : [kinds];
  if (acceptedKinds.includes("qualified_review")) return "qualified_review_not_recorded";
  const document = (claim?.documents || []).find((doc) =>
    doc.id === fact.source_document_id && acceptedKinds.includes(doc.kind));
  if (!document || typeof document.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(document.sha256) ||
      fact.source_sha256 !== document.sha256)
    return "unverified_source";
  return "source_reference_matched_not_content_verified";
}

function assessFinancialRuleReadiness(claim) {
  const resolved = resolveProfile(claim);
  if (resolved.identity_status !== "verified_exact_uin" ||
      resolved.profile?.id !== registry.profile_id) {
    return {
      status: "POLICY_IDENTITY_HOLD",
      identity_status: resolved.identity_status,
      policy_uin: null,
      policy_version: null,
      source_url: null,
      source_sha256: null,
      rules: [],
      eligible_amount_paise: null,
      estimated_payable_paise: null,
      explanation: "Financial rule definitions are isolated by exact schedule UIN and reviewed source version. No policy-specific rule is exposed on ambiguous, unsupported or conflicting identity.",
    };
  }
  const facts = claim?.financial_context?.facts || {};
  const rules = registry.rules.map((rule) => {
    const inputs = rule.required_facts.map((f) => {
      const acceptedKinds = f.source_kinds || [f.source_kind];
      const state = evidenceStatus(Object.hasOwn(facts, f.key) ? facts[f.key] : null, claim, acceptedKinds);
      return { key: f.key, source_kinds: acceptedKinds.filter(Boolean), evidence_state: state };
    });
    const missing = inputs.filter((f) => f.evidence_state !== "source_reference_matched_not_content_verified");
    return {
      rule_id: rule.id,
      title: rule.title,
      assessment: missing.length ? "NEEDS_SOURCE_EVIDENCE" : "REQUIRES_QUALIFIED_REVIEW",
      rule_execution_allowed: false,
      policy_uin: registry.uin,
      policy_version: registry.policy_version,
      source_reference: {
        source_url: registry.source_url,
        source_sha256: registry.source_sha256,
        source_checked_on: registry.source_checked_on,
        clause: rule.clause,
        printed_pages: rule.printed_pages,
        policy_schedule_document_id: resolved.schedule.id,
        policy_schedule_sha256: resolved.schedule.sha256 || null,
      },
      scope: rule.scope,
      required_facts: inputs,
      missing_or_unverified_facts: missing.map((f) => f.key),
      unknowns: rule.unknowns,
      calculation_status: rule.calculation_status,
      admissible_amount_paise: null,
      deductible_applied_paise: null,
      copay_applied_paise: null,
      approved_amount_paise: null,
      next_action: missing.length
        ? "Collect claimant-checked source-specific inputs, then obtain a qualified review of applicability."
        : "Source references are consistent but contents, exceptions, ordering and applicability require qualified insurance-domain review.",
    };
  });
  return {
    status: "REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED",
    identity_status: resolved.identity_status,
    policy_uin: registry.uin,
    policy_version: registry.policy_version,
    source_url: registry.source_url,
    source_sha256: registry.source_sha256,
    rules,
    eligible_amount_paise: null,
    estimated_payable_paise: null,
    explanation: "These contracts enumerate required evidence and official clauses. No definition independently authorizes coverage, deduction or payment.",
  };
}

module.exports = { assessFinancialRuleReadiness, assertRegistry };
