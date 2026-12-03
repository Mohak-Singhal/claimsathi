"use strict";

// Arithmetic-only claim ledger: never computes insurer admissibility or settlement.
// Inputs are claimant-confirmed, source-attributed amounts, not OCR suggestions.
const { resolveProfile } = require("./policy-rules");

type ConfirmedLine = {
  id?: unknown; source_document_id?: unknown;
  amount_rupees?: unknown; description?: unknown;
};
type ConfirmedClaim = { confirmed?: Record<string, string | null | undefined> };
function paise(value: unknown): bigint {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value))
    throw new TypeError("INR amount must be a non-negative decimal string with at most two fractional digits");
  const [whole, fraction = ""] = value.split(".");
  const result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (result > 999999999999999999n) throw new RangeError("Amount exceeds ledger limit");
  return result;
}
function money(value: bigint | null): string | null {
  return value === null ? null : value.toString();
}
function sourceRequired(row: ConfirmedLine | null | undefined): boolean {
  return typeof row?.source_document_id === "string" && row.source_document_id.trim().length > 0;
}
function ledger(claim: ConfirmedClaim | null | undefined, confirmedItems: ConfirmedLine[]) {
  const issues = [];
  const rows = [];
  const seenIds = new Set();
  let itemTotal = 0n;
  if (!Array.isArray(confirmedItems)) throw new TypeError("confirmedItems must be an array");
  for (const [index, line] of confirmedItems.entries()) {
    const id = String(line?.id || "").trim();
    if (!id || seenIds.has(id)) {
      issues.push({ code: "ITEM_ID_MISSING_OR_DUPLICATE", index });
      continue;
    }
    seenIds.add(id);
    if (!sourceRequired(line)) {
      issues.push({ code: "ITEM_SOURCE_MISSING", expense_id: id });
      continue;
    }
    let amount;
    try { amount = paise(line.amount_rupees); }
    catch { issues.push({ code: "ITEM_AMOUNT_INVALID", expense_id: id }); continue; }
    itemTotal += amount;
    rows.push({
      expense_id: id,
      original_description: String(line.description || ""),
      billed_amount_paise: money(amount),
      source_document_id: line.source_document_id,
      assessment: "REQUIRES_PROFESSIONAL_REVIEW",
      policy_reference: null,
      verified_admissible_paise: null,
      reason: "Confirmed billed amount only; policy admissibility has not been established.",
    });
  }
  const confirmed = claim?.confirmed || {};
  const monetary: Record<string, string | null> = {};
  for (const [key, field] of [
    ["total_billed_paise", "total_bill_rupees"],
    ["amount_paid_paise", "paid_rupees"],
    ["requested_reimbursement_paise", "requested_reimbursement_rupees"],
    ["prior_reimbursement_paise", "prior_reimbursement_rupees"],
  ]) {
    try { monetary[key] = confirmed[field] == null || confirmed[field] === "" ? null : money(paise(confirmed[field])); }
    catch { monetary[key] = null; issues.push({ code: "CONFIRMED_AMOUNT_INVALID", field }); }
  }
  const billed = monetary.total_billed_paise === null ? null : BigInt(monetary.total_billed_paise);
  const paid = monetary.amount_paid_paise === null ? null : BigInt(monetary.amount_paid_paise);
  const requested = monetary.requested_reimbursement_paise === null ? null : BigInt(monetary.requested_reimbursement_paise);
  const prior = monetary.prior_reimbursement_paise === null ? null : BigInt(monetary.prior_reimbursement_paise);
  if (rows.length !== confirmedItems.length) issues.push({ code: "LINE_ITEMS_INCOMPLETE" });
  if (billed === null) issues.push({ code: "BILL_TOTAL_UNKNOWN" });
  else if (rows.length !== confirmedItems.length || itemTotal !== billed) issues.push({
    code: "ITEM_TOTAL_MISMATCH", item_total_paise: money(itemTotal), confirmed_bill_total_paise: money(billed),
  });
  if (paid !== null && billed !== null && paid > billed) issues.push({ code: "PAID_EXCEEDS_BILL_REVIEW" });
  if (prior !== null && billed !== null && prior > billed) issues.push({ code: "PRIOR_SETTLEMENT_EXCEEDS_BILL_REVIEW" });
  if (requested !== null && paid !== null && requested > paid) issues.push({ code: "REQUEST_EXCEEDS_PAID_REVIEW" });

  const identity = resolveProfile(claim);
  const policyResolved = identity.identity_status === "verified_exact_uin";
  if (!policyResolved) issues.push({ code: "POLICY_RULES_UNAVAILABLE", identity_status: identity.identity_status });
  else issues.push({ code: "POLICY_FINANCIAL_RULES_NOT_REVIEWED", policy_uin: identity.profile.uin });
  const arithmeticallyReconciled = confirmedItems.length > 0 && rows.length === confirmedItems.length &&
    billed !== null && itemTotal === billed;
  const outstanding = billed !== null && prior !== null && prior <= billed
    ? billed - prior : null;

  return {
    status: issues.length ? "INCOMPLETE_REQUIRES_REVIEW" : "READY_FOR_HUMAN_REVIEW",
    financial_type: "arithmetic_only_not_policy_adjudication",
    policy_uin: policyResolved ? identity.profile.uin : null,
    policy_version: policyResolved ? identity.profile.version : null,
    ...monetary,
    confirmed_line_item_sum_paise: arithmeticallyReconciled ? money(itemTotal) : null,
    line_item_reconciliation: arithmeticallyReconciled ? "exact" : "incomplete_or_mismatch",
    verified_admissible_paise: null,
    verified_excluded_paise: null,
    expenses_requiring_review_paise: arithmeticallyReconciled ? money(itemTotal) : null,
    applicable_deductible_paise: null,
    applicable_copayment_paise: null,
    applicable_sublimits_paise: null,
    verified_remaining_coverage_paise: null,
    arithmetical_balance_after_prior_reimbursement_paise: money(outstanding),
    preliminary_estimated_payable_paise: null,
    insurer_approved_settlement_paise: null,
    entries: rows,
    issues,
    explanation: "Line totals and prior amounts are arithmetic checks only. No insurer-approved or estimated reimbursement is inferred.",
  };
}
module.exports = { paise, ledger };
