// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// A clause-backed *screen*, never a coverage decision. The insured's schedule,
// first inception, clinical cause, continuity and enhanced SI require human review.
const { resolveProfile, validDate } = require("./policy-rules");
const LEGACY_UIN = "HDFHLIP25041V062425";
const RULE_ID = "HDFC-OS-INITIAL-WAIT-EXCL03-SCREEN";
function daysBetween(start, end) {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / 86400000);
}
function screenInitialWaitingPeriod(claim) {
  const resolved = resolveProfile(claim);
  const profile = resolved.profile;
  if (resolved.identity_status !== "verified_exact_uin" || profile?.uin !== LEGACY_UIN) {
    return {
      rule_id: RULE_ID, assessment: "UNSUPPORTED_POLICY",
      clause_reference: null, date_window: "not_evaluated", elapsed_days: null,
      next_actions: ["Establish the exact policy schedule UIN and reviewed wording version before this screen can run."],
      reason: "No applicable reviewed legacy policy profile could be established.",
      policy_decision: null, estimated_payable_paise: null,
    };
  }
  const c = claim?.confirmed || {};
  const inception = String(c.first_policy_commencement_date || "").trim();
  const admission = String(c.admission_date || "").trim();
  const issues = [];
  if (!validDate(inception)) issues.push("First-ever policy commencement date is unverified or missing; do not replace it with the latest renewal start date.");
  if (!validDate(admission)) issues.push("Admission date must be confirmed from the hospital record.");
  const elapsed = validDate(inception) && validDate(admission) ? daysBetween(inception, admission) : null;
  if (elapsed !== null && elapsed < 0) issues.push("Admission precedes the entered first policy commencement; check policy history and treatment dates.");
  const dateWindow = elapsed === null || elapsed < 0 ? "unknown"
    : elapsed < 30 ? "within_first_30_calendar_days" : "outside_first_30_calendar_days";
  const cause = ["illness", "accident"].includes(c.treatment_cause) ? c.treatment_cause : "unknown";
  if (cause === "unknown") issues.push("Clinical cause (illness or accident) is not confirmed; an accident exception cannot be assessed.");
  if (cause === "accident") issues.push("Accident exception requires independent treatment and coverage evidence; do not infer admissibility.");
  issues.push("Continuity for over twelve months, portability and any renewal history require documentary review.");
  issues.push("Any subsequently enhanced sum insured and its date must be verified; the 30-day provision may reapply to the enhanced portion.");
  if (dateWindow === "within_first_30_calendar_days" && cause === "illness")
    issues.push("The Excl03 initial waiting-period provision may apply; seek qualified review before any exclusion determination.");
  const refs = [{
    document_id: resolved.schedule.id,
    source_url: profile.source_url, source_sha256: profile.source_sha256,
    policy_uin: profile.uin, policy_version: profile.version,
    clause: "C.1.c 30-day waiting period (Excl03), subclauses i–iii",
    page: 30, // printed policy page; zero-based PDF page index is 29
    source_page_index: 29,
    schedule_source_ref: resolved.schedule.source_ref || resolved.schedule.id,
  }];
  return {
    rule_id: RULE_ID,
    assessment: validDate(inception) && validDate(admission) && elapsed >= 0
      ? "REQUIRES_PROFESSIONAL_REVIEW" : "NEEDS_CLARIFICATION",
    policy_uin: profile.uin, policy_version: profile.version,
    clause_reference: refs[0],
    date_window: dateWindow, elapsed_days: elapsed === null || elapsed < 0 ? null : elapsed,
    treatment_cause: cause,
    evidence_refs: refs,
    next_actions: issues,
    reason: "This is a calendar-day screening indicator and exception checklist, not a determination of whether Excl03 excludes any expense.",
    policy_decision: null, estimated_payable_paise: null,
  };
}
module.exports = { screenInitialWaitingPeriod, daysBetween, RULE_ID };
