// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const { parseBillText } = require("./document-intelligence");
const { quantityMilli, exactPaise } = require("./ocr-verification");
const { FIELD_STATUS, fieldStatusFor } = require("./ocr-source-preview");

function buildBillReview({ documentId, documentSha256, text, model = null, extractedAt = new Date().toISOString(), analysis = null }) {
  const pageTexts = String(text || "").split(/\f|\n---\s*page\s+\d+\s*---\n/i);
  const pages = pageTexts.map((page, index) => ({
    page_number: index + 1,
    text: page,
    extraction_method: model ? "hosted_ocr" : "uploaded_text",
    confidence: null,
  }));
  const parsed = parseBillText({ id: documentId, sha256: documentSha256, pages });
  const lines = pageTexts.flatMap((page) => page.split(/\r?\n/));
  const layoutItems = analysis?.structured_proposal?.line_items;
  // The unified layout result is authoritative about detected candidates,
  // including an empty result. Never backfill it with a different parser.
  const sourceItems = Array.isArray(layoutItems) ? layoutItems : parsed.items;
  const items = sourceItems.map((item) => {
    // One derivation for both views, so the row-level arithmetic status and the
    // documented field vocabulary can never contradict each other.
    const arithmeticStatus = item.verification_status ||
      (item.discrepancy_paise === "0" ? "ARITHMETIC_CONSISTENT" : "INSUFFICIENT_INFORMATION");
    return {
    id: item.id,
    source: { ...item.source, quote: item.source.quote || lines[item.source.line - 1] || "" },
    extracted: {
      description: item.description,
      quantity: item.quantity || null,
      unit_price_paise: item.unit_price_paise || null,
      raw_values: item.raw_values || null,
      source_digit_normalization: item.source_digit_normalization || null,
      discount_paise: item.discount_paise || null,
      tax_paise: item.tax_paise || null,
      reported_total_paise: item.reported_total_paise,
      calculated_total_paise: item.calculated_total_paise || null,
      discrepancy_paise: item.discrepancy_paise || null,
    },
    confidence: item.confidence ?? null,
    field_verification: {
      description: "SOURCE_VERIFICATION_REQUIRED",
      quantity: item.quantity == null ? "UNRESOLVED" : "SOURCE_VERIFICATION_REQUIRED",
      unit_price_paise: item.unit_price_paise == null ? "UNRESOLVED" : "SOURCE_VERIFICATION_REQUIRED",
      discount_paise: item.discount_paise == null ? "UNRESOLVED" : "SOURCE_VERIFICATION_REQUIRED",
      tax_paise: item.tax_paise == null ? "UNRESOLVED" : "SOURCE_VERIFICATION_REQUIRED",
      reported_total_paise: item.reported_total_paise == null ? "UNRESOLVED" : "SOURCE_VERIFICATION_REQUIRED",
      arithmetic: arithmeticStatus,
    },
    // Documented vocabulary, never a fabricated certainty score. Only an
    // explicit review action recorded below may produce a human status.
    field_status: {
      description: fieldStatusFor({ value: item.description,
        quoted: Boolean(item.source?.quote),
        arithmeticConsistent: item.discrepancy_paise === "0" }),
      reported_total_paise: fieldStatusFor({ value: item.reported_total_paise,
        quoted: Boolean(item.source?.quote),
        conflict: (item.errors || []).includes("LINE_ARITHMETIC_DISCREPANCY"),
        arithmeticConsistent: item.discrepancy_paise === "0" }),
      arithmetic: arithmeticStatus === "ARITHMETIC_CONSISTENT"
        ? FIELD_STATUS.ARITHMETIC_CONSISTENT : FIELD_STATUS.MANUAL_REVIEW_REQUIRED,
    },
    verification_errors: item.errors || [],
    review_required: true,
    review_status: "PENDING_CLAIMANT_REVIEW",
    claimant_review: null,
    claimant_review_history: [],
  };
  });
  const totals_paise = { ...parsed.totals };
  const proposedTotals = analysis?.structured_proposal?.totals || [];
  const totalNames = { "GRAND TOTAL": "grand_total", "TOTAL AMOUNT": "total_amount",
    "BILL TOTAL": "bill_total", "NET AMOUNT": "net_amount", "AMOUNT PAYABLE": "amount_payable",
    "SUBTOTAL": "subtotal", "DISCOUNT": "discount", "TAX": "tax", "GST": "gst" };
  for (const total of proposedTotals) {
    const key = totalNames[total.normalized_label];
    if (key && total.normalization_method === "EXACT" &&
        !total.source_digit_normalization && total.amount_paise != null &&
        totals_paise[key] == null) totals_paise[key] = total.amount_paise;
  }
  const normalization_candidates = proposedTotals.filter(total =>
    total.normalization_method !== "EXACT" || Boolean(total.source_digit_normalization));
  const verification = analysis?.validation || null;
  return {
    source_document_id: documentId,
    source_sha256: documentSha256,
    source_page_count: Number.isInteger(analysis?.document?.page_count) &&
      analysis.document.page_count > 0 ? analysis.document.page_count : pages.length,
    extraction_model: model,
    extracted_at: extractedAt,
    source_text_sha256: require("node:crypto").createHash("sha256").update(String(text || ""), "utf8").digest("hex"),
    // Independent of the insurance-domain review revision. The source hash
    // binds an optimistic review write to exactly one OCR extraction.
    review_revision: 0,
    items,
    totals_paise,
    sie_financial_summaries: analysis?.structured_proposal?.sie_financial_summaries || [],
    sie_section_subtotals: analysis?.structured_proposal?.sie_section_subtotals || [],
    sie_charge_reconciliation: analysis?.structured_proposal?.sie_charge_reconciliation || null,
    sie_settlement_reconciliation: analysis?.structured_proposal?.sie_settlement_reconciliation || null,
    normalization_candidates,
    unresolved_rows: analysis?.structured_proposal?.unresolved_rows || [],
    quality_hold: analysis?.quality_hold || null,
    page_count_check: analysis?.page_count_check || null,
    total_claimant_review: null,
    total_claimant_review_history: [],
    verification,
    grand_total_verification: {
      status: fieldStatusFor({ value: totals_paise.grand_total ?? null,
        quoted: Boolean(analysis?.structured_proposal?.grand_total?.source?.quote),
        rescanRequired: analysis?.quality_hold?.status === "RESCAN_REQUIRED",
        labelNormalized: (analysis?.structured_proposal?.totals || []).some((t) =>
          t.normalized_label === "GRAND TOTAL" && t.normalization_method !== "EXACT") }),
      source_page: analysis?.structured_proposal?.grand_total?.source?.page ?? null,
      source_quote: analysis?.structured_proposal?.grand_total?.source?.quote ?? null,
      alternatives: [],
    },
    uncertain_totals: parsed.uncertain_totals || [],
    extraction_reconciliation: verification ? {
      ...parsed.reconciliation,
      item_sum_paise: verification.item_sum_paise,
      stated_total_paise: totals_paise.grand_total ?? totals_paise.total_amount ??
        totals_paise.bill_total ?? totals_paise.net_amount ?? totals_paise.amount_payable ?? null,
      discrepancy_paise: verification.discrepancy_paise,
      source_status: "SOURCE_VERIFICATION_REQUIRED",
      arithmetic_status: verification.arithmetic_status
    } : parsed.reconciliation,
    reviewed_reconciliation: null,
    status: items.length ? "CLAIMANT_REVIEW_REQUIRED" : "NO_STRUCTURED_ITEMS_REVIEW_REQUIRED",
    review_required: true,
    errors: parsed.reconciliation.errors,
  };
}

