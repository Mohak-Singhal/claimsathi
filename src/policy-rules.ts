// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const manifest = require("../data/policies/manifest.json");
const PROFILES = Object.freeze(manifest.profiles.map((p) => Object.freeze(p)));
const PROFILE = PROFILES.find((p) => p.id === "hdfc-ergo-optima-secure-legacy");

function clean(value) { return String(value ?? "").trim(); }

function validDate(value) {
  const date = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

function normalizeName(value) {
  return clean(value).normalize("NFKC").toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function sourceText(doc) {
  return [doc?.text_content, doc?.extraction?.text, doc?.extraction?.raw_text]
    .filter((value) => typeof value === "string").join("\n");
}

function extractUins(text) {
  return [...new Set((text.match(/\b[A-Z]{4,}\d{5}V\d{6}\b/gi) || []).map((v) => v.toUpperCase()))];
}

function baseResult(profile, rule_id, condition, section, pages, schedule, action, status, summary, question = null, calculation = null) {
  return {
    rule_id, policy_uin: profile.uin, policy_version: profile.version,
    review_status: "reviewed", condition, action, status, summary, question, calculation,
    evidence_refs: [{
      document_id: schedule.id,
      schedule_source_ref: schedule.source_ref || schedule.id,
      schedule_sha256: schedule.sha256 || null,
      source_url: profile.source_url,
      source_sha256: profile.source_sha256,
      source_checked_on: profile.checked_on,
      page: pages[0], policy_pages: pages, clause: section,
      schedule_page: schedule.extraction?.uin_page ?? null,
    }],
  };
}

function hold(rule_id, summary, question, schedule = null, policyUin = null) {
  return [{
    rule_id, policy_uin: policyUin, policy_version: null, review_status: "not_applicable",
    condition: "Exact policy identity and applicable source version must be established before policy rules can run.",
    action: "ask_clarification", status: "hold", summary, question, calculation: null,
    evidence_refs: schedule ? [{
      document_id: schedule.id, schedule_source_ref: schedule.source_ref || schedule.id,
      schedule_sha256: schedule.sha256 || null, source_url: null, source_sha256: null,
      page: schedule.extraction?.uin_page ?? null, clause: "Uploaded policy schedule identity; not matched to a reviewed wording profile",
    }] : [],
  }];
}

function resolutionRecord(resolved) {
  const profile = resolved.profile || null;
  return {
    rule_id: "POLICY-VERSION-RESOLUTION-01",
    kind: "policy_version_resolution",
    policy_uin: profile?.uin || resolved.identity_uin || null,
    policy_version: profile?.version || null,
    review_status: profile?.rule_profile_supported ? "reviewed" : "not_applicable",
    action: profile?.rule_profile_supported ? "resolved" : "ask_clarification",
    status: resolved.identity_status === "verified_exact_uin" ? "supported" : "hold",
    identity_status: resolved.identity_status,
    resolution: {
      identity_status: resolved.identity_status,
      schedule_document_id: resolved.schedule?.id || null,
      selected_profile: profile ? {
        id: profile.id, insurer: profile.insurer, product: profile.product,
        uin: profile.uin, version: profile.version,
        source_url: profile.source_url, source_sha256: profile.source_sha256,
        checked_on: profile.checked_on,
        effective_from: profile.effective_from, effective_to: profile.effective_to,
      } : null,
      unknown_rule_categories: profile?.unsupported_conditions || [
        "policy version", "coverage/admissibility", "waiting periods", "room limits",
        "co-payment", "deductibles", "sublimits", "exclusions", "benefit balances",
        "restoration", "endorsements", "continuity", "medical necessity",
      ],
    },
    condition: "Policy version selection requires an exact schedule UIN and a reviewed version profile.",
    summary: resolved.identity_status === "verified_exact_uin"
      ? "Exact schedule UIN matched a source-identified policy version. Only the listed reviewed checks may run."
      : "Policy identity or applicable rules are incomplete; no policy-specific financial conclusion was generated.",
    question: resolved.identity_status === "verified_exact_uin" ? null : "Confirm the current schedule and have unresolved terms reviewed.",
    calculation: null,
    evidence_refs: resolved.schedule ? [{
      document_id: resolved.schedule.id,
      schedule_source_ref: resolved.schedule.source_ref || resolved.schedule.id,
      schedule_sha256: resolved.schedule.sha256 || null,
      source_url: profile?.source_url || null,
      source_sha256: profile?.source_sha256 || null,
      source_checked_on: profile?.checked_on || null,
      page: resolved.schedule.extraction?.uin_page ?? null,
      clause: "Exact UIN identity check against attached schedule",
    }] : [],
  };
}

function resolveProfile(claim) {
  const docs = Array.isArray(claim?.documents) ? claim.documents : [];
  const schedules = docs.filter((doc) => doc.kind === "policy_schedule");
  if (!schedules.length) return { identity_status: "schedule_missing", error: hold("POLICY-SCHEDULE-REQUIRED", "No policy schedule is attached. Policy checks are paused.", "Please attach the latest schedule and confirm its policy number, UIN and dates.", null, clean(claim?.confirmed?.uin).toUpperCase() || null) };
  if (schedules.length !== 1) return { identity_status: "schedule_ambiguous", schedule: schedules[0], error: hold("POLICY-SCHEDULE-AMBIGUOUS", "Multiple policy schedules are attached, so the active policy version cannot be selected safely.", "Please identify the latest schedule and resolve any renewal or endorsement differences with a reviewer.", schedules[0]) };
  const schedule = schedules[0];
  const endorsements = docs.filter((doc) => doc.kind === "endorsement");
  if (endorsements.length || /\bendorsement\b/i.test(sourceText(schedule))) {
    return { identity_status: "endorsement_unresolved", schedule, error: hold("POLICY-ENDORSEMENT-REVIEW-REQUIRED", "An endorsement is present or referenced, but its effect has not been reviewed in this build.", "Please have the policy schedule and every endorsement reviewed together before applying policy-specific rules.", schedule) };
  }
  const sourceUins = extractUins(sourceText(schedule));
  const confirmedUin = clean(claim?.confirmed?.uin).toUpperCase();
  if (sourceUins.length !== 1) return { identity_status: sourceUins.length ? "schedule_uin_ambiguous" : "schedule_uin_missing", schedule, identity_uin: confirmedUin || null, error: hold("POLICY-SCHEDULE-UIN-AMBIGUOUS", sourceUins.length ? "The schedule contains multiple UINs." : "The schedule UIN could not be read from its source text.", "Please verify the UIN shown on the latest policy schedule.", schedule, confirmedUin || null) };
  if (!confirmedUin || confirmedUin !== sourceUins[0]) return { identity_status: "claimant_schedule_uin_mismatch", schedule, identity_uin: sourceUins[0], error: hold("POLICY-UIN-CONFIRMATION-MISMATCH", "The claimant-confirmed UIN does not exactly match the single UIN read from the attached schedule.", "Please confirm the exact UIN on this schedule; do not rely on the entered UIN alone.", schedule, sourceUins[0]) };
  const profile = PROFILES.find((p) => p.uin === sourceUins[0]);
  if (!profile || !profile.rule_profile_supported) return { identity_status: "identified_rules_unsupported", schedule, identity_uin: sourceUins[0], profile: profile || null, error: hold("POLICY-PROFILE-UNSUPPORTED", "This exact policy version is identified, but no policy-specific rules have been reviewed for it in this build.", "Please have the applicable policy wording and schedule reviewed before relying on a policy-specific assessment.", schedule, sourceUins[0]) };
  return { identity_status: "verified_exact_uin", profile, schedule };
}

function evaluatePolicyRules(claim) {
  const resolved = resolveProfile(claim);
  if (resolved.error) return [resolutionRecord(resolved), ...resolved.error];
  const { profile, schedule } = resolved;
  const confirmed = claim?.confirmed || {};
  const checks = [];
  const start = clean(confirmed.policy_start_date), end = clean(confirmed.policy_end_date);
  const admission = clean(confirmed.admission_date), discharge = clean(confirmed.discharge_date);
  if (![start, end, admission, discharge].every(validDate) || start > end || admission > discharge) {
    checks.push(baseResult(profile, "HDFC-OS-POLICY-PERIOD-01",
      "Compare claimant-confirmed hospitalization dates with claimant-confirmed schedule policy dates.",
      "A.1.2 Definitions 20 and 22; B.1.1 Hospitalization Expenses", [10, 11], schedule,
      "ask_clarification", "hold", "The policy-period comparison could not be completed from valid confirmed dates.",
      "Please confirm policy commencement and expiry dates and hospital admission and discharge dates from the source documents."));
  } else {
    const within = admission >= start && discharge <= end;
    checks.push(baseResult(profile, "HDFC-OS-POLICY-PERIOD-01",
      "Compare claimant-confirmed hospitalization dates with claimant-confirmed schedule policy dates.",
      "A.1.2 Definitions 20 and 22; B.1.1 Hospitalization Expenses", [10, 11], schedule,
      within ? "pass" : "ask_clarification", within ? "supported" : "hold",
      within ? "Confirmed dates fall within the claimant-entered policy period. This is a date comparison only, not a coverage decision."
        : "Confirmed dates fall outside the claimant-entered policy period. No denial or coverage conclusion was made.",
      within ? null : "Recheck the schedule, latest renewal or endorsement and hospitalization dates with a qualified reviewer.",
      { policy_start_date: start, policy_end_date: end, admission_date: admission, discharge_date: discharge, comparison: within ? "within" : "outside" }));
  }

  const patient = normalizeName(confirmed.patient_name), insured = normalizeName(confirmed.insured_person_name);
  if (!patient || !insured) {
    checks.push(baseResult(profile, "HDFC-OS-INSURED-MEMBER-01",
      "Compare claimant-confirmed patient and insured member names copied from the attached schedule.",
      "A.1.2 Definition 15; Policy Schedule definition 22", [9, 10], schedule,
      "ask_clarification", "hold", "The member-name comparison needs claimant-confirmed names.",
      "Please confirm the patient name and insured member name exactly as shown on the latest schedule."));
  } else {
    const same = patient === insured;
    checks.push(baseResult(profile, "HDFC-OS-INSURED-MEMBER-01",
      "Compare claimant-confirmed patient and insured member names copied from the attached schedule.",
      "A.1.2 Definition 15; Policy Schedule definition 22", [9, 10], schedule,
      same ? "pass" : "ask_clarification", same ? "supported" : "hold",
      same ? "Claimant-confirmed patient and insured member names match. Schedule content and premium status still require human verification."
        : "The claimant-confirmed names differ. No coverage conclusion was made.",
      same ? null : "Check whether the patient is listed as insured on this schedule and correct the confirmed names or ask an advisor to review.",
      { patient_name: clean(confirmed.patient_name), insured_person_name: clean(confirmed.insured_person_name), comparison: same ? "match" : "different" }));
  }
  return [resolutionRecord(resolved), ...checks];
}

module.exports = { PROFILE, PROFILES, evaluatePolicyRules, resolveProfile, validDate, normalizeName };
