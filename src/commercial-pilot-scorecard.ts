// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const HASH = /^[a-f0-9]{64}$/;
const CASE_KEYS = new Set([
  "case_token_sha256", "baseline_manual_minutes", "assisted_review_minutes",
  "money_fields_reviewed", "money_fields_corrected", "money_fields_unresolved",
  "hold_reason", "rework_round_trips", "financial_review_status", "sie_usage"
]);
const PILOT_KEYS = new Set(["schema_version", "pilot_token_sha256", "governance", "cases"]);
const GOVERNANCE_KEYS = new Set([
  "customer_authorized", "privacy_reviewed", "deidentified", "authorization_ref_sha256",
  "privacy_review_ref_sha256", "human_approval_recorded"
]);
const SIE_KEYS = new Set(["billing_status", "credits_quoted", "credits_debited"]);
const HASH_SCHEMA = { type: "string", pattern: "^[a-f0-9]{64}$" };
const PILOT_INPUT_SCHEMA = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "ClaimSathi privacy-safe commercial pilot measurements",
  type: "object", additionalProperties: false,
  required: ["schema_version", "pilot_token_sha256", "governance", "cases"],
  properties: {
    schema_version: { const: 1 }, pilot_token_sha256: HASH_SCHEMA,
    governance: {
      type: "object", additionalProperties: false,
      required: ["customer_authorized", "privacy_reviewed", "deidentified", "authorization_ref_sha256", "privacy_review_ref_sha256", "human_approval_recorded"],
      properties: {
        customer_authorized: { const: true }, privacy_reviewed: { const: true }, deidentified: { const: true },
        authorization_ref_sha256: HASH_SCHEMA, privacy_review_ref_sha256: HASH_SCHEMA,
        human_approval_recorded: { const: true }
      }
    },
    cases: { type: "array", minItems: 1, maxItems: 10000, items: {
      type: "object", additionalProperties: false,
      required: ["case_token_sha256", "baseline_manual_minutes", "assisted_review_minutes", "money_fields_reviewed", "money_fields_corrected", "money_fields_unresolved", "hold_reason", "rework_round_trips", "financial_review_status", "sie_usage"],
      properties: {
        case_token_sha256: HASH_SCHEMA,
        baseline_manual_minutes: { type: "integer", minimum: 0, maximum: 1440 },
        assisted_review_minutes: { type: "integer", minimum: 0, maximum: 1440 },
        money_fields_reviewed: { type: "integer", minimum: 0, maximum: 100000 },
        money_fields_corrected: { type: "integer", minimum: 0, maximum: 100000 },
        money_fields_unresolved: { type: "integer", minimum: 0, maximum: 100000 },
        hold_reason: { enum: ["none", "document_quality", "missing_evidence", "financial_conflict", "other"] },
        rework_round_trips: { type: "integer", minimum: 0, maximum: 100 },
        financial_review_status: { enum: ["reconciled", "unresolved", "not_applicable"] },
        sie_usage: {
          type: "object", additionalProperties: false,
          required: ["billing_status", "credits_quoted", "credits_debited"],
          allOf: [
            { if: { properties: { billing_status: { const: "settled" } }, required: ["billing_status"] },
              then: { properties: { credits_debited: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER } } } },
            { if: { properties: { billing_status: { enum: ["unknown", "not_used"] } }, required: ["billing_status"] },
              then: { properties: { credits_debited: { type: "null" } } } },
            { if: { properties: { billing_status: { const: "not_used" } }, required: ["billing_status"] },
              then: { properties: { credits_quoted: { const: 0 } } } }
          ],
          properties: {
            billing_status: { enum: ["not_used", "settled", "unknown"] },
            credits_quoted: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            credits_debited: { anyOf: [{ type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, { type: "null" }] }
          }
        }
      }
    } }
  }
};

function fail(code) { const error = new Error(code); error.code = code; throw error; }
function exactKeys(value, allowed, code) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail(code);
  for (const key of Object.keys(value)) if (!allowed.has(key)) fail("UNSUPPORTED_FIELD_" + key);
}
function integer(value, min, max, code) {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(code);
  return value;
}
function hash(value, code) { if (typeof value !== "string" || !HASH.test(value)) fail(code); }
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(p * sorted.length) - 1];
}
function safeSum(values, code) {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) fail(code);
  }
  return total;
}

