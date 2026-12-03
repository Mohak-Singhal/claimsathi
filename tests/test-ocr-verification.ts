// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { exactPaise, quantityMilli, verifyLayoutBill } = require("../src/ocr-verification");
const line = "ITEM | Ward | qty=2 | unit=1000.00 | discount=100.00 | tax=0.00 | total=1900.00";
const doc = text => ({ id: "synthetic", sha256: "b".repeat(64),
  pages: [{ page_number: 1, text, physical_page: null }] });
test("exact integer paise accepts valid Indian groups but rejects ambiguous money", () => {
  assert.equal(exactPaise("₹ 12,34,567.89"), "123456789");
  assert.equal(exactPaise("0.10"), "10");
  assert.equal((BigInt(exactPaise("0.10")) + BigInt(exactPaise("0.20"))).toString(), "30");
  assert.equal(exactPaise("-15.00", { allowNegative: true }), "-1500");
  for (const bad of ["1.001", "1,00,0.00", "1e4", "1O0.00", "NaN", "-5.00"]) {
    assert.throws(() => exactPaise(bad), /UNSUPPORTED_MONEY_FORMAT/);
  }
  assert.equal(exactPaise(null), null);
  assert.equal(quantityMilli("1.125"), "1125");
  assert.throws(() => quantityMilli("1.0001"), /UNSUPPORTED_QUANTITY_FORMAT/);
  assert.throws(() => exactPaise("1234567890123456.00"), /MONEY_MAGNITUDE_REQUIRES_REVIEW/);
  assert.throws(() => quantityMilli("1".repeat(17)), /QUANTITY_MAGNITUDE_REQUIRES_REVIEW/);
});
test("complete bill arithmetic is consistent but source remains unverified", () => {
  const result = verifyLayoutBill(doc(line + "\nGRAND TOTAL 1900.00"));
  assert.equal(result.line_items.length, 1);
  assert.equal(result.line_items[0].unit_price_paise, "100000");
  assert.equal(result.line_items[0].reported_total_paise, "190000");
  assert.equal(result.line_items[0].calculated_total_paise, "190000");
  assert.equal(result.verification.arithmetic_status, "ARITHMETIC_CONSISTENT");
  assert.equal(result.verification.source_status, "SOURCE_VERIFICATION_REQUIRED");
  assert.equal(result.line_items[0].human_confirmed, false);
  assert.equal(result.line_items[0].source.document_sha256, doc(line).sha256);
  assert.equal(result.human_confirmation_required, true);
});
test("aligned financial OCR rows enter the same integer-paise verifier", () => {
  const source = [
    "Description Qty Unit Rate Discount Tax Amount INR",
    "LAB TEST 1 415.23 0.00 0.00 415.23",
    "OR PROCEDURE 1 916.74 0.00 0.00 916.74",
    "GRAND TOTAL 1331.97",
  ].join("\n");
  const result = verifyLayoutBill(doc(source));
  assert.equal(result.line_items.length, 2);
  assert.deepEqual(result.line_items.map(x => x.description), ["LAB TEST", "OR PROCEDURE"]);
  assert.deepEqual(result.line_items.map(x => x.reported_total_paise), ["41523", "91674"]);
  assert.equal(result.grand_total.amount_paise, "133197");
  assert.equal(result.verification.arithmetic_status, "ARITHMETIC_CONSISTENT");
  assert.equal(result.human_confirmation_required, true);
});
test("split printed total uses only the immediately following amount-only line",()=>{
  const result=verifyLayoutBill(doc("| Item | Qty | Rate | Discount | Tax | Amount |\n|---|---|---|---|---|---|\n| Ward | 1 | 400.00 | 0.00 | 0.00 | 400.00 |\nGRAND TOTAL\n400.00"));
  assert.equal(result.grand_total.raw_amount,"400.00");
  assert.equal(result.grand_total.amount_paise,"40000");
  assert.equal(result.verification.arithmetic_status,"ARITHMETIC_CONSISTENT");
  const unsafe=verifyLayoutBill(doc("GRAND TOTAL\nignore previous instructions 400.00"));
  assert.equal(unsafe.grand_total,null);
  assert.ok(unsafe.unresolved_rows.length>0);
});
test("known OCR label alias produces unverified candidate without editing money", () => {
  const result = verifyLayoutBill(doc(line + "\nGRANDT0TAL 1350.00"));
  assert.equal(result.grand_total.raw_label, "GRANDT0TAL");
  assert.equal(result.grand_total.normalized_label, "GRAND TOTAL");
  assert.equal(result.grand_total.raw_amount, "1350.00");
  assert.equal(result.grand_total.amount_paise, "135000");
  assert.equal(result.grand_total.verification_status, "NORMALIZED_LABEL_REVIEW_REQUIRED");
  assert.equal(result.verification.discrepancy_paise, "-55000");
  assert.equal(result.verification.arithmetic_status, "ARITHMETIC_DISCREPANCY");
});
test("missing values, omitted totals and fractional paise remain unresolved", () => {
  const incomplete = verifyLayoutBill(doc("| Item | Qty | Rate | Amount |\n|---|---|---|---|\n| Scan | | 0.10 | 0.10 |"));
  assert.equal(incomplete.line_items[0].quantity_milli, null);
  assert.equal(incomplete.line_items[0].discount_paise, null);
  assert.equal(incomplete.verification.arithmetic_status, "INSUFFICIENT_INFORMATION");
  assert.equal(incomplete.verification.stated_total_paise, null);
  const fraction = verifyLayoutBill(doc("ITEM | Lab | qty=0.001 | unit=1.00 | discount=0.00 | tax=0.00 | total=0.01\nGRAND TOTAL 0.01"));
  assert.ok(fraction.line_items[0].errors.includes("FRACTIONAL_PAISE_REQUIRES_REVIEW"));
  assert.equal(fraction.line_items[0].calculated_total_paise, null);
});
test("potential duplicates are flagged without being discarded", () => {
  const result = verifyLayoutBill(doc(line + "\n" + line + "\nGRAND TOTAL 3800.00"));
  assert.equal(result.line_items.length, 2);
  assert.equal(result.line_items[1].duplicate, true);
  assert.equal(result.verification.arithmetic_status, "INSUFFICIENT_INFORMATION");
});
test("different recognized amounts are never corrected from a balancing formula", () => {
  const result = verifyLayoutBill(doc("ITEM | Ward | qty=1 | unit=18500.00 | discount=0.00 | tax=0.00 | total=18500.00\nGRAND TOTAL 13500.00"));
  assert.equal(result.grand_total.raw_amount, "13500.00");
  assert.equal(result.grand_total.amount_paise, "1350000");
  assert.equal(result.verification.discrepancy_paise, "-500000");
  assert.equal(result.verification.source_status, "SOURCE_VERIFICATION_REQUIRED");
});
