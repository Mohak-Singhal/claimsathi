"use strict";

const aliases = new Map([
  ["RMO VIS CHG", "medical_records_or_visit_charges"],
  ["OR / PROC", "procedure_or_operation"],
  ["CONS FEE", "consultation_fee"],
  ["LAB", "laboratory"],
  ["ROOM", "room"],
  ["MEDS", "medicines"],
]);
const categoryNames = {
  "medical records or visit charges": "medical_records_or_visit_charges",
  "operation or procedure": "procedure_or_operation",
  "consultation fee": "consultation_fee",
  laboratory: "laboratory",
  "room charges": "room",
  medicines: "medicines",
};

function amountPaise(value) {
  const match = String(value ?? "").match(/(\d[\d,]*(?:\.\d{1,2})?)/);
  if (!match) return null;
  const amount = match[1].replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ""] = amount.split(".");
  return (BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2))).toString();
}
function byName(sources, re, kind) { return sources.find((s) => re.test(s.name)) || sources.find((s) => s.kind === kind); }
function fact(source, field) { return source?.structured?.[field] || null; }
function dateValue(value) { const time = Date.parse(String(value || "")); return Number.isFinite(time) ? time : null; }
function evidence(source, field, value) {
  return { source_ref: source.source_ref, page: 1, field, value: value ?? null, excerpt: String(source.text || "").slice(0, 600) };
}

