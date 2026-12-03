// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Pure, model-agnostic comparison of two OCR/extraction candidates for the
// same source document. This module never calls a provider, never mutates a
// candidate and never selects a financial value. Agreement between two models
// is evidence, not proof, and a disagreement is never resolved automatically.

const CANDIDATE_STATUS = Object.freeze({
  CANDIDATES_AGREE: "CANDIDATES_AGREE",
  CANDIDATES_CONFLICT: "CANDIDATES_CONFLICT",
  PRIMARY_INCOMPLETE: "PRIMARY_INCOMPLETE",
  SECONDARY_INCOMPLETE: "SECONDARY_INCOMPLETE",
  ARITHMETIC_CONSISTENT: "ARITHMETIC_CONSISTENT",
  ARITHMETIC_DISCREPANCY: "ARITHMETIC_DISCREPANCY",
  SOURCE_EVIDENCE_MISSING: "SOURCE_EVIDENCE_MISSING",
  HUMAN_VERIFICATION_REQUIRED: "HUMAN_VERIFICATION_REQUIRED",
});

const TOTAL_LABELS = Object.freeze([
  "GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL", "NET AMOUNT", "AMOUNT PAYABLE",
]);

function totalOf(candidate) {
  if (!candidate || !Array.isArray(candidate.totals)) return null;
  for (const label of TOTAL_LABELS) {
    const hit = candidate.totals.find((t) => t && t.normalized_label === label &&
      t.amount_paise != null);
    if (hit) return hit;
  }
  return null;
}

function itemsOf(candidate) {
  return candidate && Array.isArray(candidate.items) ? candidate.items : [];
}

function amountOf(item) {
  const value = item?.reported_total_paise;
  return value == null ? null : String(value);
}

function normaliseDescription(value) {
  return String(value == null ? "" : value)
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/gu, " ")
    .trim();
}

function describeTotal(candidate) {
  const total = totalOf(candidate);
  if (!total) return { present: false, amount_paise: null, raw_amount: null,
    raw_label: null, page: null, source_quote: null };
  return { present: true, amount_paise: total.amount_paise == null ? null : String(total.amount_paise),
    raw_amount: total.raw_amount ?? null, raw_label: total.raw_label ?? null,
    page: total.source?.page ?? null, source_quote: total.source?.quote ?? null,
    label_normalisation: total.normalization_method ?? null,
    label_review_required: total.normalization_method !== "EXACT" ||
      Boolean(total.source_digit_normalization) };
}

// Line items are aligned only on an exact, stable anchor: identical normalised
// description AND identical exact-paise amount. Similar wording or a close
// amount is NOT sufficient, because duplicate legitimate rows and near-equal
// charges are common on real bills.
function alignRows(primary, secondary) {
  const used = new Set();
  const rows = [];
  const primaryItems = itemsOf(primary);
  const secondaryItems = itemsOf(secondary);
  primaryItems.forEach((item, index) => {
    const key = normaliseDescription(item.description) + "|" + amountOf(item);
    let matchIndex = -1;
    for (let j = 0; j < secondaryItems.length; j += 1) {
      if (used.has(j)) continue;
      const other = secondaryItems[j];
      if (normaliseDescription(other.description) + "|" + amountOf(other) === key) {
        matchIndex = j;
        break;
      }
    }
    if (matchIndex >= 0) used.add(matchIndex);
    rows.push({
      primary_index: index,
      secondary_index: matchIndex >= 0 ? matchIndex : null,
      description: item.description ?? null,
      amount_paise: amountOf(item),
      status: matchIndex >= 0 ? CANDIDATE_STATUS.CANDIDATES_AGREE
        : CANDIDATE_STATUS.CANDIDATES_CONFLICT,
    });
  });
  const unmatchedSecondary = secondaryItems
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => !used.has(index))
    .map(({ item, index }) => ({
      secondary_index: index,
      description: item.description ?? null,
      amount_paise: amountOf(item),
      status: CANDIDATE_STATUS.CANDIDATES_CONFLICT,
    }));
  return { rows, unmatched_secondary: unmatchedSecondary };
}

