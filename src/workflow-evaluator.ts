// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const expenseCatalog = require("../data/expense-catalog/catalog.json");
const { typedRecord } = require("./typed-claim-record");
const sourceById = new Map(expenseCatalog.sources.map((source) => [source.id, source]));
const catalogCategoryIds = new Set(expenseCatalog.categories.map((category) => category.id));
const aliasIndex = new Map();
for (const category of expenseCatalog.categories) {
  for (const alias of [category.label, ...category.aliases]) {
    const key = normalizeExpenseText(alias);
    if (key && !aliasIndex.has(key)) aliasIndex.set(key, category);
  }
}
const categoryNames = {
  "operation or procedure": "surgery_charges",
  "procedure or operation": "surgery_charges",
  "consultation fee": "medical_practitioner_fees",
  "medical practitioner fees": "medical_practitioner_fees",
  laboratory: "diagnostics",
  "laboratory investigation": "diagnostics",
  "room charges": "room_accommodation",
  room: "room_accommodation",
  medicines: "medicines",
  "icu charges": "icu_charges",
  "operating theatre": "operating_theatre_charges",
  "operating theatre charges": "operating_theatre_charges",
  "attendant food": "attendant_expenses",
  diagnostics: "diagnostics",
};

function normalizeExpenseText(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Remove only explicit invoice row prefixes and terminal numeric bill amounts.
// Do not expand medical abbreviations or convert ambiguous natural-language text.
function stripInvoiceFraming(text) {
  let value = String(text ?? "").normalize("NFKC").trim();
  // Unmarked integers can be room numbers, device models or medicine doses.
  // Strip only explicit currency-marked amounts or decimal-formatted money.
  value = value.replace(/\s+(?:(?:INR|Rs\.?|₹)\s*\d[\d,]*(?:\.\d{1,2})?|\d[\d,]*\.\d{1,2})\s*$/iu, "");
  value = value.replace(/^\s*\d{1,3}[.)-]\s+/, "");
  return value.trim();
}

function sourceEvidence(category) {
  return (category.source_ids || []).map((id) => {
    const source = sourceById.get(id);
    return source ? {
      source_id: source.id,
      title: source.title,
      publisher: source.publisher,
      source_url: source.url,
      verified_on: source.verified_on,
      references: source.references,
      note: category.source_note,
    } : null;
  }).filter(Boolean);
}

function getExpenseCandidates(value, limit = 5) {
  const query = normalizeExpenseText(value);
  if (!query) return [];
  const exact = aliasIndex.get(query) || aliasIndex.get(normalizeExpenseText(stripInvoiceFraming(value)));
  if (exact) return [{
    category: exact.id,
    label: exact.label,
    score: 1,
    score_kind: "exact_normalized_alias_match_not_probability",
    source_ids: exact.source_ids,
    source_evidence: sourceEvidence(exact),
    source_note: exact.source_note,
  }];

  const queryTokens = new Set(query.split(" ").filter((token) => token.length > 1));
  if (!queryTokens.size) return [];
  const ranked = [];
  for (const category of expenseCatalog.categories) {
    let best = 0;
    for (const alias of [category.label, ...category.aliases]) {
      const tokens = new Set(normalizeExpenseText(alias).split(" ").filter((token) => token.length > 1));
      const intersection = [...queryTokens].filter((token) => tokens.has(token)).length;
      const union = new Set([...queryTokens, ...tokens]).size;
      if (union) best = Math.max(best, intersection / union);
    }
    if (best >= 0.25) ranked.push({
      category: category.id,
      label: category.label,
      score: Number(best.toFixed(3)),
      score_kind: "lexical_token_overlap_not_probability",
      source_ids: category.source_ids,
      source_evidence: sourceEvidence(category),
      source_note: category.source_note,
    });
  }
  return ranked.sort((a, b) => b.score - a.score || a.category.localeCompare(b.category)).slice(0, Math.max(1, limit));
}