function evaluateWorkflow(row, locale = "en") {
  const sources = Array.isArray(row?.sources) ? row.sources : [];
  const bill = byName(sources, /(?:^|-)bill(?:-photo)?\.(?:pdf|png)$/i, "hospital_bill");
  const currentBill = byName(sources, /current-bill\.pdf$/i, "current_bill");
  const targetBill = currentBill || bill;
  const schedule = byName(sources, /policy-schedule\.pdf$/i, "policy_schedule");
  const receipt = byName(sources, /payment-proof\.pdf$/i, "payment_receipt");
  const discharge = byName(sources, /discharge-summary\.pdf$/i, "discharge_summary");
  const previous = byName(sources, /previous-settlement\.pdf$/i, "prior_settlement");
  const settlement = byName(sources, /settlement-statement\.pdf$/i, "settlement_statement");
  const total = amountPaise(fact(targetBill, "total_bill_rupees") || fact(targetBill, "amount"));
  const output = {
    case_id: row.id,
    locale,
    status: "ON_HOLD",
    policy_decision: null,
    submission_allowed: false,
    human_approval_required: true,
    extracted_record: {
      patient_name: fact(targetBill, "patient_name"),
      hospital: fact(targetBill, "hospital"),
      invoice_number: fact(targetBill, "invoice_number"),
      total_bill_paise: total,
      policy_number: fact(schedule, "policy_number"),
      policy_uin: fact(schedule, "uin"),
    },
    rule_results: [],
    expense_mappings: [],
    questions: [],
    outgoing_message: null,
    query_draft: null,
    guard: row.guard || { verdict: "unavailable", held_for_review: true },
    tool_events: sources.map((s) => ({
      operation: /claimant-request\.wav$/i.test(s.name) ? "transcribe_and_extract" : (s.model === "plain-text" ? "read_text" : "ocr_and_extract"),
      source_ref: s.source_ref,
      model_ids: [s.model, s.extraction_model].filter(Boolean),
      latency_ms: (s.latency_ms || 0) + (s.extraction_latency_ms || 0),
      status: s.error || s.extraction_error ? "error" : "success",
    })),
  };
  if (targetBill) output.extracted_record.source_ref = targetBill.source_ref;

  if (bill && !schedule && sources.some((s) => /claimant-request\.wav$/i.test(s.name))) {
    output.status = "clarification_required";
    output.questions.push(locale === "hi"
      ? "कृपया पॉलिसी नंबर और इस वर्ष की पॉलिसी शेड्यूल की प्रति दें।"
      : "Please provide the policy number and the current policy schedule so we can identify the applicable version.");
    output.outgoing_message = output.questions[0];
    output.rule_results.push({
      rule_id: "POLICY-VERSION-ABSTAIN-01",
      status: "hold",
      explanation: "No policy schedule or UIN is present; no policy version was selected.",
      evidence: [evidence(bill, "invoice_number", fact(bill, "invoice_number"))],
    });
    return output;
  }

  if (row.matching?.rows?.length) {
    for (const match of row.matching.rows.filter((r) => r.present_in_source)) {
      const normalized = aliases.get(match.source_phrase) || null;
      const semantic = categoryNames[match.sie?.category] || null;
      output.expense_mappings.push({
        source_phrase: match.source_phrase,
        normalized_category: normalized,
        exact_alias_match: Boolean(normalized),
        sie_candidate: semantic,
        sie_score: match.sie?.score ?? null,
        score_kind: "raw_model_score_not_calibrated_probability",
        requires_human_confirmation: !normalized || Boolean(semantic && semantic !== normalized),
        evidence: bill ? [evidence(bill, "expense_description", match.source_phrase)] : [],
      });
    }
    const conflict = output.expense_mappings.some((m) => m.requires_human_confirmation);
    output.status = conflict ? "needs_human_mapping" : "ready_for_human_review";
    output.outgoing_message = "The bill categories are suggestions. Please confirm each category against the photographed bill; no coverage decision was made.";
    output.rule_results.push({
      rule_id: "EXPENSE-ALIAS-REVIEW-01",
      status: conflict ? "review_required" : "matched",
      explanation: "Exact aliases provide deterministic suggestions; a conflicting semantic ranking remains visible for claimant confirmation.",
      evidence: output.expense_mappings.flatMap((m) => m.evidence),
    });
    return output;
  }

  if (currentBill && previous) {
    const sameInvoice = fact(currentBill, "invoice_number") && fact(currentBill, "invoice_number") === fact(previous, "invoice_number");
    const sameHospital = fact(currentBill, "hospital") && fact(currentBill, "hospital") === fact(previous, "hospital");
    const settled = amountPaise(fact(previous, "reimbursed_rupees") || fact(previous, "settled_amount_rupees"));
    const duplicate = Boolean(sameInvoice && sameHospital && total && settled && BigInt(settled) >= BigInt(total));
    output.status = duplicate ? "duplicate_possible_hold" : "review_required";
    output.outgoing_message = duplicate
      ? "This invoice matches a prior settlement record and the settled amount is at least the bill total. Review both sources before proceeding; this is not a fraud finding."
      : "The supplied history does not establish a duplicate. Please review the invoice and prior settlement manually.";
    output.rule_results.push({
      rule_id: "DUPLICATE-HISTORY-EXACT-01",
      status: duplicate ? "hold" : "unresolved",
      explanation: duplicate ? "Invoice number, hospital and settled amount match the supplied prior settlement record." : "A complete exact match could not be established.",
      evidence: [evidence(currentBill, "invoice_number", fact(currentBill, "invoice_number")), evidence(previous, "invoice_number", fact(previous, "invoice_number")), evidence(previous, "reimbursed_rupees", fact(previous, "reimbursed_rupees"))],
    });
    return output;
  }

  if (bill && schedule && settlement) {
    const invoice = fact(bill, "invoice_number");
    const settlementInvoice = fact(settlement, "invoice_number");
    const reimbursed = amountPaise(fact(settlement, "reimbursed_rupees") || fact(settlement, "paid_rupees"));
    const difference = total && reimbursed && BigInt(total) >= BigInt(reimbursed) ? (BigInt(total) - BigInt(reimbursed)).toString() : null;
    const memberMatch = Boolean(fact(bill, "patient_name") && fact(schedule, "patient_name") && fact(bill, "patient_name") === fact(schedule, "patient_name"));
    const invoiceMatch = Boolean(invoice && settlementInvoice && invoice === settlementInvoice);
    output.extracted_record.reimbursed_paise = reimbursed;
    output.extracted_record.unexplained_balance_paise = difference;
    output.status = difference !== null && invoiceMatch && BigInt(difference) > 0n ? "review_query_draft" : "review_required";
    const rupees = difference === null ? null : (BigInt(difference) / 100n).toString() + "." + String(BigInt(difference) % 100n).padStart(2, "0");
    output.query_draft = output.status === "review_query_draft"
      ? "Aapke bill aur settlement mein ₹" + rupees + " ka unexplained difference hai. Kripya itemized explanation ke liye is draft ko review karein. Yeh galat denial ka nishkarsh nahi hai."
      : null;
    output.outgoing_message = output.query_draft || "The amounts need manual review because a matching bill and settlement could not be established.";
    output.rule_results.push({
      rule_id: "POLICY-MEMBER-SOURCE-MATCH-01",
      status: memberMatch ? "matched" : "unresolved",
      explanation: memberMatch ? "Schedule member equals the patient named on the bill; this is a source consistency check, not coverage." : "Member identity could not be verified from the supplied schedule.",
      evidence: [evidence(bill, "patient_name", fact(bill, "patient_name")), evidence(schedule, "patient_name", fact(schedule, "patient_name"))],
    });
    output.rule_results.push({
      rule_id: "SETTLEMENT-RECONCILE-01",
      status: difference === null || !invoiceMatch ? "unresolved" : (BigInt(difference) ? "review_required" : "reconciled"),
      inputs: { bill_total_paise: total, reimbursed_paise: reimbursed, invoice_match: invoiceMatch },
      calculation: total && reimbursed ? total + " - " + reimbursed + " = " + difference : null,
      unexplained_paise: difference,
      explanation: difference === null || !invoiceMatch ? "Bill and settlement evidence is incomplete or conflicting." : "Unexplained amount is calculated arithmetically; no wrongful-denial conclusion is made.",
      evidence: [evidence(bill, "total_bill_rupees", fact(bill, "total_bill_rupees")), evidence(settlement, "reimbursed_rupees", fact(settlement, "reimbursed_rupees"))],
    });
    return output;
  }

  if (bill && schedule && receipt && discharge) {
    const receiptPaise = amountPaise(fact(receipt, "paid_rupees"));
    const invoiceMatch = Boolean(fact(bill, "invoice_number") && fact(bill, "invoice_number") === fact(receipt, "invoice_number"));
    const amountMatch = Boolean(total && receiptPaise && total === receiptPaise);
    const memberMatch = Boolean(fact(bill, "patient_name") && fact(schedule, "patient_name") && fact(bill, "patient_name") === fact(schedule, "patient_name"));
    const coverage = String(schedule.text || "").match(/Coverage period:\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s+to\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i);
    const start = dateValue(coverage?.[1]), end = dateValue(coverage?.[2]);
    const admission = dateValue(fact(bill, "admission_date")), dischargeDate = dateValue(fact(bill, "discharge_date"));
    const periodMatch = Boolean(start && end && admission && dischargeDate && admission >= start && dischargeDate <= end);
    const complete = Boolean(fact(schedule, "policy_number") && fact(schedule, "uin") && total && receiptPaise && invoiceMatch && amountMatch && memberMatch && periodMatch);
    output.status = complete ? "ready_for_human_review" : "review_required";
    output.outgoing_message = complete
      ? "आपके दस्तावेज़ मानव समीक्षा के लिए तैयार हैं। यह बीमा कवरेज या स्वीकृति का निर्णय नहीं है।"
      : "कुछ दस्तावेज़ या पुष्ट तथ्य अधूरे या परस्पर असंगत हैं। कृपया स्रोतों की समीक्षा करें।";
    output.rule_results.push({
      rule_id: "DOCUMENT-CROSSCHECK-01",
      status: complete ? "matched" : "unresolved",
      inputs: { invoice_match: invoiceMatch, bill_receipt_amount_match: amountMatch, member_match: memberMatch },
      explanation: complete ? "Required synthetic source categories, identity, dates, invoice and amount pairs match; no coverage decision is made." : "Required evidence or cross-document consistency is incomplete.",
      evidence: [evidence(bill, "invoice_number", fact(bill, "invoice_number")), evidence(receipt, "invoice_number", fact(receipt, "invoice_number")), evidence(bill, "total_bill_rupees", fact(bill, "total_bill_rupees")), evidence(receipt, "paid_rupees", fact(receipt, "paid_rupees")), evidence(schedule, "policy_number", fact(schedule, "policy_number")), evidence(discharge, "patient_name", fact(discharge, "patient_name"))],
    });
    output.rule_results.push({
      rule_id: "POLICY-PERIOD-EVIDENCE-01",
      status: periodMatch ? "matched" : "unresolved",
      inputs: { admission_date: fact(bill, "admission_date"), discharge_date: fact(bill, "discharge_date"), coverage_period: coverage ? coverage[1] + " to " + coverage[2] : null },
      explanation: periodMatch ? "Hospitalization dates fall within the dates printed on the supplied schedule; this is a source consistency check, not a coverage determination." : "The period or hospitalization dates were not confirmed from the supplied sources.",
      evidence: [evidence(bill, "admission_date", fact(bill, "admission_date")), evidence(bill, "discharge_date", fact(bill, "discharge_date")), evidence(schedule, "coverage_period", coverage ? coverage[0] : null)],
    });
    return output;
  }

  output.questions.push("Please add the missing policy, bill or settlement evidence, or confirm the fields manually.");
  output.outgoing_message = output.questions[0];
  output.rule_results.push({
    rule_id: "EVIDENCE-ABSTAIN-01",
    status: "hold",
    explanation: "Available sources do not support an automated workflow conclusion.",
    evidence: sources.map((s) => evidence(s, "document_text", s.text || "")),
  });
  return output;
}

module.exports = { evaluateWorkflow, amountPaise };
