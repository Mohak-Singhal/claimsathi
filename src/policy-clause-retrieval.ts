"use strict";

const contracts = require("../data/policies/financial-rules-legacy.json");
type PolicyProfile = {
  id?: string;
  uin?: string;
  version?: string;
  source_sha256?: string;
  source_url?: string;
};
type PolicyEvidence = {
  source_url?: string;
  source_sha256?: string;
  clause?: string;
};
type PolicyCheck = {
  rule_id?: string;
  policy_uin?: string;
  policy_version?: string;
  condition?: string;
  evidence_refs?: PolicyEvidence[];
};

function exactLegacyProfile(profile: PolicyProfile | null | undefined): boolean {
  return Boolean(profile &&
    profile.id === contracts.profile_id &&
    profile.uin === contracts.uin &&
    profile.version === contracts.policy_version &&
    profile.source_sha256 === contracts.source_sha256 &&
    profile.source_url === contracts.source_url);
}

function buildPolicyClausePool(policyChecks: unknown, selectedProfile: PolicyProfile | null | undefined) {
  if (!selectedProfile) return [];
  const checks = (Array.isArray(policyChecks) ? policyChecks as PolicyCheck[] : [])
    .filter((item) => item && item.rule_id !== "POLICY-VERSION-RESOLUTION-01" &&
      item.policy_uin === selectedProfile.uin &&
      item.policy_version === selectedProfile.version &&
      Array.isArray(item.evidence_refs) && item.evidence_refs.some((ref: PolicyEvidence) =>
        ref.source_url === selectedProfile.source_url &&
        ref.source_sha256 === selectedProfile.source_sha256))
    .map((item) => {
      // Never show a source citation from an unrelated policy edition. A
      // candidate with several references must cite the exact matched hash,
      // not the first reference supplied by an untrusted prior component.
      const matched = (item.evidence_refs || []).filter((ref: PolicyEvidence) =>
        ref?.source_url === selectedProfile.source_url &&
        ref?.source_sha256 === selectedProfile.source_sha256);
      return {
        rule_id: item.rule_id,
        policy_uin: item.policy_uin,
        policy_version: item.policy_version,
        condition: item.condition,
        candidate_text: `${item.rule_id}: ${item.condition} Source clause: ${matched[0]?.clause || "reviewed policy comparison"}.`,
        candidate_kind: "reviewed_policy_comparison",
        applicability: "candidate_only_requires_human_review",
        source_identity_matched_not_applicability_verified: true,
        evidence_refs: matched,
      };
    });

  if (!exactLegacyProfile(selectedProfile)) return checks;
  const financial = contracts.rules.map((rule: { id:string; title:string; scope:string; clause:string; printed_pages:number[] }) => ({
    rule_id: rule.id,
    policy_uin: contracts.uin,
    policy_version: contracts.policy_version,
    condition: rule.scope,
    candidate_text: `${rule.id}: ${rule.title}. Source clause ${rule.clause}. ${rule.scope}`,
    candidate_kind: "non_executable_financial_rule_contract",
    applicability: "candidate_only_requires_human_review",
    financial_calculation_allowed: false,
    evidence_refs: [{
      source_url: contracts.source_url,
      source_sha256: contracts.source_sha256,
      source_checked_on: contracts.source_checked_on,
      policy_pages: rule.printed_pages,
      clause: rule.clause,
    }],
  }));
  const seen = new Set(checks.map((item) => item.rule_id));
  return [...checks, ...financial.filter((item: { rule_id: string }) => !seen.has(item.rule_id))];
}

module.exports = { buildPolicyClausePool, exactLegacyProfile };
