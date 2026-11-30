"use strict";

// Conservative terminology selection; catalog-only for deterministic parsing,
// and SIE ranked proposals for optional *reviewable* agreement. Not an insurer
// coverage decision. No benchmark gold label is consumed or stored here.
const catalog = require("./data/expense-catalog/catalog.json");
const { normalizeExpensePhrase, getExpenseCandidates, stripInvoiceFraming } = require("./workflow-evaluator");
const ids = new Set(catalog.categories.map((category) => category.id));
const labelById = new Map(catalog.categories.map((category) => [category.id, category.label]));
const sourceById = new Map(catalog.categories.map((category) => [category.id, category.source_ids || []]));

// Shared source-preserving invoice framing comes from the production
// terminology normalizer. Never expand ambiguous medical shorthand here.
const removeInvoiceFraming = stripInvoiceFraming;

function readTop(items) {
  if (!Array.isArray(items) || !items.length) return null;
  const category = items[0]?.category;
  return ids.has(category) ? category : null;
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

// rankedDense/rankedRerank are arrays of {category}, with rank 1 at index 0.
// No score calibration is claimed (model scores are not probabilities).
function selectExpenseTerm(raw, { rankedDense = null, rankedRerank = null } = {}) {
  const original = String(raw ?? "");
  if (!original.trim() || original.length > 400)
    return hold("empty_or_oversized_invoice_line", { original_text: original.slice(0, 400) });
  const first = normalizeExpensePhrase(original);
  if (first.normalized_category) return suggestion(first.normalized_category,
    first.match_method === "invoice_framed_catalog_alias"
      ? "exact_alias_after_invoice_amount_or_row_prefix_removal"
      : "exact_catalog_alias",
    { original_text: original, normalized_text: first.normalized_text,
      extracted_text: first.match_method === "invoice_framed_catalog_alias"
        ? removeInvoiceFraming(original) : null });
  const dense = readTop(rankedDense);
  const rerank = readTop(rankedRerank);
  const lexical = getExpenseCandidates(original, 5).map((c) => c.category);
  if (dense && rerank && dense === rerank)
    return suggestion(rerank, "independent_model_rankers_agree_not_probability",
      { original_text: original, dense_top1: dense, rerank_top1: rerank,
        lexical_top5: lexical });
  return hold(dense && rerank ? "dense_reranker_disagree" :
    "no_source_exact_match_and_no_two_ranker_agreement",
    { original_text: original, dense_top1: dense, rerank_top1: rerank,
      lexical_top5: lexical });
}
module.exports = { selectExpenseTerm, removeInvoiceFraming };