function validatePilot(pilot) {
  exactKeys(pilot, PILOT_KEYS, "INVALID_PILOT_SCHEMA");
  if (pilot.schema_version !== 1) fail("UNSUPPORTED_SCHEMA_VERSION");
  hash(pilot.pilot_token_sha256, "INVALID_PILOT_TOKEN");
  exactKeys(pilot.governance, GOVERNANCE_KEYS, "INVALID_GOVERNANCE_SCHEMA");
  for (const key of ["customer_authorized", "privacy_reviewed", "deidentified", "human_approval_recorded"])
    if (pilot.governance[key] !== true) fail("GOVERNANCE_GATE_NOT_ATTESTED_" + key.toUpperCase());
  hash(pilot.governance.authorization_ref_sha256, "INVALID_AUTHORIZATION_REFERENCE");
  hash(pilot.governance.privacy_review_ref_sha256, "INVALID_PRIVACY_REFERENCE");
  if (!Array.isArray(pilot.cases) || pilot.cases.length < 1 || pilot.cases.length > 10000) fail("INVALID_CASE_COUNT");
  const seen = new Set();
  for (const record of pilot.cases) {
    exactKeys(record, CASE_KEYS, "INVALID_CASE_SCHEMA");
    hash(record.case_token_sha256, "INVALID_CASE_TOKEN");
    if (seen.has(record.case_token_sha256)) fail("DUPLICATE_CASE_TOKEN");
    seen.add(record.case_token_sha256);
    integer(record.baseline_manual_minutes, 0, 1440, "INVALID_BASELINE_MINUTES");
    integer(record.assisted_review_minutes, 0, 1440, "INVALID_ASSISTED_MINUTES");
    integer(record.money_fields_reviewed, 0, 100000, "INVALID_REVIEWED_FIELD_COUNT");
    integer(record.money_fields_corrected, 0, record.money_fields_reviewed, "INVALID_CORRECTED_FIELD_COUNT");
    integer(record.money_fields_unresolved, 0, record.money_fields_reviewed, "INVALID_UNRESOLVED_FIELD_COUNT");
    integer(record.rework_round_trips, 0, 100, "INVALID_REWORK_COUNT");
    if (!["none", "document_quality", "missing_evidence", "financial_conflict", "other"].includes(record.hold_reason))
      fail("INVALID_HOLD_REASON");
    if (!["reconciled", "unresolved", "not_applicable"].includes(record.financial_review_status))
      fail("INVALID_FINANCIAL_REVIEW_STATUS");
    if (record.financial_review_status === "reconciled" && record.money_fields_unresolved > 0)
      fail("RECONCILED_WITH_UNRESOLVED_MONEY");
    if (record.money_fields_unresolved > 0 && record.hold_reason === "none")
      fail("UNRESOLVED_MONEY_REQUIRES_HOLD");
    exactKeys(record.sie_usage, SIE_KEYS, "INVALID_SIE_USAGE_SCHEMA");
    integer(record.sie_usage.credits_quoted, 0, Number.MAX_SAFE_INTEGER, "INVALID_CREDIT_QUOTE");
    if (!["not_used", "settled", "unknown"].includes(record.sie_usage.billing_status)) fail("INVALID_BILLING_STATUS");
    if (record.sie_usage.billing_status === "settled")
      integer(record.sie_usage.credits_debited, 0, Number.MAX_SAFE_INTEGER, "INVALID_SETTLED_CREDITS");
    else if (record.sie_usage.credits_debited !== null) fail("UNSETTLED_CREDITS_MUST_BE_NULL");
    if (record.sie_usage.billing_status === "not_used" && (record.sie_usage.credits_quoted !== 0 || record.sie_usage.credits_debited !== null))
      fail("NOT_USED_CREDITS_MUST_BE_ZERO_AND_NULL");
  }
  return pilot;
}

