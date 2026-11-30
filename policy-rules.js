"use strict";

const PROFILE = Object.freeze({
  insurer: "HDFC ERGO",
  product: "my: Optima Secure",
  uin: "HDFHLIP25041V062425",
  policy_version: "2025 wording revision",
  source_url:
    "https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf",
  source_sha256:
    "79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5",
  checked_on: "2026-11-30",
});

function clean(value) {
  return String(value ?? "").trim();
}

function validDate(value) {
  const date = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

function normalizeName(value) {
  return clean(value)
    .normalize("NFKC")
    .toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function baseResult(rule_id, condition, section, pages, schedule, action, status, summary, question = null, calculation = null) {
  return {
    rule_id,
    policy_uin: PROFILE.uin,
    policy_version: PROFILE.policy_version,
    review_status: "reviewed",
    condition,
    action,
    status,
    summary,
    question,
    calculation,
    evidence_refs: [
      {
        document_id: schedule.id,
        source_url: PROFILE.source_url,
        source_sha256: PROFILE.source_sha256,
        page: pages[0],
        policy_pages: pages,
        clause: section,
        schedule_page: null,
      },
    ],
  };
}

function evaluatePolicyRules(claim) {
  const confirmed = claim?.confirmed || {};
  const schedule = (claim?.documents || []).find((doc) => doc.kind === "policy_schedule");
  const uin = clean(confirmed.uin).toUpperCase();
  if (!schedule) {
    return [{
      rule_id: "POLICY-SCHEDULE-REQUIRED",
      policy_uin: uin || null,
      policy_version: null,
      review_status: "reviewed",
      condition: "A source policy schedule must be attached before a policy-version check.",
      action: "ask_clarification",
      status: "hold",
      summary: "No policy schedule is attached. Policy checks are paused.",
      question: "Please attach the latest policy schedule and confirm its dates and insured member.",
      calculation: null,
      evidence_refs: [],
    }];
  }
  if (uin !== PROFILE.uin) {
    return [{
      rule_id: "POLICY-PROFILE-UNSUPPORTED",
      policy_uin: uin || null,
      policy_version: null,
      review_status: "reviewed",
      condition: "Only the source-verified HDFC ERGO legacy UIN has reviewed rules in this build.",
      action: "ask_clarification",
      status: "hold",
      summary: "This policy version has no reviewed rule profile here; no policy-specific conclusion was generated.",
      question: "Please confirm the exact UIN and have the applicable policy terms reviewed before relying on this package.",
      calculation: null,
      evidence_refs: [{ document_id: schedule.id, source_url: null, source_sha256: null, page: null, clause: "Claimant-uploaded policy schedule; version not reviewed" }],
    }];
  }

  const sourceText = [schedule.text_content, schedule.extraction?.text, schedule.extraction?.raw_text]
    .filter((value) => typeof value === "string")
    .join("\n");
  const sourceUins = [...new Set(sourceText.match(/\b[A-Z]{4,}\d{5}V\d{6}\b/gi) || [])]
    .map((value) => value.toUpperCase());
  if (sourceUins.length !== 1 || sourceUins[0] !== PROFILE.uin) {
    return [{
      rule_id: "HDFC-OS-SCHEDULE-UIN-01",
      policy_uin: uin,
      policy_version: PROFILE.policy_version,
      review_status: "reviewed",
      condition: "The attached schedule must identify the same policy product UIN as this reviewed rule profile.",
      action: "ask_clarification",
      status: "hold",
      summary: sourceUins.length
        ? "The source schedule contains a UIN that does not match the selected policy rule profile."
        : "The attached schedule's UIN could not be verified from claimant-confirmed text or extraction.",
      question: "Please confirm the schedule's exact UIN and select a rule profile that matches the policy version.",
      calculation: null,
      evidence_refs: [{ document_id: schedule.id, source_url: PROFILE.source_url, source_sha256: PROFILE.source_sha256, page: null, clause: "Uploaded policy schedule UIN" }],
    }];
  }

  const checks = [];
  const start = clean(confirmed.policy_start_date);
  const end = clean(confirmed.policy_end_date);
  const admission = clean(confirmed.admission_date);
  const discharge = clean(confirmed.discharge_date);
  if (![start, end, admission, discharge].every(validDate) || start > end || admission > discharge) {
    checks.push(baseResult(
      "HDFC-OS-POLICY-PERIOD-01",
      "The hospitalization dates must fall within the commencement and expiry dates shown on the latest policy schedule.",
      "A.1.2 Definitions 20 and 22; B.1.1 Hospitalization Expenses",
      [10, 11], schedule, "ask_clarification", "hold",
      "The policy-period comparison could not be completed from confirmed dates.",
      "Please confirm the policy commencement and expiry dates, plus the hospital admission and discharge dates, from the source documents.",
    ));
  } else {
    const within = admission >= start && discharge <= end;
    checks.push(baseResult(
      "HDFC-OS-POLICY-PERIOD-01",
      "The hospitalization dates must fall within the commencement and expiry dates shown on the latest policy schedule.",
      "A.1.2 Definitions 20 and 22; B.1.1 Hospitalization Expenses",
      [10, 11], schedule, within ? "pass" : "ask_clarification", within ? "supported" : "hold",
      within
        ? "Confirmed hospitalization dates fall within the claimant-entered policy period. This is a date comparison only, not a coverage decision."
        : "The confirmed hospitalization dates fall outside the claimant-entered policy period. No denial or coverage conclusion was made.",
      within ? null : "Please recheck the schedule dates, latest renewal or endorsement, and hospitalization dates with a qualified reviewer.",
      { policy_start_date: start, policy_end_date: end, admission_date: admission, discharge_date: discharge, comparison: within ? "within" : "outside" },
    ));
  }

  const patient = normalizeName(confirmed.patient_name);
  const insured = normalizeName(confirmed.insured_person_name);
  if (!patient || !insured) {
    checks.push(baseResult(
      "HDFC-OS-INSURED-MEMBER-01",
      "The hospitalized person's claimant-confirmed name must match the insured person's name copied from the attached schedule.",
      "A.1.2 Definition 15; Policy Schedule definition 22",
      [9, 10], schedule, "ask_clarification", "hold",
      "The member-name comparison needs claimant-confirmed names.",
      "Please confirm the patient's name and insured member name exactly as printed on the latest schedule.",
    ));
  } else {
    const same = patient === insured;
    checks.push(baseResult(
      "HDFC-OS-INSURED-MEMBER-01",
      "The hospitalized person's claimant-confirmed name must match the insured person's name copied from the attached schedule.",
      "A.1.2 Definition 15; Policy Schedule definition 22",
      [9, 10], schedule, same ? "pass" : "ask_clarification", same ? "supported" : "hold",
      same
        ? "Claimant-confirmed patient and insured-member names match. The schedule and premium status still require human verification."
        : "The claimant-confirmed patient and insured-member names differ. No coverage conclusion was made.",
      same ? null : "Please check whether the patient is listed as insured on this schedule and correct the confirmed names or ask an advisor to review.",
      { patient_name: clean(confirmed.patient_name), insured_person_name: clean(confirmed.insured_person_name), comparison: same ? "match" : "different" },
    ));
  }

  return checks;
}

module.exports = { PROFILE, evaluatePolicyRules, validDate, normalizeName };
