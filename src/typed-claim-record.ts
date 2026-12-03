"use strict";
// Exact decimal parsing; JSON represents paise as decimal integer strings to
// preserve precision beyond Number.MAX_SAFE_INTEGER.
type SourceRecord = {
  kind?: string; name?: string; structured?: Record<string, unknown>;
  source_ref?: string; extraction_model?: string; model?: string;
};
function exactPaise(value: unknown): string | null {
  if (value == null || String(value).trim() === "") return null;
  const text = String(value).trim().replace(/^(?:INR|Rs\.?|₹)\s*/iu, "").replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [rupees, fraction = ""] = text.split(".");
  return (BigInt(rupees) * 100n + BigInt((fraction + "00").slice(0, 2))).toString();
}
function typedRecord(sources: unknown) {
  const list: SourceRecord[] = Array.isArray(sources) ? sources as SourceRecord[] : [];
  const byFilename: Record<string,RegExp> = {
    hospital_bill: /(?:^|-)bill(?:-photo)?\\.(?:pdf|png|txt)$/i,
    current_bill: /current-bill\\.pdf$/i,
    payment_receipt: /payment-proof\\.pdf$/i,
    settlement_statement: /settlement-statement\\.pdf$/i,
    prior_settlement: /previous-settlement\\.pdf$/i,
    policy_schedule: /policy-schedule\\.pdf$/i,
    discharge_summary: /discharge-summary\\.pdf$/i,
  };
  const find = (...kinds: string[]): SourceRecord | undefined => list.find((s) => kinds.includes(s.kind || "")) ||
    list.find((s) => kinds.some((k) => byFilename[k]?.test(s.name || "")));
  const bill = find("hospital_bill", "current_bill");
  const paid = find("payment_receipt");
  const settlement = find("settlement_statement", "prior_settlement");
  const schedule = find("policy_schedule");
  const discharge = find("discharge_summary");
  const field = (source: SourceRecord | undefined, key: string): string | null => {
    const v = source?.structured?.[key];
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const fields = {
    patient_name: field(bill, "patient_name") || field(discharge, "patient_name"),
    hospital_name: field(bill, "hospital"),
    invoice_reference: field(bill, "invoice_number"),
    admission_date: field(bill, "admission_date") || field(discharge, "admission_date"),
    discharge_date: field(bill, "discharge_date") || field(discharge, "discharge_date"),
    policy_reference: field(schedule, "policy_number"),
    policy_uin: field(schedule, "uin"),
    bill_amount_paise: exactPaise(field(bill, "total_bill_rupees")),
    paid_amount_paise: exactPaise(field(paid, "paid_rupees")),
    reimbursed_amount_paise: exactPaise(field(settlement, "reimbursed_rupees")),
  };
  const date_representation = {
    format: "verbatim_source_date",
    meaning: "Dates preserve source text; no timezone or ambiguous date conversion is inferred.",
    unknown: null,
  };
  const validation_issues = [];
  const pairs: Array<[SourceRecord | undefined, string, keyof typeof fields]> = [
    [bill, "total_bill_rupees", "bill_amount_paise"],
    [paid, "paid_rupees", "paid_amount_paise"],
    [settlement, "reimbursed_rupees", "reimbursed_amount_paise"],
  ];
  for (const [source, input, output] of pairs) {
    if (field(source, input) && fields[output] === null)
      validation_issues.push({ field: output, code: "UNPARSEABLE_AMOUNT", source_ref: source?.source_ref });
  }
  if (fields.bill_amount_paise !== null && fields.reimbursed_amount_paise !== null &&
    BigInt(fields.reimbursed_amount_paise) > BigInt(fields.bill_amount_paise))
    validation_issues.push({ field: "reimbursed_amount_paise", code: "REIMBURSEMENT_EXCEEDS_BILL" });
  const missing_fields = Object.entries(fields).filter(([, v]) => v === null).map(([key]) => key);
  const source_references = list.map((s) => ({ document_id: s.source_ref || null,
    kind: s.kind || null, source_name: s.name || null,
    extraction_model: s.extraction_model || null, ocr_model: s.model || null }));
  return {
    ...fields, date_representation,
    document_ids: source_references.map((s) => s.document_id).filter(Boolean),
    source_references, extraction_status: validation_issues.length ? "REVIEW_REQUIRED" :
      missing_fields.length ? "PARTIAL" : "COMPLETE",
    missing_fields, validation_issues,
    insurance_coverage_decision: null,
  };
}
module.exports = { exactPaise, typedRecord };
