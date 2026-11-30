"use strict";

const { parseBillText, moneyToPaise } = require("./document-intelligence");

function buildBillReview({ documentId, documentSha256, text, model = null, extractedAt = new Date().toISOString() }) {
  const pageTexts = String(text || "").split(/\f|\n---\s*page\s+\d+\s*---\n/i);
  const pages = pageTexts.map((page, index) => ({
    page_number: index + 1,
    text: page,
    extraction_method: model ? "hosted_ocr" : "uploaded_text",
    confidence: null,
  }));
  const parsed = parseBillText({ id: documentId, sha256: documentSha256, pages });
  const lines = pageTexts.flatMap((page) => page.split(/\r?\n/));
  const items = parsed.items.map((item) => ({
    id: item.id,
    source: { ...item.source, quote: item.source.quote || lines[item.source.line - 1] || "" },
    extracted: {
      description: item.description,
      quantity: item.quantity || null,
      unit_price_paise: item.unit_price_paise || null,
      discount_paise: item.discount_paise || null,
      tax_paise: item.tax_paise || null,
      reported_total_paise: item.reported_total_paise,
      calculated_total_paise: item.calculated_total_paise || null,
      discrepancy_paise: item.discrepancy_paise || null,
    },
    confidence: item.confidence ?? null,
    review_required: true,
    review_status: "PENDING_CLAIMANT_REVIEW",
    claimant_review: null,
    claimant_review_history: [],
  }));
  return {
    source_document_id: documentId,
    source_sha256: documentSha256,
    extraction_model: model,
    extracted_at: extractedAt,
    source_text_sha256: require("node:crypto").createHash("sha256").update(String(text || ""), "utf8").digest("hex"),
    items,
    totals_paise: parsed.totals,
    uncertain_totals: parsed.uncertain_totals || [],
    extraction_reconciliation: parsed.reconciliation,
    reviewed_reconciliation: null,
    status: items.length ? "CLAIMANT_REVIEW_REQUIRED" : "NO_STRUCTURED_ITEMS_REVIEW_REQUIRED",
    review_required: true,
    errors: parsed.reconciliation.errors,
  };
}

function applyBillReview(review, decisions, { now = () => new Date().toISOString(), safeText = (x) => String(x).trim(), actorId = "synthetic-local-demo" } = {}) {
  if (!review || !Array.isArray(review.items) || !Array.isArray(decisions) || !decisions.length || decisions.length > review.items.length)
    throw Object.assign(new Error("Provide one or more valid bill-line reviews."), { code: "INVALID_BILL_REVIEW" });
  const itemById = new Map(review.items.map((item) => [item.id, item]));
  const seen = new Set();
  const prepared = decisions.map((decision) => {
    if (!decision || typeof decision.item_id !== "string" || seen.has(decision.item_id) || !itemById.has(decision.item_id))
      throw Object.assign(new Error("A bill-line reference is invalid or duplicated."), { code: "INVALID_BILL_LINE_REFERENCE" });
    seen.add(decision.item_id);
    if (!["confirm", "correct"].includes(decision.action))
      throw Object.assign(new Error("Choose confirm or correct for each bill line."), { code: "INVALID_BILL_LINE_ACTION" });
    if (decision.action === "confirm") return { item: itemById.get(decision.item_id), action: "confirm" };
    const description = safeText(decision.description || "").slice(0, 300);
    if (!description || description.length < 1 || typeof decision.total_rupees !== "string")
      throw Object.assign(new Error("A corrected bill line needs a description and amount."), { code: "INVALID_BILL_LINE_CORRECTION" });
    let amount;
    try { amount = moneyToPaise(decision.total_rupees); }
    catch { throw Object.assign(new Error("Enter a valid amount with up to two decimal places."), { code: "INVALID_BILL_LINE_AMOUNT" }); }
    return { item: itemById.get(decision.item_id), action: "correct", description, amount: amount.toString() };
  });

  for (const row of prepared) {
    const values = row.action === "confirm"
      ? { ...row.item.extracted }
      : { ...row.item.extracted, description: row.description, reported_total_paise: row.amount };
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
    row.item.review_status = row.action === "confirm" ? "CLAIMANT_CONFIRMED" : "CLAIMANT_CORRECTED";
  }

  const allReviewed = review.items.every((item) => item.claimant_review);
  const reviewedSum = allReviewed ? review.items.reduce((sum, item) => sum + BigInt(item.claimant_review.values.reported_total_paise), 0n) : null;
  const stated = review.totals_paise.grand_total ?? review.totals_paise.total_amount ?? review.totals_paise.bill_total ?? null;
  const discrepancy = reviewedSum == null || stated == null ? null : (BigInt(stated) - reviewedSum).toString();
  let status = "CLAIMANT_REVIEW_PENDING";
  if (allReviewed) {
    if (stated == null) status = "STATED_TOTAL_REVIEW_REQUIRED";
    else status = discrepancy === "0" ? "RECONCILED_AFTER_CLAIMANT_REVIEW" : "DISCREPANCY_HOLD";
  }
  review.reviewed_reconciliation = {
    item_sum_paise: reviewedSum?.toString() ?? null,
    stated_total_paise: stated,
    discrepancy_paise: discrepancy,
    status,
    all_items_reviewed: allReviewed,
    original_extraction_status: review.extraction_reconciliation.status,
  };
  review.status = status;
  review.review_required = status !== "RECONCILED_AFTER_CLAIMANT_REVIEW";
  return review;
}

module.exports = { applyBillReview, buildBillReview };
