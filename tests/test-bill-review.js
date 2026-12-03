"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { applyBillReview, buildBillReview } = require("../src/bill-review");

const source = [
  "SYNTHETIC HOSPITAL BILL — NOT A REAL PATIENT RECORD",
  "ITEM | Ward bed occupancy | qty=2 | unit=1250.00 | discount=0.00 | tax=0.00 | total=2500.00",
  "ITEM | CBC test | qty=1 | unit=650.50 | discount=50.50 | tax=0.00 | total=600.00",
  "ITEM | Pharmacy supplies | qty=1 | unit=1000.00 | discount=0.00 | tax=180.00 | total=1180.00",
  "GRAND TOTAL 4280.00",
].join("\n");

test("bill review retains source quotes, hash, confidence gap and exact paise fields", () => {
  const review = buildBillReview({ documentId: "synthetic-doc", documentSha256: "a".repeat(64), text: source });
  assert.equal(review.items.length, 3);
  assert.equal(review.items[0].source.quote, source.split("\n")[1]);
  assert.equal(review.items[0].source.document_sha256, "a".repeat(64));
  assert.equal(review.items[0].extracted.reported_total_paise, "250000");
  assert.equal(review.items[0].confidence, null);
  assert.equal(review.items[0].review_required, true);
  assert.equal(review.reviewed_reconciliation, null);
});

test("claimant confirmation is a separate record and discrepancies remain held", () => {
  const review = buildBillReview({ documentId: "synthetic-doc", documentSha256: "b".repeat(64), text: source.replace("total=600.00", "total=700.00") });
  const original = structuredClone(review.items[1].extracted);
  for (const item of review.items) applyBillReview(review, [{ item_id: item.id, action: "confirm" }], { now: () => "2030-01-01T00:00:00.000Z" });
  assert.equal(review.status, "DISCREPANCY_HOLD");
  assert.equal(review.items[1].extracted.reported_total_paise, original.reported_total_paise);
  assert.equal(review.items[1].claimant_review.values.reported_total_paise, original.reported_total_paise);
  assert.equal(review.reviewed_reconciliation.discrepancy_paise, "-10000");
  assert.equal(review.reviewed_reconciliation.original_extraction_status, "DISCREPANCY_REVIEW_REQUIRED");
});

test("explicit claimant correction can reconcile arithmetic without rewriting extracted values", () => {
  const review = buildBillReview({ documentId: "synthetic-doc", documentSha256: "c".repeat(64), text: source.replace("total=600.00", "total=700.00") });
  for (const item of review.items) {
    applyBillReview(review, [item.id === review.items[1].id
      ? { item_id: item.id, action: "correct", description: "CBC test", total_rupees: "600.00" }
      : { item_id: item.id, action: "confirm" }]);
  }
  assert.equal(review.status, "RECONCILED_AFTER_CLAIMANT_REVIEW");
  assert.equal(review.items[1].extracted.reported_total_paise, "70000");
  assert.equal(review.items[1].claimant_review.values.reported_total_paise, "60000");
  assert.equal(review.reviewed_reconciliation.original_extraction_status, "DISCREPANCY_REVIEW_REQUIRED");
});

test("review rejects duplicate or unknown lines and invalid amounts atomically", () => {
  const review = buildBillReview({ documentId: "synthetic-doc", documentSha256: "d".repeat(64), text: source });
  assert.throws(() => applyBillReview(review, [{ item_id: "missing", action: "confirm" }]), /invalid or duplicated/);
  assert.throws(() => applyBillReview(review, [{ item_id: review.items[0].id, action: "correct", description: "Changed", total_rupees: "1.239" }]), /valid amount/);
  assert.equal(review.items[0].claimant_review, null);
});


test("repeat corrections preserve the earlier actor-attributed review history", () => {
  const review = buildBillReview({ documentId: "revision-test", documentSha256: "e".repeat(64), text: source });
  const id = review.items[0].id;
  applyBillReview(review, [{ item_id: id, action: "correct", description: "Ward bed occupancy", total_rupees: "2499.00" }],
    { actorId: "claimant-a", now: () => "2026-10-01T00:00:00.000Z" });
  applyBillReview(review, [{ item_id: id, action: "correct", description: "Ward bed occupancy", total_rupees: "2500.00" }],
    { actorId: "claimant-b", now: () => "2026-10-02T00:00:00.000Z" });
  assert.equal(review.items[0].extracted.reported_total_paise, "250000");
  assert.equal(review.items[0].claimant_review.values.reported_total_paise, "250000");
  assert.equal(review.items[0].claimant_review.actor_id, "claimant-b");
  assert.deepEqual(review.items[0].claimant_review_history, [{
    action: "correct", values: { ...review.items[0].extracted, description: "Ward bed occupancy", reported_total_paise: "249900" },
    original_values_unchanged: true, reviewed_at: "2026-10-01T00:00:00.000Z", actor_id: "claimant-a",
  }]);
});
