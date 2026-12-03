// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { tokenizeLayout } = require("./ocr-layout");
const { normalizeIndicDecimalDigits } = require("./ocr-indic-numerals");
const { reconcileSIEHospitalLayout } = require("./ocr-sie-reconciliation");

function exactPaise(raw, { allowNegative = false } = {}) {
  if (raw == null || String(raw).trim() === "") return null;
  const text = normalizeIndicDecimalDigits(String(raw).trim()
    .replace(/^(?:₹|Rs\.?|INR)\s*/i, "").trim()).value;
  if (text.replace(/\D/g, "").length > 15) throw Error("MONEY_MAGNITUDE_REQUIRES_REVIEW");
  const pattern = allowNegative
    ? /^-?(?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?$/
    : /^(?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?$/;
  if (!pattern.test(text)) throw Error("UNSUPPORTED_MONEY_FORMAT");
  const sign = text.startsWith("-") ? -1n : 1n;
  const [whole, cents = ""] = text.replace(/[-,]/g, "").split(".");
  return (sign * (BigInt(whole) * 100n + BigInt((cents + "00").slice(0, 2)))).toString();
}
function quantityMilli(raw) {
  if (raw == null || String(raw).trim() === "") return null;
  const text = normalizeIndicDecimalDigits(String(raw).trim()).value;
  if (text.length > 16) throw Error("QUANTITY_MAGNITUDE_REQUIRES_REVIEW");
  if (!/^\d+(?:\.\d{1,3})?$/.test(text)) throw Error("UNSUPPORTED_QUANTITY_FORMAT");
  const [whole, milli = ""] = text.split(".");
  return (BigInt(whole) * 1000n + BigInt((milli + "000").slice(0, 3))).toString();
}
const STRUCTURED_ROW = /^ITEM\s*\|\s*(.+?)\s*(?:\|\s*|\s+)qty\s*=\s*([\p{Nd}]+(?:\.[\p{Nd}]{1,3})?)\s*(?:\|\s*|\s+)unit\s*=\s*([₹\p{Nd},.]+)\s*(?:\|\s*|\s+)discount\s*=\s*([₹\p{Nd},.]+)\s*(?:\|\s*|\s+)tax\s*=\s*([₹\p{Nd},.]+)\s*(?:\|\s*|\s+)total\s*=\s*([₹\p{Nd},.]+)\s*$/iu;
function toItem(record, index) {
  let fields = record.values;
  if (!fields && record.kind === "candidate") {
    const match = record.raw_text.match(STRUCTURED_ROW);
    if (match) fields = {
      description: match[1], quantity: match[2], unit_price: match[3],
      discount: match[4], tax: match[5], total: match[6]
    };
    else {
      const loose = record.raw_text.match(/^(.+?)\s+(?:₹\s*|Rs\.?\s*|INR\s+)([\p{Nd},]+(?:\.[\p{Nd}]{1,2})?)$/iu) ||
        record.raw_text.match(/^(.+?)\s+([\p{Nd},]+\.[\p{Nd}]{2})$/u);
      if (loose) fields = { description: loose[1], total: loose[2] };
    }
  }
  if (!fields || !fields.description || !fields.total) return null;
  const errors = [], amounts = {};
  const source_digit_normalization = {};
  for (const field of ["quantity", "unit_price", "discount", "tax", "total"]) {
    const normalized = normalizeIndicDecimalDigits(fields[field]);
    if (normalized.changed) source_digit_normalization[field] = {
      raw: normalized.original, normalized: normalized.value,
      scripts: normalized.scripts, status: normalized.normalization_status
    };
  }
  if (Object.keys(source_digit_normalization).length)
    errors.push("INDIC_DIGIT_NORMALIZATION_REQUIRES_SOURCE_REVIEW");
  for (const [name, sourceField] of Object.entries({
    unit_price_paise: "unit_price", discount_paise: "discount", tax_paise: "tax",
    reported_total_paise: "total"
  })) {
    try { amounts[name] = exactPaise(fields[sourceField]); }
    catch { amounts[name] = null; errors.push("INVALID_" + name.toUpperCase()); }
  }
  let quantity_milli = null;
  try { quantity_milli = quantityMilli(fields.quantity); }
  catch { errors.push("INVALID_QUANTITY"); }
  let calculated_total_paise = null, discrepancy_paise = null;
  let observed_gross_check = { status:"INSUFFICIENT_INFORMATION",
    observed_gross_paise:null, difference_from_reported_paise:null,
    missing_discount_tax_assumed_zero:false };
  if (quantity_milli!=null && amounts.unit_price_paise!=null &&
      amounts.reported_total_paise!=null) {
    const product=BigInt(quantity_milli)*BigInt(amounts.unit_price_paise);
    if (product%1000n===0n) {
      const gross=product/1000n;
      const delta=BigInt(amounts.reported_total_paise)-gross;
      observed_gross_check={
        status:delta===0n?"GROSS_MATCH_NOT_PROOF_OF_NO_DISCOUNTS_OR_TAX":
          "GROSS_DIFFERS_FROM_REPORTED_REVIEW_DISCOUNTS_TAX",
        observed_gross_paise:gross.toString(),
        difference_from_reported_paise:delta.toString(),
        missing_discount_tax_assumed_zero:false
      };
    }
  }
  if (quantity_milli != null && amounts.unit_price_paise != null &&
      amounts.discount_paise != null && amounts.tax_paise != null &&
      amounts.reported_total_paise != null) {
    const product = BigInt(quantity_milli) * BigInt(amounts.unit_price_paise);
    if (product % 1000n === 0n) {
      calculated_total_paise = (product / 1000n -
        BigInt(amounts.discount_paise) + BigInt(amounts.tax_paise)).toString();
      discrepancy_paise = (BigInt(amounts.reported_total_paise) -
        BigInt(calculated_total_paise)).toString();
    } else errors.push("FRACTIONAL_PAISE_REQUIRES_REVIEW");
  }
  if (discrepancy_paise !== null && discrepancy_paise !== "0") errors.push("LINE_ARITHMETIC_DISCREPANCY");
  if (quantity_milli === null || Object.values(amounts).some(x => x == null))
    errors.push("INCOMPLETE_LINE_FIELDS");
  return {
    id: String(record.source.document_id || "doc") + "-ocr-" + index,
    description: String(fields.description).trim(),
    quantity: fields.quantity ?? null,
    quantity_milli, raw_values: {
      description: fields.description, quantity: fields.quantity ?? null,
      unit_price: fields.unit_price ?? null, discount: fields.discount ?? null,
      tax: fields.tax ?? null, total: fields.total
    },
    source_digit_normalization,
    ...amounts, calculated_total_paise, discrepancy_paise, observed_gross_check,
    arithmetic_assumption: calculated_total_paise == null ? null :
      "quantity_times_unit_minus_discount_plus_tax_no_fractional_paise",
    source: record.source, raw_source_text: record.source.quote,
    extraction_method: record.format, errors, duplicate: false,
    verification_status: errors.length ? "FIELD_REVIEW_REQUIRED" : "ARITHMETIC_CONSISTENT",
    human_confirmed: false, review_required: true
  };
}
function verifyLayoutBill(document) {
  const layout = tokenizeLayout(document);
  const sieFinancials = reconcileSIEHospitalLayout(layout.records,exactPaise);
  const items = [], totals = [], errors = [...layout.errors], unresolved = [];
  const seen = new Set();
  for (const record of layout.records) {
    if (record.kind === "total") {
      let amount = null, reason = null;
      try { amount = exactPaise(record.total.raw_amount, { allowNegative: true }); }
      catch { reason = "INVALID_TOTAL_AMOUNT"; errors.push(reason); }
      const digitNormalization = normalizeIndicDecimalDigits(record.total.raw_amount);
      totals.push({
        ...record.total, amount_paise: amount, source: record.source,
        source_digit_normalization: digitNormalization.changed ? {
          raw: digitNormalization.original, normalized: digitNormalization.value,
          scripts: digitNormalization.scripts
        } : null,
        source_verified: false, human_confirmed: false,
        verification_status: reason || (digitNormalization.changed ?
          "INDIC_DIGIT_NORMALIZATION_REQUIRES_SOURCE_REVIEW" :
          record.total.suggested_only ?
          "NORMALIZED_LABEL_REVIEW_REQUIRED" : "SOURCE_VERIFICATION_REQUIRED")
      });
    } else if (record.kind === "summary") {
      // An explicit section subtotal delimits the charge section. The same
      // genuine service/quantity/rate may appear again in another section.
      if (record.summary.role === "section") seen.clear();
      // Financial summaries and section totals are not medical charge lines.
      continue;
    } else if (record.kind === "unresolved") unresolved.push({ raw_text: record.raw_text, source: record.source });
    else {
      const item = toItem(record, items.length + 1);
      if (!item) { unresolved.push({ raw_text: record.raw_text, source: record.source }); continue; }
      const key = [item.description.toLowerCase(), item.raw_values.total,
        item.raw_values.quantity, item.raw_values.unit_price].join("|");
      item.duplicate = seen.has(key); seen.add(key);
      if (item.duplicate) { item.errors.push("POTENTIAL_DUPLICATE_ROW"); errors.push("POTENTIAL_DUPLICATE_ROW"); }
      items.push(item);
    }
  }
  const total = ["GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL", "NET AMOUNT", "AMOUNT PAYABLE"]
    .map(label => totals.find(t => t.normalized_label === label)).find(Boolean) || null;
  const possible = totals.filter(x => x.normalized_label === total?.normalized_label);
  if (possible.length > 1 && new Set(possible.map(x => x.amount_paise)).size > 1)
    errors.push("CONFLICTING_STATED_TOTALS");
  const allReported = items.length > 0 && items.every(x => x.reported_total_paise != null);
  const itemSum = allReported ? items.reduce((n, x) => n + BigInt(x.reported_total_paise), 0n).toString() : null;
  const delta = itemSum != null && total?.amount_paise != null ?
    (BigInt(total.amount_paise) - BigInt(itemSum)).toString() : null;
  const complete = items.length > 0 && !unresolved.length &&
    items.every(x => x.calculated_total_paise != null && !x.errors.length) &&
    !errors.length;
  const arithmetic_status = !complete || delta == null ? "INSUFFICIENT_INFORMATION" :
    delta === "0" ? "ARITHMETIC_CONSISTENT" : "ARITHMETIC_DISCREPANCY";
  return {
    line_items: items, totals, grand_total: total, unresolved_rows: unresolved,
    sie_financials: sieFinancials,
    verification: {
      arithmetic_status,
      source_status: "SOURCE_VERIFICATION_REQUIRED",
      sie_settlement_status: sieFinancials.settlement_reconciliation.status,
      sie_section_comparison_count: sieFinancials.section_subtotals.length,
      item_sum_paise: itemSum, stated_total_paise: total?.amount_paise ?? null,
      discrepancy_paise: delta, row_count: items.length, errors,
      missing_fields: [ ...(total ? [] : ["grand_total"]),
        ...(items.length ? [] : ["line_items"]) ],
      discrepancies: [
        ...(delta !== null && delta !== "0" ? [{ reason: "TOTAL_MISMATCH", difference_paise: delta }] : []),
        ...items.filter(x => x.errors.length).map(x => ({ item_id: x.id, reasons: x.errors }))
      ],
      source_verified: false, human_confirmed: false
    },
    review_status: "CLAIMANT_REVIEW_REQUIRED", human_confirmation_required: true
  };
}
module.exports = { exactPaise, quantityMilli, toItem, verifyLayoutBill };