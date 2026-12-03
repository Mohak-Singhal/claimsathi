// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Constrained interpretation of invoice LABELS only. Never normalize values.
const ALIASES = new Map([
  ["GRAND TOTAL", "GRAND TOTAL"], ["GRANDTOTAL", "GRAND TOTAL"],
  ["GRANDT0TAL", "GRAND TOTAL"], ["GRAND T0TAL", "GRAND TOTAL"],
  ["TOTAL AMOUNT", "TOTAL AMOUNT"], ["T0TAL AMOUNT", "TOTAL AMOUNT"],
  ["SUBTOTAL", "SUBTOTAL"], ["SUB TOTAL", "SUBTOTAL"],
  ["SUBT0TAL", "SUBTOTAL"], ["SUB T0TAL", "SUBTOTAL"],
  ["NET AMOUNT", "NET AMOUNT"], ["AMOUNT PAYABLE", "AMOUNT PAYABLE"],
  ["BILL TOTAL", "BILL TOTAL"], ["BILL T0TAL", "BILL TOTAL"],
  ["DISCOUNT", "DISCOUNT"], ["TAX", "TAX"], ["GST", "GST"],
  // A deliberately small Hindi bill-label dictionary, never a general
  // translator. Hindi aliases are ALWAYS suggestions requiring source review.
  ["कुल योग", "GRAND TOTAL"], ["सूचना योग", "GRAND TOTAL"], ["कुल राशि", "TOTAL AMOUNT"],
  ["कुल बिल", "BILL TOTAL"], ["शुद्ध राशि", "NET AMOUNT"],
  ["देय राशि", "AMOUNT PAYABLE"], ["भुगतान योग्य राशि", "AMOUNT PAYABLE"],
  ["उप-योग", "SUBTOTAL"]
]);
const CANONICAL = new Set(["GRAND TOTAL", "TOTAL AMOUNT", "SUBTOTAL", "NET AMOUNT",
  "AMOUNT PAYABLE", "BILL TOTAL", "DISCOUNT", "TAX", "GST"]);
const MONEY_TEXT = "[-+]?(?:₹\\s*)?(?:[\\p{Nd}]{1,3}(?:,[\\p{Nd}]{2})*,[\\p{Nd}]{3}|[\\p{Nd}]+)(?:\\.[\\p{Nd}]{1,2})?";
const TOTAL_LINE = new RegExp("^[\\s*•-]*([\\p{L}\\p{M}0-9 /|&-]{3,80}?)\\s*(?:[:=]|\\s)\\s*(" + MONEY_TEXT + ")\\s*$", "iu");

function normalizeInvoiceLabel(label) {
  const raw = String(label == null ? "" : label);
  const key = raw.trim().toUpperCase().replace(/\s+/g, " ");
  let normalized = ALIASES.get(key) || null;
  let composite = false;
  if (!normalized && !/\p{Nd}/u.test(key) && /[\\/|]/u.test(key)) {
    const parts = key.split(/[\\/|]/u).map(x=>x.trim()).filter(Boolean);
    const meanings = [...new Set(parts.map(x=>ALIASES.get(x)).filter(Boolean))];
    if (meanings.length === 1) { normalized=meanings[0]; composite=true; }
  }
  return { raw_label: raw, normalized_label: normalized,
    normalization_method: normalized ? (composite ? "COMPOSITE_LABEL_REVIEW_REQUIRED" :
      (CANONICAL.has(key) ? "EXACT" : "KNOWN_LABEL_ALIAS")) : "UNRESOLVED",
    normalization_rule: composite ? "INVOICE_TOTAL_COMPOSITE_LABEL_V1" :
      normalized && normalized !== key ? "INVOICE_LABEL_ALIASES_V1" : null,
    ambiguity: normalized ? null : "UNRECOGNIZED_INVOICE_LABEL" };
}
function parseInvoiceTotalLine(text) {
  const raw = String(text == null ? "" : text);
  const match = TOTAL_LINE.exec(raw);
  if (!match) return null;
  // An implausibly long OCR "amount" is not a recoverable invoice total.
  // This mirrors exactPaise's magnitude bound without changing its digits.
  if ((match[2].match(/\p{Nd}/gu) || []).length > 15) return null;
  const label = normalizeInvoiceLabel(match[1]);
  if (!label.normalized_label) return null;
  return { ...label, raw_amount: match[2], source_quote: raw,
    suggested_only: label.normalization_method !== "EXACT" };
}
module.exports = { normalizeInvoiceLabel, parseInvoiceTotalLine, ALIASES };