function compareCandidates({ primary, secondary, primary_ref = null, secondary_ref = null } = {}) {
  if (!primary || !secondary)
    // The contract must stay the same shape as a real comparison so no caller
    // can read a missing field as "verified" absence of a problem.
    return { comparable: false, status: CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED,
      reason: "A second OCR candidate is required before comparison.",
      primary_ref, secondary_ref, fields: {}, rows: [], unmatched_secondary: [],
      row_conflict_count: 0, arithmetic_consistent: false,
      human_verification_required: true, source_verified: false,
      statuses: [CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED] };

  const primaryTotal = describeTotal(primary);
  const secondaryTotal = describeTotal(secondary);
  const statuses = [];
  let totalStatus;
  let explanation;
  if (!primaryTotal.present) {
    statuses.push(CANDIDATE_STATUS.PRIMARY_INCOMPLETE);
    totalStatus = CANDIDATE_STATUS.PRIMARY_INCOMPLETE;
    explanation = "The primary OCR pass did not yield a stated grand total; the second candidate is not adopted automatically.";
  } else if (!secondaryTotal.present) {
    statuses.push(CANDIDATE_STATUS.SECONDARY_INCOMPLETE);
    totalStatus = CANDIDATE_STATUS.SECONDARY_INCOMPLETE;
    explanation = "The second OCR pass did not yield a stated grand total; the primary value remains an unverified proposal.";
  } else if (primaryTotal.amount_paise === secondaryTotal.amount_paise) {
    statuses.push(CANDIDATE_STATUS.CANDIDATES_AGREE);
    totalStatus = CANDIDATE_STATUS.CANDIDATES_AGREE;
    explanation = "Both OCR candidates read the same exact stated total. This is corroboration only, not source proof.";
  } else {
    statuses.push(CANDIDATE_STATUS.CANDIDATES_CONFLICT);
    totalStatus = CANDIDATE_STATUS.CANDIDATES_CONFLICT;
    explanation = "The OCR candidates disagree on the stated total. Neither value is selected; a human must compare the original document.";
  }
  if (!primaryTotal.present || !primaryTotal.source_quote) statuses.push(CANDIDATE_STATUS.SOURCE_EVIDENCE_MISSING);

  const alignment = alignRows(primary, secondary);
  const conflictingRows = alignment.rows.filter((r) => r.status === CANDIDATE_STATUS.CANDIDATES_CONFLICT).length +
    alignment.unmatched_secondary.length;
  if (conflictingRows > 0) statuses.push(CANDIDATE_STATUS.CANDIDATES_CONFLICT);

  const arithmetic = [primary, secondary]
    .map((c) => c && c.arithmetic_status)
    .filter((s) => s === CANDIDATE_STATUS.ARITHMETIC_CONSISTENT || s === CANDIDATE_STATUS.ARITHMETIC_DISCREPANCY);
  if (arithmetic.includes(CANDIDATE_STATUS.ARITHMETIC_DISCREPANCY))
    statuses.push(CANDIDATE_STATUS.ARITHMETIC_DISCREPANCY);
  else if (arithmetic.length && arithmetic.every((s) => s === CANDIDATE_STATUS.ARITHMETIC_CONSISTENT))
    statuses.push(CANDIDATE_STATUS.ARITHMETIC_CONSISTENT);

  const humanRequired = totalStatus !== CANDIDATE_STATUS.CANDIDATES_AGREE || conflictingRows > 0;
  if (humanRequired) statuses.push(CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED);

  return {
    comparable: true,
    primary_ref,
    secondary_ref,
    fields: {
      grand_total: {
        primary: primaryTotal,
        secondary: secondaryTotal,
        status: totalStatus,
        // A human must confirm; no model value is ever adopted here.
        selected_proposal: null,
        confirmed_amount_paise: null,
        human_confirmation_required: true,
        explanation,
      },
    },
    rows: alignment.rows,
    unmatched_secondary: alignment.unmatched_secondary,
    row_conflict_count: conflictingRows,
    statuses: [...new Set(statuses)],
    human_verification_required: humanRequired,
    arithmetic_consistent: statuses.includes(CANDIDATE_STATUS.ARITHMETIC_CONSISTENT) &&
      !statuses.includes(CANDIDATE_STATUS.ARITHMETIC_DISCREPANCY),
    source_verified: false,
  };
}

module.exports = { CANDIDATE_STATUS, TOTAL_LABELS, compareCandidates, alignRows, describeTotal };
