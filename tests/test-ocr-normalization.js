"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeInvoiceLabel, parseInvoiceTotalLine } = require("../src/ocr-normalization");
test("label variants normalize narrowly with evidence and method", () => {
  const examples = [
    ["GRAND TOTAL", "GRAND TOTAL", "EXACT"],
    ["GRANDT0TAL", "GRAND TOTAL", "KNOWN_LABEL_ALIAS"],
    ["GRAND T0TAL", "GRAND TOTAL", "KNOWN_LABEL_ALIAS"],
    ["T0TAL AMOUNT", "TOTAL AMOUNT", "KNOWN_LABEL_ALIAS"],
    ["SUBT0TAL", "SUBTOTAL", "KNOWN_LABEL_ALIAS"],
    ["NET AMOUNT", "NET AMOUNT", "EXACT"],
    ["AMOUNT PAYABLE", "AMOUNT PAYABLE", "EXACT"]
  ];
  for (const [raw, expected, method] of examples) {
    const result = normalizeInvoiceLabel(raw);
    assert.equal(result.raw_label, raw);
    assert.equal(result.normalized_label, expected);
    assert.equal(result.normalization_method, method);
  }
});
test("unrelated text and all identifiers remain untouched", () => {
  for (const raw of ["GRAND TOUR", "SUBTOTALITY", "POLICY N0 442", "INVOICE 0X02",
    "UIN 0N123", "DATE 01/02/2026", "AM0UNT CONFIRMED", "ACCOUNT T0TALITY"]) {
    const result = normalizeInvoiceLabel(raw);
    assert.equal(result.raw_label, raw);
    assert.equal(result.normalized_label, null);
    assert.equal(result.normalization_method, "UNRESOLVED");
  }
});
test("recognition normalizes the label, never the amount or OCR quote", () => {
  const raw = "GRANDT0TAL ₹ 18,500.00";
  const match = parseInvoiceTotalLine(raw);
  assert.equal(match.source_quote, raw);
  assert.equal(match.raw_label, "GRANDT0TAL");
  assert.equal(match.raw_amount, "₹ 18,500.00");
  assert.equal(match.normalized_label, "GRAND TOTAL");
  assert.equal(match.suggested_only, true);
  assert.equal(parseInvoiceTotalLine("Grand Tour 18000.00"), null);
});
test("composite bilingual total labels require review and preserve their exact source",()=>{
  const raw="सूचना योग / TOTAL 6291.74";
  const match=parseInvoiceTotalLine(raw);
  assert.equal(match.raw_label,"सूचना योग / TOTAL");
  assert.equal(match.normalized_label,"GRAND TOTAL");
  assert.equal(match.raw_amount,"6291.74");
  assert.equal(match.normalization_method,"COMPOSITE_LABEL_REVIEW_REQUIRED");
  assert.equal(match.suggested_only,true);
});