function normalizeExpensePhrase(value) {
  const original = String(value ?? "");
  const normalizedText = normalizeExpenseText(original);
  const exact = aliasIndex.get(normalizedText);
  const framed = !exact ? stripInvoiceFraming(original) : original;
  const framedText = normalizeExpenseText(framed);
  const normalizedCategory = exact || (framed !== original.trim() ? aliasIndex.get(framedText) : null);
  const matchMethod = exact ? "exact_catalog_alias" : normalizedCategory ? "invoice_framed_catalog_alias" : null;
  const candidates = getExpenseCandidates(value);
  return {
    original_text: original,
    normalized_text: normalizedText,
    normalized_category: normalizedCategory?.id || null,
    category_label: normalizedCategory?.label || null,
    match_method: matchMethod || (candidates.length ? "lexical_candidate_discovery" : "abstain"),
    confidence_label: normalizedCategory ? "exact_normalized_alias_not_probability" : (candidates.length ? "candidate_only" : "unknown"),
    review_status: normalizedCategory ? "suggested_requires_human_confirmation" : "unresolved",
    requires_human_confirmation: true,
    candidates,
    terminology_only: true,
  };
}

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
    typed_record: typedRecord(sources),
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
    expense_assessments: [],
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
      const normalization = normalizeExpensePhrase(match.alias_phrase || match.source_phrase);
      const normalized = normalization.normalized_category;
      const sourceNormalized = normalizeExpenseText(match.source_phrase);
      const aliasNormalized = normalizeExpenseText(match.alias_phrase || "");
      // If OCR/matching supplies a whole invoice paragraph but the local row
      // finder has independently isolated an exact catalogue alias, retain
      // that deterministic terminology hit. A hosted ranker's abstention on
      // the surrounding paragraph cannot erase the literal alias; the result
      // still requires human confirmation and has no coverage semantics.
      const literalAliasGrounded = Boolean(normalized && aliasNormalized &&
        sourceNormalized.split(" ").some((_, i, words) =>
          words.slice(i, i + aliasNormalized.split(" ").length).join(" ") === aliasNormalized));
      const terminologySelection = literalAliasGrounded &&
        match.terminology_selection?.status === "NEEDS_HUMAN_TERMINOLOGY_REVIEW" &&
        match.terminology_selection?.evidence_kind !== "dense_reranker_disagree"
        ? { ...match.terminology_selection, status: "SUGGESTED_FOR_HUMAN_CONFIRMATION",
          suggested_category: normalized, selected_catalogue_id: normalized,
          category_label: normalization.category_label, match_status: "EXACT_ALIAS_MATCH",
          matching_method: "literal_source_alias_after_invoice_row_detection",
          confidence_interpretation: "exact_alias_terminology_only_human_confirmation_required",
          human_confirmation_required: true, insurance_coverage_decision: null,
          estimated_payable_paise: null }
        : match.terminology_selection || null;
      const sieLabel = normalizeExpenseText(match.sie?.category);
      const semantic = catalogCategoryIds.has(match.sie?.category)
        ? match.sie.category
        : (categoryNames[sieLabel] || null);
      output.expense_mappings.push({
        source_phrase: match.source_phrase,
        normalized_category: normalized,
        normalized_label: normalization.category_label,
        exact_alias_match: normalization.match_method === "exact_catalog_alias",
        match_method: normalization.match_method,
        confidence_label: normalization.confidence_label,
        review_status: normalization.review_status,
        terminology_only: true,
        catalog_candidates: normalization.candidates,
        sie_candidate: semantic,
        sie_candidate_label: match.sie?.category ?? null,
        sie_score: match.sie?.score ?? null,
        terminology_selection: terminologySelection,
        score_kind: "raw_model_score_not_calibrated_probability",
        requires_human_confirmation: true,
        mapping_conflict: Boolean((semantic && normalized && semantic !== normalized) ||
          terminologySelection?.status === "MODEL_DISAGREEMENT" ||
          (match.terminology_selection?.status === "NEEDS_HUMAN_TERMINOLOGY_REVIEW" &&
            (!literalAliasGrounded || match.terminology_selection?.evidence_kind === "dense_reranker_disagree"))),
        reason: normalized
          ? "Expense wording was mapped as a terminology suggestion only; policy coverage remains unassessed."
          : "No exact catalog alias was verified; lexical candidates are discovery hints and require confirmation.",
        evidence: bill ? [evidence(bill, "expense_description", match.source_phrase)] : [],
      });
      const mapping = output.expense_mappings.at(-1);
      const uncertain = !mapping.normalized_category || mapping.mapping_conflict;
      output.expense_assessments.push({
        expense_id: `EXP-${String(output.expense_assessments.length + 1).padStart(3, "0")}`,
        original_description: match.source_phrase,
        normalized_category: mapping.normalized_category,
        billed_amount_paise: null, // No verified item amount was supplied by the matcher.
        assessment: uncertain ? "NEEDS_CLARIFICATION" : "REQUIRES_PROFESSIONAL_REVIEW",
        policy_reference: { uin: null, clause: null, page: null, source_url: null },
        matching: {
          method: mapping.match_method,
          review_status: mapping.review_status,
          candidates: mapping.catalog_candidates,
          sie_candidate: mapping.sie_candidate,
          sie_raw_score: mapping.sie_score,
          score_kind: mapping.score_kind,
          conflict: mapping.mapping_conflict,
        },
        evidence: mapping.evidence,
        reason: uncertain
          ? "The expense description is ambiguous or retrieval methods disagree; coverage has not been evaluated."
          : "Expense terminology is identified, but the applicable policy conditions and verified item amount remain unknown.",
        next_action: uncertain
          ? "Confirm this bill line against the original invoice and resolve the category with a human reviewer."
          : "Verify the item amount, exact policy schedule and applicable wording before assessing admissibility.",
      });
    }
    const conflict = output.expense_mappings.some((m) => !m.normalized_category || m.mapping_conflict);
    output.status = conflict ? "needs_human_mapping" : "ready_for_human_review";
    output.outgoing_message = "The bill categories are suggestions. Please confirm each category against the photographed bill; no coverage decision was made.";
    output.rule_results.push({
      rule_id: "EXPENSE-CATALOG-REVIEW-01",
      status: conflict ? "review_required" : "matched",
      explanation: "The source-attributed catalog identifies terminology only. Every category requires claimant confirmation; a conflicting SIE suggestion remains visible and no coverage decision is made.",
      evidence: output.expense_mappings.flatMap((m) => [...m.evidence, ...m.catalog_candidates.flatMap((c) => c.source_evidence)]),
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
    // The recipient-specific insurer query must not be a copy of the
    // claimant-facing status message. Both require their own Qwen guard
    // receipt and human approval; neither is ever sent automatically.
    output.query_draft = output.status === "review_query_draft"
      ? "Namaste insurer claims team, invoice aur prior settlement ke beech ₹" + rupees + " ka difference hai. Kripya item-wise deductions, adjustments aur pending amount ka source-backed breakup share karein. Yeh galat denial ka aarop nahi hai."
      : null;
    output.outgoing_message = output.status === "review_query_draft"
      ? "Aapke bill aur settlement mein ₹" + rupees + " ka unexplained difference review ke liye flag hua hai. Insurer ke liye alag neutral query draft taiyar hai; aapki approval ke bina kuch submit nahi kiya jayega."
      : "The amounts need manual review because a matching bill and settlement could not be established.";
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

module.exports = { evaluateWorkflow, amountPaise, normalizeExpensePhrase, getExpenseCandidates, stripInvoiceFraming, expenseCatalog };
