// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { paise, ledger } = require("../src/financial-ledger");
const { PROFILE } = require("../src/policy-rules");

function fixture(overrides = {}) {
  return {
    confirmed: {
      uin: PROFILE.uin,
      total_bill_rupees: "64000.00",
      paid_rupees: "64000.00",
      requested_reimbursement_rupees: "58000.00",
      prior_reimbursement_rupees: "10000.05",
      ...overrides,
    },
    documents: [{ id: "schedule-01", kind: "policy_schedule", text_content: "UIN " + PROFILE.uin }],
  };
}
const lines = [
  { id: "EXP-001", description: "OT CHGS", amount_rupees: "50000.00", source_document_id: "bill-1" },
  { id: "EXP-002", description: "RMO VIS CHG", amount_rupees: "14000.00", source_document_id: "bill-1" },
];

test("exact rupee-to-paise parsing never rounds or accepts excess precision", () => {
  assert.equal(paise("0").toString(), "0");
  assert.equal(paise("1.2").toString(), "120");
  assert.equal(paise("1234.56").toString(), "123456");
  for (const value of ["-1", "1.001", "1e3", "1,000", " 1.00", 1.5, "NaN", ".99"])
    assert.throws(() => paise(value), { name: "TypeError" });
  assert.throws(() => paise("99999999999999999999"), { name: "RangeError" });
});

test("line item reconciliation uses exact paise and no estimated settlement", () => {
  const r = ledger(fixture(), lines);
  assert.equal(r.line_item_reconciliation, "exact");
  assert.equal(r.confirmed_line_item_sum_paise, "6400000");
  assert.equal(r.arithmetical_balance_after_prior_reimbursement_paise, "5399995");
  assert.equal(r.verified_remaining_coverage_paise, null);
  assert.equal(r.preliminary_estimated_payable_paise, null);
  assert.equal(r.verified_admissible_paise, null);
  assert.equal(r.status, "INCOMPLETE_REQUIRES_REVIEW");
  assert.ok(r.issues.some((x) => x.code === "POLICY_FINANCIAL_RULES_NOT_REVIEWED"));
  assert.equal(r.entries[0].billed_amount_paise, "5000000");
  assert.equal(r.entries[1].billed_amount_paise, "1400000");
});

test("duplicate identifiers and missing provenance do not produce reconciled item totals", () => {
  const r = ledger(fixture(), [
    lines[0], { ...lines[1], id: "EXP-001", source_document_id: "" },
  ]);
  assert.equal(r.confirmed_line_item_sum_paise, null);
  assert.equal(r.line_item_reconciliation, "incomplete_or_mismatch");
  assert.ok(r.issues.some((x) => x.code === "ITEM_ID_MISSING_OR_DUPLICATE"));
  assert.ok(r.issues.some((x) => x.code === "LINE_ITEMS_INCOMPLETE"));
});

test("prior settlement exceeding bill is held, never negative-clamped into a payable estimate", () => {
  const r = ledger(fixture({ prior_reimbursement_rupees: "64000.01" }), lines);
  assert.equal(r.arithmetical_balance_after_prior_reimbursement_paise, null);
  assert.equal(r.preliminary_estimated_payable_paise, null);
  assert.ok(r.issues.some((x) => x.code === "PRIOR_SETTLEMENT_EXCEEDS_BILL_REVIEW"));
});

test("unsupported UIN never inherits legacy financial rules", () => {
  const claim = fixture({ uin: "HDFHLIP26058V082526" });
  const r = ledger(claim, lines);
  assert.equal(r.policy_uin, null);
  assert.ok(r.issues.some((x) => x.code === "POLICY_RULES_UNAVAILABLE"));
  assert.equal(r.preliminary_estimated_payable_paise, null);
});

test("unexplained mismatches and precision errors remain incomplete", () => {
  const a = ledger(fixture(), [lines[0], { ...lines[1], amount_rupees: "14000.01" }]);
  assert.equal(a.line_item_reconciliation, "incomplete_or_mismatch");
  assert.ok(a.issues.some((x) => x.code === "ITEM_TOTAL_MISMATCH"));
  const b = ledger(fixture({ paid_rupees: "64000.001" }), lines);
  assert.ok(b.issues.some((x) => x.code === "CONFIRMED_AMOUNT_INVALID"));
  assert.equal(b.amount_paid_paise, null);
});