function verifyReviewedLine(values) {
  try {
    const qty = quantityMilli(values.quantity);
    const unit = values.unit_price_paise, discount = values.discount_paise,
      tax = values.tax_paise, total = values.reported_total_paise;
    if (qty == null || [unit, discount, tax, total].some(x => x == null || !/^\d+$/.test(String(x))))
      return { status: "INCOMPLETE_LINE_FIELDS", calculated_total_paise: null, difference_paise: null };
    const grossThousandths = BigInt(qty) * BigInt(unit);
    if (grossThousandths % 1000n !== 0n)
      return { status: "FRACTIONAL_PAISE_REVIEW_REQUIRED", calculated_total_paise: null, difference_paise: null };
    const expected = grossThousandths / 1000n - BigInt(discount) + BigInt(tax);
    const difference = BigInt(total) - expected;
    return { status: difference === 0n ? "ARITHMETIC_CONSISTENT" : "LINE_ARITHMETIC_DISCREPANCY",
      calculated_total_paise: expected.toString(), difference_paise: difference.toString() };
  } catch {
    return { status: "INVALID_LINE_FIELDS", calculated_total_paise: null, difference_paise: null };
  }
}

function refreshBillReview({ previousReview = null, documentId, documentSha256,
  text, model = null, extractedAt = new Date().toISOString(), analysis = null }) {
  const textHash = require("node:crypto").createHash("sha256")
    .update(String(text || ""), "utf8").digest("hex");
  if (previousReview?.source_sha256 === documentSha256 &&
      previousReview.source_text_sha256 === textHash) return previousReview;
  const latest = buildBillReview({ documentId, documentSha256, text, model,
    extractedAt, analysis });
  if (previousReview && previousReview.source_sha256 === documentSha256) {
    latest.reextraction = {
      code: "OCR_TEXT_CHANGED_PREVIOUS_REVIEW_NOT_APPLIED",
      prior_source_text_sha256: previousReview.source_text_sha256 || null,
      current_source_text_sha256: textHash,
      previous_human_review_present: Boolean(
        previousReview.items?.some(item => item.claimant_review) ||
        previousReview.total_claimant_review),
      review_status: "FRESH_SOURCE_REVIEW_REQUIRED"
    };
    latest.review_required = true;
  }
  return latest;
}

