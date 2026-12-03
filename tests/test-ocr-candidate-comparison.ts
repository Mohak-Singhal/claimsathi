// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { CANDIDATE_STATUS, compareCandidates, alignRows } = require("../src/ocr-candidate-comparison");

const total = (paise, raw) => ({ normalized_label: "GRAND TOTAL", amount_paise: paise,
  raw_amount: raw, normalization_method: "EXACT",
  source: { page: 1, quote: "GRAND TOTAL " + raw } });
const cand = ({ paise = null, raw = null, items = [], totals = null } = {}) => ({
  totals: totals ?? (paise == null ? [] : [total(paise, raw)]),
  items,
  arithmetic_status: "ARITHMETIC_CONSISTENT",
});

test("identical stated totals are corroboration, never a confirmed value", () => {
  const c = compareCandidates({ primary: cand({ paise: "1850000", raw: "18500.00" }),
    secondary: cand({ paise: "1850000", raw: "18500.00" }) });
  assert.ok(c.statuses.includes(CANDIDATE_STATUS.CANDIDATES_AGREE));
  assert.equal(c.fields.grand_total.status, CANDIDATE_STATUS.CANDIDATES_AGREE);
  assert.equal(c.fields.grand_total.selected_proposal, null);
  assert.equal(c.fields.grand_total.confirmed_amount_paise, null);
  assert.equal(c.source_verified, false);
});

test("conflicting totals are flagged and neither amount is selected", () => {
  const c = compareCandidates({ primary: cand({ paise: "1350000", raw: "13500.00" }),
    secondary: cand({ paise: "1850000", raw: "18500.00" }) });
  assert.equal(c.fields.grand_total.status, CANDIDATE_STATUS.CANDIDATES_CONFLICT);
  assert.ok(c.statuses.includes(CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED));
  assert.equal(c.fields.grand_total.selected_proposal, null);
  assert.equal(c.fields.grand_total.primary.amount_paise, "1350000");
  assert.equal(c.fields.grand_total.secondary.amount_paise, "1850000");
  assert.match(c.fields.grand_total.explanation, /disagree/i);
});

test("two models agreeing on the same wrong value is still not verification", () => {
  const c = compareCandidates({ primary: cand({ paise: "100", raw: "1.00" }),
    secondary: cand({ paise: "100", raw: "1.00" }) });
  assert.equal(c.fields.grand_total.status, CANDIDATE_STATUS.CANDIDATES_AGREE);
  assert.equal(c.fields.grand_total.confirmed_amount_paise, null);
  assert.equal(c.source_verified, false);
});

test("a primary without a total is incomplete, not zero", () => {
  const c = compareCandidates({ primary: cand({}), secondary: cand({ paise: "500", raw: "5.00" }) });
  assert.equal(c.fields.grand_total.status, CANDIDATE_STATUS.PRIMARY_INCOMPLETE);
  assert.ok(c.statuses.includes(CANDIDATE_STATUS.PRIMARY_INCOMPLETE));
  assert.equal(c.fields.grand_total.selected_proposal, null);
});

test("a secondary without a total does not discard the primary proposal", () => {
  const c = compareCandidates({ primary: cand({ paise: "500", raw: "5.00" }), secondary: cand({}) });
  assert.equal(c.fields.grand_total.status, CANDIDATE_STATUS.SECONDARY_INCOMPLETE);
  assert.equal(c.fields.grand_total.primary.amount_paise, "500");
});

test("rows align only on identical description and identical exact amount", () => {
  const primary = cand({ paise: "100", raw: "1.00", items: [
    { description: "Ward", reported_total_paise: "100000" },
    { description: "X-Ray", reported_total_paise: "30000" }] });
  const secondary = cand({ paise: "100", raw: "1.00", items: [
    { description: "X-Ray", reported_total_paise: "30000" },
    { description: "Ward", reported_total_paise: "150000" }] });
  const c = compareCandidates({ primary, secondary });
  const ward = c.rows.find((r) => r.description === "Ward");
  assert.equal(ward.status, CANDIDATE_STATUS.CANDIDATES_CONFLICT);
  const xray = c.rows.find((r) => r.description === "X-Ray");
  assert.equal(xray.status, CANDIDATE_STATUS.CANDIDATES_AGREE);
  assert.equal(c.row_conflict_count, 2, "one conflicting row plus one unmatched second-reading row");
  assert.ok(c.statuses.includes(CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED));
});

test("duplicate legitimate rows are preserved, not merged", () => {
  const items = [{ description: "Dressing", reported_total_paise: "50000" },
    { description: "Dressing", reported_total_paise: "50000" }];
  const c = compareCandidates({ primary: cand({ paise: "1000", raw: "10.00", items }),
    secondary: cand({ paise: "1000", raw: "10.00", items: [...items] }) });
  assert.equal(c.rows.length, 2);
  assert.equal(c.rows.filter((r) => r.status === CANDIDATE_STATUS.CANDIDATES_AGREE).length, 2);
  assert.equal(c.unmatched_secondary.length, 0);
});

test("rows only present in the second reading are listed, never merged in", () => {
  const c = compareCandidates({
    primary: cand({ paise: "100", raw: "1.00", items: [{ description: "Ward", reported_total_paise: "100000" }] }),
    secondary: cand({ paise: "100", raw: "1.00", items: [
      { description: "Ward", reported_total_paise: "100000" },
      { description: "Nursing", reported_total_paise: "20000" }] }) });
  assert.equal(c.unmatched_secondary.length, 1);
  assert.equal(c.unmatched_secondary[0].description, "Nursing");
  assert.equal(c.rows.length, 1);
});

test("without a second candidate the comparison refuses to conclude", () => {
  const c = compareCandidates({ primary: cand({ paise: "100", raw: "1.00" }), secondary: null });
  assert.equal(c.comparable, false);
  assert.equal(c.status, CANDIDATE_STATUS.HUMAN_VERIFICATION_REQUIRED);
  assert.equal(c.source_verified, false);
});

test("alignRows never pairs a near-equal amount", () => {
  const { rows, unmatched_secondary } = alignRows(
    { items: [{ description: "Ward", reported_total_paise: "50000" }] },
    { items: [{ description: "Ward", reported_total_paise: "50001" }] });
  assert.equal(rows[0].status, CANDIDATE_STATUS.CANDIDATES_CONFLICT);
  assert.equal(unmatched_secondary.length, 1);
});
