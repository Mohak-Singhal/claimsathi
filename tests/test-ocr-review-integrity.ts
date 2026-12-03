// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildBillReview, applyBillReview, refreshBillReview } = require("../src/bill-review");
const { buildTypedBillProposal } = require("../src/ocr-pipeline");
const doc = (text, id = "synthetic") => ({
  id, sha256: "a".repeat(64), mime_type: "application/pdf",
  extraction: { engine: "fixture-ocr" }, page_count: 1,
  pages: [{ text, markdown: text, page_number: 1, confidence: null }]
});
const make = text => {
  const document = doc(text);
  return buildBillReview({ documentId: document.id, documentSha256: document.sha256,
    text, model: "synthetic-fixture", analysis: buildTypedBillProposal(document) });
};
const line = "ITEM | X-ray | qty=2 | unit=500.00 | discount=0.00 | tax=0.00 | total=1000.00";
test("six-field correction preserves extraction and computes exact claimant-reviewed arithmetic", () => {
  const review = make(line + "\nGRAND TOTAL 900.00");
  assert.equal(review.items.length, 1);
  const id = review.items[0].id;
  applyBillReview(review, [{ item_id: id, action: "correct", description: "X-ray",
    quantity: "2", unit_price_rupees: "450.00", discount_rupees: "0.00",
    tax_rupees: "0.00", total_rupees: "900.00" }], { actorId: "test-claimant" });
  assert.equal(review.items[0].extracted.unit_price_paise, "50000");
  assert.equal(review.items[0].extracted.reported_total_paise, "100000");
  assert.equal(review.items[0].claimant_review.values.unit_price_paise, "45000");
  assert.equal(review.items[0].claimant_review.values.reported_total_paise, "90000");
  assert.equal(review.items[0].reviewed_line_verification.status, "ARITHMETIC_CONSISTENT");
  assert.equal(review.items[0].reviewed_line_verification.calculated_total_paise, "90000");
  assert.equal(review.items[0].field_verification.unit_price_paise, "CLAIMANT_CORRECTED");
  assert.equal(review.status, "RECONCILED_AFTER_CLAIMANT_REVIEW");
  assert.equal(review.review_required, false);
});
test("unreconciled claimant corrections remain held and never auto-adjust the source", () => {
  const review = make(line + "\nGRAND TOTAL 1050.00");
  applyBillReview(review, [{ item_id: review.items[0].id, action: "correct",
    description: "X-ray", total_rupees: "1050.00" }]);
  assert.equal(review.reviewed_reconciliation.discrepancy_paise, "0");
  assert.equal(review.status, "LINE_FIELDS_REVIEW_REQUIRED");
  assert.equal(review.items[0].reviewed_line_verification.difference_paise, "5000");
  assert.equal(review.items[0].extracted.reported_total_paise, "100000");
});
test("known OCR-damaged final-total label requires an explicit sourced claimant decision", () => {
  const text = line + "\nGRANDT0TAL 1000.00";
  const review = make(text);
  assert.equal(review.normalization_candidates.length, 1);
  assert.equal(review.normalization_candidates[0].raw_label, "GRANDT0TAL");
  const itemId = review.items[0].id;
  applyBillReview(review, [{ item_id: itemId, action: "confirm" }]);
  assert.equal(review.status, "STATED_TOTAL_REVIEW_REQUIRED");
  applyBillReview(review, [], { actorId: "claimant-1",
    totalDecision: { candidate_index: 0, action: "confirm" } });
  assert.equal(review.status, "RECONCILED_AFTER_CLAIMANT_REVIEW");
  assert.equal(review.total_claimant_review.amount_paise, "100000");
  assert.equal(review.total_claimant_review.original_raw_label, "GRANDT0TAL");
  assert.equal(review.normalization_candidates[0].raw_amount, "1000.00");
  assert.equal(review.total_claimant_review.actor_id, "claimant-1");
  applyBillReview(review, [], { actorId: "claimant-2",
    totalDecision: { candidate_index: 0, action: "correct", total_rupees: "1010.00" } });
  assert.equal(review.status, "DISCREPANCY_HOLD");
  assert.equal(review.total_claimant_review_history.length, 1);
  assert.equal(review.total_claimant_review.original_extracted_paise, "100000");
});
test("total-review and line correction validation is atomic", () => {
  const review = make(line + "\nGRANDT0TAL 1000.00");
  const before = structuredClone(review);
  assert.throws(() => applyBillReview(review, [{
    item_id: review.items[0].id, action: "correct",
    description: "X-ray", total_rupees: "1000.00", unit_price_rupees: "1.000"
  }], { totalDecision: { candidate_index: 0, action: "confirm" } }), /Invalid corrected/);
  assert.deepEqual(review, before);
  assert.throws(() => applyBillReview(review, [], {
    totalDecision: { candidate_index: 0, action: "correct", total_rupees: "abc" }
  }), /Corrected total amount invalid/);
  assert.equal(review.total_claimant_review, null);
});
test("unsupported subtotal alias cannot be substituted for a final bill total", () => {
  const review = make(line + "\nSUBT0TAL 1000.00");
  assert.throws(() => applyBillReview(review, [], {
    totalDecision: { candidate_index: 0, action: "confirm" }
  }), /Invalid source-linked total review/);
  assert.equal(review.review_required, true);
});
test("incomplete Markdown rows remain visible and block release even when totals balance", () => {
  const raw = "| Item | Qty | Rate | Discount | Tax | Amount |\n|---|---|---|---|---|---|\n| Scan | 1 | 100.00 | 0.00 | 0.00 | 100.00 |\n| An unreadable row | 1 | ?? | 0.00 | 0.00 | |\nGRAND TOTAL 100.00";
  const review = make(raw);
  assert.equal(review.items.length, 1);
  assert.equal(review.unresolved_rows.length, 1);
  applyBillReview(review, [{ item_id: review.items[0].id, action: "confirm" }]);
  assert.equal(review.status, "SOURCE_REVIEW_REQUIRED");
  assert.equal(review.reviewed_reconciliation.unresolved_row_count, 1);
  assert.equal(review.review_required, true);
});
test("exact source block bounding box is preserved only for an exact OCR row match", () => {
  const document = doc(line + "\nGRAND TOTAL 1000.00");
  document.pages[0].blocks = [{ text: line, bbox: [10, 20, 460, 75] },
    { text: "Grand Totall", bbox: [0, 0, 1, 1] }];
  const proposal = buildTypedBillProposal(document);
  assert.deepEqual(proposal.structured_proposal.line_items[0].source.bbox,
    [10, 20, 460, 75]);
  assert.equal(proposal.structured_proposal.grand_total.source.bbox, undefined);
});
test("changed OCR text invalidates prior claimant approvals without deleting review history", () => {
  const original = make(line + "\nGRAND TOTAL 1000.00");
  applyBillReview(original, [{ item_id: original.items[0].id,
    action: "confirm" }], { actorId: "reviewer-a" });
  assert.equal(original.status, "RECONCILED_AFTER_CLAIMANT_REVIEW");
  const same = refreshBillReview({ previousReview: original,
    documentId: "synthetic", documentSha256: "a".repeat(64),
    text: line + "\nGRAND TOTAL 1000.00" });
  assert.equal(same, original);
  const changed = refreshBillReview({ previousReview: original,
    documentId: "synthetic", documentSha256: "a".repeat(64),
    text: line.replace("total=1000.00", "total=1050.00") + "\nGRAND TOTAL 1050.00" });
  assert.notEqual(changed, original);
  assert.equal(changed.items[0].claimant_review, null);
  assert.equal(changed.reextraction.code, "OCR_TEXT_CHANGED_PREVIOUS_REVIEW_NOT_APPLIED");
  assert.equal(changed.reextraction.previous_human_review_present, true);
  assert.equal(changed.review_required, true);
  assert.equal(original.items[0].claimant_review.actor_id, "reviewer-a");
  assert.equal(original.items[0].extracted.reported_total_paise, "100000");
  assert.equal(changed.items[0].extracted.reported_total_paise, "105000");
});
test("a new source hash cannot re-use a claimant decision", () => {
  const original = make(line + "\nGRAND TOTAL 1000.00");
  applyBillReview(original, [{ item_id: original.items[0].id,
    action: "confirm" }], { actorId: "reviewer-b" });
  const result = refreshBillReview({ previousReview: original,
    documentId: "different-document", documentSha256: "b".repeat(64),
    text: line + "\nGRAND TOTAL 1000.00" });
  assert.equal(result.items[0].claimant_review, null);
  assert.equal(result.source_sha256, "b".repeat(64));
  assert.equal(result.review_required, true);
});