function applyBillReview(review, decisions, { now = () => new Date().toISOString(),
  safeText = (x) => String(x).trim(), actorId = "synthetic-local-demo",
  totalDecision = null, newItems = [] } = {}) {
  if (!review || !Array.isArray(review.items) || !Array.isArray(decisions) ||
      !Array.isArray(newItems) || newItems.length > 20 ||
      review.items.length + newItems.length > 500 ||
      decisions.length > review.items.length ||
      (!decisions.length && !totalDecision && !newItems.length))
    throw Object.assign(new Error("Provide one or more valid bill-line reviews."), { code: "INVALID_BILL_REVIEW" });
  let preparedTotal = null;
  if (totalDecision) {
    const index = totalDecision.candidate_index;
    const candidate = review.normalization_candidates?.[index];
    if (!Number.isInteger(index) || index < 0 || !candidate ||
        !["GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL", "NET AMOUNT", "AMOUNT PAYABLE"].includes(candidate.normalized_label) ||
        candidate.source?.document_sha256 !== review.source_sha256 ||
        !["confirm", "correct"].includes(totalDecision.action))
      throw Object.assign(Error("Invalid source-linked total review."), { code: "INVALID_TOTAL_REVIEW" });
    let amount = candidate.amount_paise;
    if (totalDecision.action === "correct") {
      if (typeof totalDecision.total_rupees !== "string")
        throw Object.assign(Error("Corrected total amount required."), { code: "INVALID_TOTAL_AMOUNT" });
      try { amount = exactPaise(totalDecision.total_rupees); }
      catch { throw Object.assign(Error("Corrected total amount invalid."), { code: "INVALID_TOTAL_AMOUNT" }); }
    }
    if (amount == null || !/^\d+$/.test(String(amount)))
      throw Object.assign(Error("Total amount unresolved."), { code: "INVALID_TOTAL_AMOUNT" });
    preparedTotal = { action: totalDecision.action, candidate_index: index,
      amount_paise: String(amount), source: structuredClone(candidate.source),
      original_raw_label: candidate.raw_label, original_raw_amount: candidate.raw_amount,
      original_extracted_paise: candidate.amount_paise ?? null };
  }
  const itemById = new Map(review.items.map((item) => [item.id, item]));
  const seen = new Set();
  const prepared = decisions.map((decision) => {
    if (!decision || typeof decision.item_id !== "string" || seen.has(decision.item_id) || !itemById.has(decision.item_id))
      throw Object.assign(new Error("A bill-line reference is invalid or duplicated."), { code: "INVALID_BILL_LINE_REFERENCE" });
    seen.add(decision.item_id);
    if (!["confirm", "correct", "reject"].includes(decision.action))
      throw Object.assign(new Error("Choose confirm, correct or reject for each bill line."), { code: "INVALID_BILL_LINE_ACTION" });
    // A row the claimant says was never on the bill is recorded, not deleted:
    // the extracted values and the rejection both stay in the history.
    if (decision.action === "reject")
      return { item: itemById.get(decision.item_id), action: "reject" };
    if (decision.action === "confirm") {
      const item = itemById.get(decision.item_id);
      const currentTotal = item.source?.source_reference_mode ?
        item.claimant_review?.values?.reported_total_paise :
        item.extracted.reported_total_paise;
      if (currentTotal == null ||
          !/^-?\d+$/.test(String(currentTotal)))
        throw Object.assign(new Error("Unresolved line amount must be corrected before confirmation."), {
          code: "UNRESOLVED_BILL_LINE_AMOUNT"
        });
      return { item, action: "confirm" };
    }
    const description = safeText(decision.description || "").slice(0, 300);
    if (!description || description.length < 1 || typeof decision.total_rupees !== "string")
      throw Object.assign(new Error("A corrected bill line needs a description and amount."), { code: "INVALID_BILL_LINE_CORRECTION" });
    let amount;
    try { amount = BigInt(exactPaise(decision.total_rupees)); }
    catch { throw Object.assign(new Error("Enter a valid amount with up to two decimal places."), { code: "INVALID_BILL_LINE_AMOUNT" }); }
    const overrides = {};
    if (Object.hasOwn(decision, "quantity")) {
      if (typeof decision.quantity !== "string")
        throw Object.assign(Error("Invalid quantity."), { code: "INVALID_BILL_LINE_QUANTITY" });
      try { quantityMilli(decision.quantity); if (!decision.quantity) throw Error("empty"); }
      catch { throw Object.assign(Error("Invalid quantity."), { code: "INVALID_BILL_LINE_QUANTITY" }); }
      overrides.quantity = decision.quantity;
    }
    for (const [incoming, target] of Object.entries({
      unit_price_rupees: "unit_price_paise", discount_rupees: "discount_paise",
      tax_rupees: "tax_paise"
    })) {
      if (!Object.hasOwn(decision, incoming)) continue;
      if (typeof decision[incoming] !== "string")
        throw Object.assign(Error("Invalid corrected financial field."), { code: "INVALID_BILL_LINE_AMOUNT" });
      try { overrides[target] = exactPaise(decision[incoming]); }
      catch { throw Object.assign(Error("Invalid corrected financial field."), { code: "INVALID_BILL_LINE_AMOUNT" }); }
    }
    return { item: itemById.get(decision.item_id), action: "correct",
      description, amount: amount.toString(), overrides };
  });

  // These are claimant-attested lines read from the original bill image,
  // NEVER retroactively represented as words extracted by OCR. Full validation
  // happens before any mutation or history update.
  const preparedNew = newItems.map(line => {
    const invalid = () => Object.assign(Error("Source-linked claimant bill line invalid."),
      { code: "INVALID_MANUAL_BILL_LINE" });
    if (!line || typeof line !== "object" ||
        line.source_image_checked !== true ||
        !Number.isInteger(line.source_page) || line.source_page < 1 ||
        line.source_page > (review.source_page_count || 1) ||
        typeof line.description !== "string" || line.description.length > 300)
      throw invalid();
    const description = safeText(line.description);
    if (!description || description.length > 300)
      throw invalid();
    if (typeof line.quantity !== "string") throw invalid();
    try { if (quantityMilli(line.quantity) === null) throw Error("empty quantity"); }
    catch { throw invalid(); }
    const amounts = {};
    for (const [input, target] of Object.entries({
      unit_price_rupees: "unit_price_paise", discount_rupees: "discount_paise",
      tax_rupees: "tax_paise", total_rupees: "reported_total_paise"
    })) {
      if (typeof line[input] !== "string") throw invalid();
      try {
        const value = exactPaise(line[input]);
        if (value === null) throw Error("missing amount");
        amounts[target] = value;
      } catch { throw invalid(); }
    }
    return { description, quantity: line.quantity,
      source_page: line.source_page, amounts };
  });
  // Validation above is atomic: no history or value has changed yet.
  if (preparedTotal) {
    if (review.total_claimant_review) {
      review.total_claimant_review_history ||= [];
      review.total_claimant_review_history.push(structuredClone(review.total_claimant_review));
    }
    review.total_claimant_review = { ...preparedTotal, actor_id: actorId,
      reviewed_at: now(), original_values_unchanged: true,
      source_verified_by_claimant_only: true };
  }
  for (const row of prepared) {
    const existingValues = row.item.claimant_review?.values || row.item.extracted;
    if (row.action === "reject") {
      if (row.item.claimant_review) {
        row.item.claimant_review_history ||= [];
        row.item.claimant_review_history.push(structuredClone(row.item.claimant_review));
      }
      row.item.claimant_review = { action: "reject", rejected: true,
        values: { ...existingValues }, original_values_unchanged: true,
        reviewed_at: now(), actor_id: actorId };
      row.item.review_status = "CLAIMANT_REJECTED_ROW";
      row.item.field_verification ||= {};
      for (const key of Object.keys(row.item.field_verification))
        row.item.field_verification[key] = "CLAIMANT_REJECTED_ROW";
      row.item.reviewed_line_verification = { status: "ROW_REJECTED_BY_CLAIMANT",
        calculated_total_paise: null, difference_paise: null };
      continue;
    }
    const values = row.action === "confirm"
      ? { ...(row.item.source?.source_reference_mode ?
          row.item.claimant_review?.values : row.item.extracted) }
      : { ...existingValues, ...row.overrides,
        description: row.description, reported_total_paise: row.amount };
    // A later review must never erase an earlier attributed correction.
    // Prepare/validate every decision before any history is appended.
    if (row.item.claimant_review) {
      row.item.claimant_review_history ||= [];
      row.item.claimant_review_history.push(structuredClone(row.item.claimant_review));
    }
    row.item.claimant_review = {
      action: row.action,
      values,
      original_values_unchanged: true,
      reviewed_at: now(),
      actor_id: actorId,
    };
    row.item.review_status = row.item.source?.source_reference_mode ?
      "CLAIMANT_ADDED_SOURCE_UNVERIFIED" :
      row.action === "confirm" ? "CLAIMANT_CONFIRMED" : "CLAIMANT_CORRECTED";
    row.item.field_verification ||= {};
    row.item.field_verification.description = row.item.source?.source_reference_mode ?
      "CLAIMANT_ENTERED_NOT_SOURCE_VERIFIED" :
      row.action === "confirm" ? "CLAIMANT_CONFIRMED" : "CLAIMANT_CORRECTED";
    row.item.field_verification.reported_total_paise = row.item.source?.source_reference_mode ?
      "CLAIMANT_ENTERED_NOT_SOURCE_VERIFIED" :
      row.action === "confirm" ? "CLAIMANT_CONFIRMED" : "CLAIMANT_CORRECTED";
    for (const key of ["quantity", "unit_price_paise", "discount_paise", "tax_paise"]) {
      row.item.field_verification[key] = values[key] == null ? "UNRESOLVED" :
        row.item.source?.source_reference_mode ? "CLAIMANT_ENTERED_NOT_SOURCE_VERIFIED" :
        row.action === "confirm" ? "CLAIMANT_CONFIRMED" :
        Object.hasOwn(row.overrides || {}, key) ? "CLAIMANT_CORRECTED" : "CLAIMANT_CONFIRMED";
    }
    row.item.reviewed_line_verification = verifyReviewedLine(values);
  }

  for (const sourceLine of preparedNew) {
    const values = { description: sourceLine.description,
      quantity: sourceLine.quantity,
      ...sourceLine.amounts };
    const verification = verifyReviewedLine(values);
    const manual = {
      id: String(review.source_document_id) + "-claimant-" +
        require("node:crypto").randomUUID(),
      source: { document_id: review.source_document_id,
        document_sha256: review.source_sha256,
        page: sourceLine.source_page, ocr_page: null, physical_page: null,
        line: null,
        quote: "[Claimant-entered from original image: no verified OCR quote]",
        source_reference_mode: "CLAIMANT_ATTESTED_PAGE_NOT_INDEPENDENTLY_VERIFIED" },
      extracted: { description: null, quantity: null,
        unit_price_paise: null, discount_paise: null, tax_paise: null,
        reported_total_paise: null, calculated_total_paise: null,
        raw_values: null, discrepancy_paise: null },
      confidence: null,
      field_verification: Object.fromEntries([
        "description","quantity","unit_price_paise","discount_paise",
        "tax_paise","reported_total_paise"
      ].map(field => [field,"CLAIMANT_ENTERED_NOT_SOURCE_VERIFIED"])),
      reviewed_line_verification: verification,
      verification_errors: verification.status === "ARITHMETIC_CONSISTENT" ?
        [] : [verification.status],
      review_required: true,
      review_status: "CLAIMANT_ADDED_SOURCE_UNVERIFIED",
      claimant_review: {
        action: "add", values, reviewed_at: now(), actor_id: actorId,
        original_values_unchanged: true,
        source_image_checked_claimant_attestation: true
      },
      claimant_review_history: []
    };
    review.items.push(manual);
  }

  const allReviewed = review.items.every((item) => item.claimant_review);
  // Rejected rows are excluded from the claimant-reviewed sum; they are never
  // silently removed from the stored extraction.
  const retained = review.items.filter((item) =>
    item.claimant_review && item.claimant_review.action !== "reject");
  // A row is rejected only by an explicit recorded rejection. Rows still
  // awaiting a decision are neither retained nor rejected.
  const rejectedCount = review.items.filter((item) =>
    item.claimant_review?.action === "reject").length;
  const reviewedSum = allReviewed
    ? retained.reduce((sum, item) => sum + BigInt(item.claimant_review.values.reported_total_paise), 0n)
    : null;
  const stated = review.total_claimant_review?.amount_paise ??
    review.totals_paise.grand_total ?? review.totals_paise.total_amount ??
    review.totals_paise.bill_total ?? review.totals_paise.net_amount ??
    review.totals_paise.amount_payable ?? null;
  const discrepancy = reviewedSum == null || stated == null ? null : (BigInt(stated) - reviewedSum).toString();
  let status = "CLAIMANT_REVIEW_PENDING";
  const rowIssues = retained.filter(item =>
    item.claimant_review &&
    (item.reviewed_line_verification || verifyReviewedLine(item.claimant_review.values)).status !== "ARITHMETIC_CONSISTENT");
  const sourceIssues = Boolean(review.quality_hold?.status === "RESCAN_REQUIRED" ||
    review.page_count_check?.status === "PAGE_COUNT_REVIEW_REQUIRED" ||
    (review.verification?.errors || []).length ||
    review.items.some(item => item.extracted?.source_digit_normalization &&
      Object.keys(item.extracted.source_digit_normalization).length > 0) ||
    review.items.some(item => (item.verification_errors || [])
      .includes("POTENTIAL_DUPLICATE_ROW")) ||
    review.items.some(item => Boolean(item.source?.source_reference_mode)) ||
    (review.unresolved_rows || []).length ||
    (review.normalization_candidates || []).some(candidate =>
      ["GRAND TOTAL","TOTAL AMOUNT","BILL TOTAL","NET AMOUNT","AMOUNT PAYABLE"]
        .includes(candidate.normalized_label) && !review.total_claimant_review));
  if (allReviewed) {
    if (!review.items.length) status = "NO_STRUCTURED_ITEMS_REVIEW_REQUIRED";
    else if (!retained.length) status = "NO_RETAINED_LINE_ITEMS_REVIEW_REQUIRED";
    else if (stated == null) status = "STATED_TOTAL_REVIEW_REQUIRED";
    else if (discrepancy !== "0") status = "DISCREPANCY_HOLD";
    else if (rowIssues.length) status = "LINE_FIELDS_REVIEW_REQUIRED";
    else if (sourceIssues) status = "SOURCE_REVIEW_REQUIRED";
    else status = "RECONCILED_AFTER_CLAIMANT_REVIEW";
  }
  review.reviewed_reconciliation = {
    item_sum_paise: reviewedSum?.toString() ?? null,
    stated_total_paise: stated,
    discrepancy_paise: discrepancy,
    status,
    all_items_reviewed: allReviewed,
    rejected_row_count: rejectedCount,
    original_extraction_status: review.extraction_reconciliation.status,
    unresolved_row_count: (review.unresolved_rows || []).length,
    normalized_total_confirmed: Boolean(review.total_claimant_review),
    line_arithmetic_issues: rowIssues.map(item => item.id),
    source_checks_pending: sourceIssues,
    claimant_confirmed_not_independently_verified: true,
  };
  review.status = status;
  review.review_required = status !== "RECONCILED_AFTER_CLAIMANT_REVIEW";
  review.review_revision = (Number.isSafeInteger(review.review_revision) ?
    review.review_revision : 0) + 1;
  return review;
}

module.exports = { applyBillReview, buildBillReview, refreshBillReview };
