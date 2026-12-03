// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Conservative, source-preserving terminology advice. These are NOT coverage
// decisions, and embedding/reranker scores are NOT calibrated probabilities.
const catalog = require("../data/expense-catalog/catalog.json");
const { normalizeExpensePhrase, getExpenseCandidates, stripInvoiceFraming } = require("./workflow-evaluator");
const ids = new Set(catalog.categories.map((category) => category.id));
const labelById = new Map(catalog.categories.map((category) => [category.id, category.label]));
const sourceById = new Map(catalog.categories.map((category) => [category.id, category.source_ids || []]));
const removeInvoiceFraming = stripInvoiceFraming;

function readTop(items) {
  if (!Array.isArray(items) || !items.length) return null;
  const category = items[0]?.category;
  return ids.has(category) ? category : null;
}
function modelScore(items) {
  const value = Array.isArray(items) ? items[0]?.score : null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function suggestion(id, reason, metadata = {}) {
  return {
    status: "SUGGESTED_FOR_HUMAN_CONFIRMATION",
    suggested_category: id, category_label: labelById.get(id) || null,
    evidence_kind: reason, evidence_source_ids: sourceById.get(id) || [],
    ...metadata,
    human_confirmation_required: true,
    insurance_coverage_decision: null, estimated_payable_paise: null,
  };
}
function hold(reason, metadata = {}) {
  return {
    status: "NEEDS_HUMAN_TERMINOLOGY_REVIEW",
    suggested_category: null, category_label: null,
    evidence_kind: reason, evidence_source_ids: [],
    ...metadata,
    human_confirmation_required: true,
    insurance_coverage_decision: null, estimated_payable_paise: null,
  };
}
function details(result, original, first, rankedDense, rankedRerank, sourceRef) {
  const dense = readTop(rankedDense), rerank = readTop(rankedRerank);
  const dScore = modelScore(rankedDense), rScore = modelScore(rankedRerank);
  const exact = Boolean(first?.normalized_category);
  const disagree = dense && rerank && (dense !== rerank ||
    (exact && (dense !== first.normalized_category || rerank !== first.normalized_category)));
  const abstained = result.status === "NEEDS_HUMAN_TERMINOLOGY_REVIEW";
  const status = disagree ? "MODEL_DISAGREEMENT"
    : abstained ? (result.evidence_kind === "empty_or_oversized_invoice_line" ||
      !getExpenseCandidates(original).length ? "NO_MATCH" : "AMBIGUOUS_MATCH")
    : exact ? "EXACT_ALIAS_MATCH" : "STRONG_CANDIDATE_REQUIRES_CONFIRMATION";
  const candidates = getExpenseCandidates(original, 5);
  for (const item of [dense, rerank]) {
    if (item && !candidates.some((c) => c.category === item))
      candidates.push({ category: item, label: labelById.get(item),
        score: null, score_kind: "model_rank_without_calibrated_confidence",
        source_ids: sourceById.get(item) || [] });
  }
  return {
    ...result, original_reference: original, original_text: original,
    normalized_query: first?.normalized_text || null,
    selected_catalogue_id: abstained ? null : result.suggested_category,
    candidate_list: candidates,
    matching_method: result.evidence_kind,
    raw_score: rScore, dense_raw_score: dScore,
    score_type: rScore != null ? "raw_reranker_score_not_probability" : "no_calibrated_probability_available",
    confidence_interpretation: exact && !disagree ? "verified_catalogue_alias_terminology_only" :
      abstained ? "insufficient_evidence_abstained" : "uncalibrated_model_candidate_requires_confirmation",
    match_status: status,
    source_reference: sourceRef || null,
    source_missing: !sourceRef,
    deterministic_semantic_agreement: exact && dense && rerank ?
      (dense === first.normalized_category && rerank === dense) : null,
    explanation: status === "MODEL_DISAGREEMENT"
      ? "Deterministic and/or semantic methods disagree; no category is selected until a person confirms the source."
      : status === "EXACT_ALIAS_MATCH"
        ? "A normalized catalogue alias matches the source phrase exactly; the proposed category remains terminology only."
        : abstained
          ? "No defensible category was selected. Preserve the original phrase and request clarification."
          : "Independent rankers agree on a candidate, but their scores are not calibrated probabilities.",
    human_confirmation_required: true,
  };
}
function selectExpenseTerm(raw, { rankedDense = null, rankedRerank = null, sourceRef = null } = {}) {
  const original = String(raw ?? "");
  if (!original.trim() || original.length > 400) {
    return details(hold("empty_or_oversized_invoice_line"), original, null,
      rankedDense, rankedRerank, sourceRef);
  }
  // Hosted OCR can provide a literal table-cell wrapper. Preserve the
  // original source while normalizing only a single safe <td> wrapper.
  const visible = original.trim().replace(/^<td(?:\s+[^>]*)?>([^<>]+)<\/td>$/i, "$1").trim();
  const first = normalizeExpensePhrase(visible);
  const dense = readTop(rankedDense), rerank = readTop(rankedRerank);
  const conflict = first.normalized_category && dense && rerank &&
    (dense !== first.normalized_category || rerank !== first.normalized_category);
  if (conflict) return details(hold("deterministic_semantic_model_disagreement", {
    deterministic_alias_candidate: first.normalized_category,
    dense_top1: dense, rerank_top1: rerank,
  }), original, first, rankedDense, rankedRerank, sourceRef);
  if (first.normalized_category) {
    const found = suggestion(first.normalized_category,
      first.match_method === "invoice_framed_catalog_alias"
        ? "exact_alias_after_invoice_amount_or_row_prefix_removal"
        : "exact_catalog_alias",
      { normalized_text: first.normalized_text,
        extracted_text: visible !== original ? visible :
          first.match_method === "invoice_framed_catalog_alias" ? removeInvoiceFraming(original) : null,
        ocr_table_cell_wrapper_removed: visible !== original,
      });
    return details(found, original, first, rankedDense, rankedRerank, sourceRef);
  }
  const low = (modelScore(rankedDense) != null && modelScore(rankedDense) <= 0) ||
    (modelScore(rankedRerank) != null && modelScore(rankedRerank) <= 0);
  if (dense && rerank && dense === rerank && !low) {
    return details(suggestion(rerank, "independent_model_rankers_agree_not_probability", {
      dense_top1: dense, rerank_top1: rerank,
      lexical_top5: getExpenseCandidates(original, 5).map((c) => c.category),
    }), original, first, rankedDense, rankedRerank, sourceRef);
  }
  return details(hold(low ? "low_or_nonpositive_raw_model_score" :
    dense && rerank ? "dense_reranker_disagree" :
      "no_source_exact_match_and_no_two_ranker_agreement", {
    dense_top1: dense, rerank_top1: rerank,
    lexical_top5: getExpenseCandidates(original, 5).map((c) => c.category),
  }), original, first, rankedDense, rankedRerank, sourceRef);
}
module.exports = { selectExpenseTerm, removeInvoiceFraming };
