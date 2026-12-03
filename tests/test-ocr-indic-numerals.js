"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {normalizeIndicDecimalDigits}=require("../src/ocr-indic-numerals");
const {exactPaise,quantityMilli,verifyLayoutBill}=require("../src/ocr-verification");
const {parseInvoiceTotalLine}=require("../src/ocr-normalization");
const {buildBillReview,applyBillReview}=require("../src/bill-review");
const {buildTypedBillProposal}=require("../src/ocr-pipeline");
const sourceHash="d".repeat(64);
const rawRow="ITEM | दवा | qty=२ | unit=₹२५०.०० | discount=५०.०० | tax=०.०० | total=४५०.००";
const rawTotal="GRAND TOTAL ₹४५०.००";
test("narrow decimal normalization supports Indian scripts without modifying source strings",()=>{
  for (const [raw,expected] of [
    ["१२३","123"],["১২৩","123"],["੧੨੩","123"],["૧૨૩","123"],
    ["୧୨୩","123"],["௧௨௩","123"],["౧౨౩","123"],
    ["೧೨೩","123"],["൧൨൩","123"],["١٢٣","123"],
    ["۱۲۳","123"]
  ]) {
    const result=normalizeIndicDecimalDigits(raw);
    assert.equal(result.value,expected,raw);
    assert.equal(result.original,raw);
    assert.equal(result.changed,true);
    assert.ok(result.scripts.length>0);
  }
  assert.equal(normalizeIndicDecimalDigits("1O0.0l").value,"1O0.0l");
  assert.equal(normalizeIndicDecimalDigits("1O0.0l").changed,false);
});
test("exact integer-paise mathematics understands Indian numerals and grouping",()=>{
  assert.equal(exactPaise("₹ १२,३४,५६७.८९"),"123456789");
  assert.equal(exactPaise("४५०.००"),"45000");
  assert.throws(()=>exactPaise("৳ ৫০০.০০"),/UNSUPPORTED_MONEY_FORMAT/);
});
test("native source labels and OCR numerals remain review-only without amount repair",()=>{
  const raw=rawRow+"\n"+rawTotal;
  const document={id:"hindi-bill",sha256:sourceHash,
    mime_type:"image/png",extraction:{engine:"unverified-indic-ocr"},
    page_count:1,pages:[{page_number:1,text:raw,markdown:raw,confidence:null}]};
  const typed=buildTypedBillProposal(document);
  assert.equal(typed.structured_proposal.line_items.length,1);
  const item=typed.structured_proposal.line_items[0];
  assert.equal(item.raw_values.total,"४५०.००");
  assert.equal(item.reported_total_paise,"45000");
  assert.equal(item.calculated_total_paise,"45000");
  assert.equal(item.source_digit_normalization.total.normalized,"450.00");
  assert.ok(item.errors.includes("INDIC_DIGIT_NORMALIZATION_REQUIRES_SOURCE_REVIEW"));
  assert.equal(typed.structured_proposal.grand_total.raw_amount,"₹४५०.००");
  assert.equal(typed.structured_proposal.grand_total.amount_paise,"45000");
  assert.ok(typed.structured_proposal.grand_total.source_digit_normalization);
  assert.equal(typed.validation.arithmetic_status,"INSUFFICIENT_INFORMATION");
  const review=buildBillReview({documentId:"hindi-bill",
    documentSha256:sourceHash,text:raw,model:"indic-stub",analysis:typed});
  assert.equal(review.items.length,1);
  assert.equal(review.totals_paise.grand_total,undefined);
  assert.equal(review.normalization_candidates.length,1);
  assert.equal(review.normalization_candidates[0].normalization_method,"EXACT");
  applyBillReview(review,[{item_id:review.items[0].id,action:"confirm"}]);
  assert.equal(review.status,"STATED_TOTAL_REVIEW_REQUIRED");
  applyBillReview(review,[],{totalDecision:{candidate_index:0,action:"confirm"}});
  assert.equal(review.review_required,true);
  assert.equal(review.status,"SOURCE_REVIEW_REQUIRED");
});
test("currency-marked integer Devanagari loose rows stay incomplete review candidates",()=>{
  const raw="परामर्श शुल्क ₹५००";
  const result=verifyLayoutBill({id:"hi",sha256:sourceHash,
    pages:[{page_number:1,text:raw,markdown:raw}]});
  assert.equal(result.line_items.length,1);
  assert.equal(result.line_items[0].reported_total_paise,"50000");
  assert.equal(result.line_items[0].raw_values.total,"५००");
  assert.ok(result.line_items[0].errors.includes("INCOMPLETE_LINE_FIELDS"));
});