test("claimant can record a missed OCR row without inventing extracted evidence", () => {
  const review = make(line + "\nGRAND TOTAL 1300.00");
  const originalSource = structuredClone(review);
  applyBillReview(review, [{ item_id: review.items[0].id, action: "confirm" }]);
  assert.equal(review.status, "DISCREPANCY_HOLD");
  applyBillReview(review, [], {actorId:"claimant-image-check",newItems:[{
    source_page:1, source_image_checked:true,
    description:"Additional lab test",quantity:"1",unit_price_rupees:"300.00",
    discount_rupees:"0.00",tax_rupees:"0.00",total_rupees:"300.00"
  }]});
  assert.equal(review.items.length,2);
  const added=review.items[1];
  assert.equal(added.extracted.reported_total_paise,null);
  assert.equal(added.claimant_review.values.reported_total_paise,"30000");
  assert.equal(added.source.document_sha256,review.source_sha256);
  assert.equal(added.source.ocr_page,null);
  assert.equal(added.source.source_reference_mode,"CLAIMANT_ATTESTED_PAGE_NOT_INDEPENDENTLY_VERIFIED");
  assert.equal(added.claimant_review.actor_id,"claimant-image-check");
  assert.equal(review.reviewed_reconciliation.discrepancy_paise,"0");
  assert.equal(review.status,"SOURCE_REVIEW_REQUIRED");
  assert.equal(review.review_required,true);
  assert.equal(originalSource.items.length,1);
  assert.equal(review.items[0].extracted.reported_total_paise,"100000");
  applyBillReview(review,[{item_id:added.id,action:"correct",description:"Lab test corrected",
    total_rupees:"300.00"}]);
  assert.equal(review.status,"SOURCE_REVIEW_REQUIRED",
    "a manual line never becomes OCR source evidence after revision");
});
test("manual line input is fully validated atomically before changing review", () => {
  const review=make(line + "\nGRAND TOTAL 1000.00"),before=structuredClone(review);
  const base={source_page:1,source_image_checked:true,description:"Lab",
    quantity:"1",unit_price_rupees:"5.00",discount_rupees:"0.00",
    tax_rupees:"0.00",total_rupees:"5.00"};
  const cases=[
    {...base,source_image_checked:false},
    {...base,source_page:999},
    {...base,unit_price_rupees:"999999999999999999999999.00"},
    {...base,quantity:"1.00001"},
    {...base,description:""},
    {...base,total_rupees:"-5.00"},
  ];
  for(const entry of cases) {
    assert.throws(()=>applyBillReview(review,[],{newItems:[entry]}),
      e=>e.code==="INVALID_MANUAL_BILL_LINE");
    assert.deepEqual(review,before);
  }
  assert.throws(()=>applyBillReview(review,[{item_id:"unknown",action:"confirm"}],
    {newItems:[base]}),/invalid or duplicated/);
  assert.deepEqual(review,before);
});
test("manual source-row addition works when no OCR items were decoded", () => {
  const review=buildBillReview({documentId:"blank-ocr",documentSha256:"a".repeat(64),
    text:"",model:"unreadable-test"});
  assert.equal(review.items.length,0);
  applyBillReview(review,[],{newItems:[{
    source_page:1,source_image_checked:true,description:"Ward charge",
    quantity:"2",unit_price_rupees:"500.00",discount_rupees:"0.00",
    tax_rupees:"0.00",total_rupees:"1000.00"
  }]});
  assert.equal(review.items.length,1);
  assert.equal(review.status,"STATED_TOTAL_REVIEW_REQUIRED");
  assert.equal(review.items[0].source.ocr_page,null);
  assert.equal(review.review_required,true);
});

test("manually added claimants can reconfirm without erasing values or authenticating source", () => {
  const review=make(line+"\nGRAND TOTAL 1300.00");
  applyBillReview(review,[{item_id:review.items[0].id,action:"confirm"}]);
  applyBillReview(review,[],{actorId:"claimant-a",newItems:[{
    source_page:1,source_image_checked:true,description:"Lab additional",quantity:"1",
    unit_price_rupees:"300.00",discount_rupees:"0.00",tax_rupees:"0.00",total_rupees:"300.00"
  }]});
  const manual=review.items[1];
  applyBillReview(review,[{item_id:manual.id,action:"confirm"}],{actorId:"claimant-b"});
  assert.equal(review.items[1].claimant_review.values.reported_total_paise,"30000");
  assert.equal(review.items[1].claimant_review.actor_id,"claimant-b");
  assert.equal(review.items[1].claimant_review_history.length,1);
  assert.equal(review.items[1].field_verification.reported_total_paise,
    "CLAIMANT_ENTERED_NOT_SOURCE_VERIFIED");
  assert.equal(review.reviewed_reconciliation.discrepancy_paise,"0");
  assert.equal(review.status,"SOURCE_REVIEW_REQUIRED");
  assert.equal(review.review_required,true);
});
