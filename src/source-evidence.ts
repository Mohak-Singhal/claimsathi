// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// A provenance workflow for uploaded documents. Finding a literal excerpt and
// obtaining a self-declared human acknowledgment do NOT establish independent
// authenticity, policy applicability, medical judgment, or insurance eligibility.
const { assessFinancialRuleReadiness } = require("./financial-rule-definitions");
const registry = require("../data/policies/financial-rules-legacy.json");
const { resolveProfile } = require("./policy-rules");

const MAX_FACTS = 100;
function canonical(s) {
  return String(s || "").normalize("NFKC").replace(/\s+/gu, " ").trim();
}
// Match the *entire* claimed source token. Substring matching incorrectly
// accepted a claimed "400" inside "1400" or "Room" inside "Bedroom".
// This is still only textual anchoring, not invoice/source authenticity.
const WORD = /[\p{L}\p{N}]/u;
function containsLiteralValue(quote, value) {
  const text = canonical(quote), needle = canonical(value);
  if (!needle) return false;
  let index = text.indexOf(needle);
  while (index >= 0) {
    const before = index ? text[index - 1] : "";
    const after = text[index + needle.length] || "";
    const leadingNumeric = /\p{N}/u.test(needle[0]);
    const trailingNumeric = /\p{N}/u.test(needle[needle.length - 1]);
    const leftInvalid = before && (WORD.test(before) && WORD.test(needle[0]) ||
      leadingNumeric && /[.,]/.test(before));
    const rightInvalid = after && (WORD.test(after) && WORD.test(needle[needle.length - 1]) ||
      trailingNumeric && /[.,]/.test(after));
    if (!leftInvalid && !rightInvalid)
      return true;
    index = text.indexOf(needle, index + 1);
  }
  return false;
}
const contracts = new Map(registry.rules.flatMap((rule) =>
  rule.required_facts.map((fact) => [fact.key, fact])));