function buildScorecard(input) {
  const pilot = validatePilot(input), cases = pilot.cases;
  const baseline = cases.map(c => c.baseline_manual_minutes);
  const assisted = cases.map(c => c.assisted_review_minutes);
  const deltas = cases.map(c => c.baseline_manual_minutes - c.assisted_review_minutes);
  const baselineTotal = safeSum(baseline, "BASELINE_MINUTE_SUM_OVERFLOW");
  const assistedTotal = safeSum(assisted, "ASSISTED_MINUTE_SUM_OVERFLOW");
  const reviewed = safeSum(cases.map(c => c.money_fields_reviewed), "REVIEWED_FIELD_SUM_OVERFLOW");
  const corrected = safeSum(cases.map(c => c.money_fields_corrected), "CORRECTED_FIELD_SUM_OVERFLOW");
  const unresolved = safeSum(cases.map(c => c.money_fields_unresolved), "UNRESOLVED_FIELD_SUM_OVERFLOW");
  const settledCredits = safeSum(cases.filter(c => c.sie_usage.billing_status === "settled")
    .map(c => c.sie_usage.credits_debited), "SETTLED_CREDIT_SUM_OVERFLOW");
  return {
    schema_version: 1,
    report_kind: "OFFLINE_CUSTOMER_PILOT_OPERATIONS_SCORECARD",
    pilot_token_sha256: pilot.pilot_token_sha256,
    governance_status: "ATTESTATIONS_RECORDED_REQUIRES_CUSTOMER_HUMAN_VERIFICATION",
    case_count: cases.length,
    operations: {
      baseline_manual_minutes_total: baselineTotal,
      assisted_reviewer_minutes_total: assistedTotal,
      observed_minutes_saved: baselineTotal - assistedTotal,
      observed_minutes_saved_percent: baselineTotal === 0 ? null : Math.round((baselineTotal - assistedTotal) / baselineTotal * 10000) / 100,
      baseline_median_minutes_per_case: median(baseline),
      baseline_p90_minutes_per_case: percentile(baseline, 0.9),
      assisted_median_minutes_per_case: median(assisted),
      assisted_p90_minutes_per_case: percentile(assisted, 0.9),
      cases_slower_with_assistance: cases.filter(c => c.assisted_review_minutes > c.baseline_manual_minutes).length,
      median_minutes_saved_per_case: median(deltas),
      held_cases: cases.filter(c => c.hold_reason !== "none").length,
      hold_rate_percent: Math.round(cases.filter(c => c.hold_reason !== "none").length / cases.length * 10000) / 100,
      rework_round_trips: cases.reduce((n, c) => n + c.rework_round_trips, 0),
      cases_with_rework: cases.filter(c => c.rework_round_trips > 0).length
    },
    reviewer_observations: {
      monetary_fields_reviewed: reviewed,
      monetary_fields_corrected: corrected,
      monetary_field_correction_rate_percent: reviewed === 0 ? null : Math.round(corrected / reviewed * 10000) / 100,
      monetary_fields_unresolved_after_review: unresolved,
      cases_financially_unresolved: cases.filter(c => c.financial_review_status === "unresolved").length,
      financial_review_statuses: "Human review observations; not OCR accuracy or insurance adjudication"
    },
    hosted_usage: {
      cases_with_settled_credit_records: cases.filter(c => c.sie_usage.billing_status === "settled").length,
      confirmed_debited_credits: settledCredits,
      cases_with_unknown_billing: cases.filter(c => c.sie_usage.billing_status === "unknown").length,
      quoted_credits: safeSum(cases.map(c => c.sie_usage.credits_quoted), "QUOTED_CREDIT_SUM_OVERFLOW"),
      billing_note: "Unknown billing remains unknown; quoted credits are not treated as debited or free."
    },
    limitations: [
      "This operational scorecard does not measure OCR accuracy, financial correctness, claim eligibility, coverage or payable amounts.",
      "Accuracy requires a frozen, authorized, independently annotated gold set scored by the separate OCR evaluation pathway.",
      "Governance references and attestations require customer and qualified human verification; hashes alone do not prove approval.",
      "The output omits case tokens and source content; input must contain no patient or claimant data."
    ]
  };
}

module.exports = { buildScorecard, validatePilot, PILOT_INPUT_SCHEMA };