function allowedKinds(spec) {
  return spec?.source_kinds || (spec?.source_kind ? [spec.source_kind] : []);
}
function hold(code, reason) {
  return { status: "HOLD", code, reason, submitted: false,
    insurer_decision: null, estimated_payable_paise: null };
}
function documentText(doc) {
  if (doc?.mime_type === "text/plain" && typeof doc.text_content === "string")
    return { text: doc.text_content, origin: "CLAIMANT_UPLOADED_PLAIN_TEXT" };
  if (typeof doc?.extraction?.text === "string" && doc.extraction.text.trim())
    return { text: doc.extraction.text, origin: "MODEL_EXTRACTED_TEXT_UNVERIFIED" };
  return null;
}
function recordFact(claim, submitted, eventId, at) {
  const selection = resolveProfile(claim);
  if (selection.identity_status !== "verified_exact_uin" ||
      selection.profile.id !== registry.profile_id)
    return hold("POLICY_IDENTITY_HOLD", "Only the exact supported HDFC legacy policy can record these wording-bound fact contracts.");
  const factKey = submitted?.fact_key;
  const spec = contracts.get(factKey);
  if (!spec || typeof factKey !== "string")
    return hold("UNKNOWN_FACT_CONTRACT", "Select an existing source input contract.");
  if (factKey.startsWith("review.") || allowedKinds(spec).includes("qualified_review"))
    return hold("QUALIFIED_REVIEW_NOT_SUPPORTED", "A self-declared upload/review cannot establish qualified insurance-domain sign-off.");
  if (submitted?.claimant_acknowledged !== true)
    return hold("ACKNOWLEDGMENT_REQUIRED", "A claimant must explicitly confirm that this is a reviewable source-text entry.");
  const value = submitted?.value;
  const quote = submitted?.source_quote;
  if (typeof value !== "string" || !value.trim() || value.length > 160 ||
      typeof quote !== "string" || quote.trim().length < 4 || quote.length > 600)
    return hold("VALUE_OR_QUOTE_INVALID", "Provide a short source value and a short exact excerpt.");
  const doc = (claim.documents || []).find((d) => d.id === submitted.source_document_id);
  if (!doc || !allowedKinds(spec).includes(doc.kind) ||
      !/^[a-f0-9]{64}$/.test(doc.sha256 || "") ||
      submitted.source_sha256 !== doc.sha256)
    return hold("SOURCE_ID_KIND_OR_HASH_MISMATCH", "Use the uploaded original document ID, permitted document kind, and exact current SHA-256.");
  const source = documentText(doc);
  if (!source)
    return hold("READABLE_TEXT_REQUIRED", "Uploaded image/PDF has no reviewable text; extract it with consent or use an actual text document.");
  const exact = canonical(quote);
  if (!canonical(source.text).includes(exact))
    return hold("QUOTE_NOT_FOUND_IN_SOURCE", "The excerpt is not present in the saved source text.");
  if (!containsLiteralValue(exact, value))
    return hold("VALUE_NOT_PRESENT_IN_QUOTE", "The asserted value must appear as a complete textual value in the matched excerpt.");
  const previous = claim.financial_context?.facts || {};
  if (!Object.hasOwn(previous, factKey) && Object.keys(previous).length >= MAX_FACTS)
    return hold("TOO_MANY_FACTS", "Review evidence in batches of up to 100 fact contracts.");
  const record = {
    value: value.trim(), source_document_id: doc.id, source_sha256: doc.sha256,
    source_kind: doc.kind, source_quote: quote.trim(), source_text_origin: source.origin,
    source_text_anchor: "EXACT_TEXT_MATCHED_NOT_AUTHENTICATED",
    status: "AWAITING_HUMAN_CROSSCHECK",
    claimant_acknowledged: true,
    reviewer: null,
    recorded_at: at, record_id: eventId,
  };
  claim.financial_context ||= {};
  claim.financial_context.facts ||= {};
  claim.financial_context.facts[factKey] = record;
  return { status: record.status, fact_key: factKey, record, submitted: true,
    insurer_decision: null, estimated_payable_paise: null };
}
function crosscheckFact(claim, input, eventId, at) {
  const selected = resolveProfile(claim);
  if (selected.identity_status !== "verified_exact_uin" ||
      selected.profile.id !== registry.profile_id)
    return hold("POLICY_IDENTITY_HOLD", "Policy identity must be resolved before crosschecking inputs.");
  const factKey = input?.fact_key;
  if (typeof factKey !== "string" || !contracts.has(factKey) ||
      factKey.startsWith("review.") || allowedKinds(contracts.get(factKey)).includes("qualified_review"))
    return hold("UNKNOWN_FACT_CONTRACT", "Only registered source input contracts can be crosschecked.");
  const record = claim.financial_context?.facts?.[factKey];
  if (!record || record.status !== "AWAITING_HUMAN_CROSSCHECK")
    return hold("PENDING_FACT_REQUIRED", "Submit an anchored fact first; disputed facts must be re-entered from the source.");
  if (input?.record_id !== record.record_id)
    return hold("STALE_FACT_REVISION", "Review the current revision of the source record.");
  const decision = input?.decision;
  if (!["matches_source", "disputed"].includes(decision))
    return hold("EXPLICIT_REVIEW_DECISION_REQUIRED", "Record an explicit source-match or dispute decision.");
  if (!["claimant", "advisor", "other"].includes(input?.reviewer_role))
    return hold("REVIEWER_ROLE_REQUIRED", "A self-declared reviewer role is required; no professional qualification is inferred.");
  if (typeof input?.reviewer_note !== "string" ||
      input.reviewer_note.trim().length < 8 || input.reviewer_note.length > 500)
    return hold("REVIEW_NOTE_REQUIRED", "Record a meaningful reason or evidence cross-check note.");
  const doc = (claim.documents || []).find((d) => d.id === record.source_document_id &&
    d.kind === record.source_kind && d.sha256 === record.source_sha256);
  const currentText = documentText(doc);
  if (!currentText ||
      currentText.origin !== record.source_text_origin ||
      !canonical(currentText.text).includes(canonical(record.source_quote)) ||
      !containsLiteralValue(record.source_quote, record.value))
    return hold("EVIDENCE_CHANGED", "Original saved document, text origin, excerpt and value must still match.");
  record.reviewer = {
    claimed_role: input.reviewer_role, decision,
    note: input.reviewer_note.trim(), reviewed_at: at,
    review_event_id: eventId,
    credential_verified: false,
  };
  record.status = decision === "disputed" ? "HELD_DISPUTED" :
    "HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED";
  return { status: record.status, fact_key: factKey, record,
    submitted: true, insurer_decision: null, estimated_payable_paise: null };
}
function summarizeEvidence(claim) {
  const ready = assessFinancialRuleReadiness(claim);
  if (ready.status === "POLICY_IDENTITY_HOLD") return {
    status: "POLICY_IDENTITY_HOLD", items: [],
    qualified_insurance_signoff: false, policy_adjudication_allowed: false,
    estimated_payable_paise: null,
  };
  const facts = claim.financial_context?.facts || {};
  const items = Object.entries(facts).filter(([key]) => contracts.has(key))
    .map(([key, fact]) => {
      const doc = (claim.documents || []).find((d) =>
        d.id === fact.source_document_id &&
        d.kind === fact.source_kind &&
        d.sha256 === fact.source_sha256);
      const text = documentText(doc);
      const sourceCurrent = Boolean(text &&
        text.origin === fact.source_text_origin &&
        canonical(text.text).includes(canonical(fact.source_quote)) &&
        containsLiteralValue(fact.source_quote,fact.value));
      return {
      fact_key: key, value: fact.value, source_document_id: fact.source_document_id,
      source_kind: fact.source_kind, source_sha256: fact.source_sha256,
      source_quote: fact.source_quote, source_text_origin: fact.source_text_origin,
      source_text_anchor: fact.source_text_anchor, status: fact.status,
      record_id: fact.record_id, reviewer: fact.reviewer || null,
      source_anchor_state: sourceCurrent ?
        "LITERAL_SOURCE_TEXT_STILL_PRESENT_NOT_AUTHENTICATED" :
        "SOURCE_RECORD_STALE_REVIEW_REQUIRED",
    };
    });
  const stale = items.filter((item) =>
    item.source_anchor_state === "SOURCE_RECORD_STALE_REVIEW_REQUIRED").length;
  return {
    status: stale ? "INPUTS_SOURCE_STALE_REVIEW_REQUIRED" :
      items.length ? "INPUTS_IN_HUMAN_REVIEW" : "AWAITING_SOURCE_INPUTS",
    stale_source_record_count: stale,
    policy_uin: ready.policy_uin, items,
    remaining_contract_count: ready.rules.flatMap((rule) => rule.missing_or_unverified_facts).length,
    qualified_insurance_signoff: false,
    policy_adjudication_allowed: false,
    verified_admissible_paise: null,
    estimated_payable_paise: null,
    insurer_approved_settlement_paise: null,
    explanation: "Exact text anchors and self-declared human crosschecks are not independent document authentication or qualified insurance-domain decisions.",
  };
}
module.exports = { recordFact, crosscheckFact, summarizeEvidence, containsLiteralValue };
