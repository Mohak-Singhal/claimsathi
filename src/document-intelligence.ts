// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const crypto = require("node:crypto");

const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png", "image/tiff"]);

function sha256(buffer) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError("Document bytes must be a Buffer");
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function validateDocument({ buffer, mimeType }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new Error("Document is empty");
  if (buffer.length > MAX_DOCUMENT_BYTES) throw new Error("Document exceeds 20 MiB limit");
  if (!ALLOWED_MIME_TYPES.has(mimeType)) throw new Error("Unsupported document type");
  if (mimeType === "application/pdf" && buffer.subarray(0, 5).toString() !== "%PDF-")
    throw new Error("PDF signature does not match declared type");
  if (mimeType === "image/png" && buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
    throw new Error("PNG signature does not match declared type");
  if (mimeType === "image/jpeg" && !(buffer[0] === 0xff && buffer[1] === 0xd8))
    throw new Error("JPEG signature does not match declared type");
  if (mimeType === "image/tiff" && !["49492a00", "4d4d002a"].includes(buffer.subarray(0, 4).toString("hex")))
    throw new Error("TIFF signature does not match declared type");
  return { sha256: sha256(buffer), byte_length: buffer.length, mime_type: mimeType };
}

// A conservative pixel-dimension preflight: low-resolution images must be
// recaptured or manually reviewed, not enlarged and silently inferred.
function inspectImageQuality(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError("Raster input must be a Buffer");
  let width = null, height = null;
  if (mimeType === "image/png" && buffer.length >= 24 &&
      buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") {
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else if (mimeType === "image/jpeg" && buffer.length > 12 &&
      buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset++] !== 0xff) break;
      while (buffer[offset] === 0xff) offset++;
      const marker = buffer[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buffer.length) break;
      const segmentLength = buffer.readUInt16BE(offset);
      if (segmentLength < 2 || offset + segmentLength > buffer.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        if (segmentLength < 7) break;
        height = buffer.readUInt16BE(offset + 3);
        width = buffer.readUInt16BE(offset + 5);
        break;
      }
      offset += segmentLength;
    }
  }
  if (!width || !height) return { status: "UNASSESSED", reason: "dimensions_unknown" };
  const rescan = Math.min(width, height) < 150 || Math.max(width, height) < 600;
  return { status: rescan ? "RESCAN_REQUIRED" : "DIMENSION_SCREEN_PASSED",
    reason: rescan ? "pixel_dimensions_below_minimum_for_untrusted_OCR" : "dimensions_only_not_OCR_quality_certification",
    width, height };
}

function moneyToPaise(value) {
  const text = String(value).replace(/[₹\s]/g, "");
  if (!/^(?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?$/.test(text))
    throw new Error(`Invalid rupee amount: ${value}`);
  const [whole, fraction = ""] = text.replace(/,/g, "").split(".");
  return BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
}

function paiseToString(value) {
  const n = BigInt(value);
  const sign = n < 0n ? "-" : "";
  const abs = n < 0n ? -n : n;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}

// Intake adapter contract: callers provide extracted text and optional OCR/page
// metadata. This keeps extraction engine choice explicit and makes tests offline.
function buildDocumentRecord({ id, filename, mimeType, buffer, pages, extraction }) {
  const validated = validateDocument({ buffer, mimeType });
  if (!Array.isArray(pages) || pages.length === 0) throw new Error("At least one page is required");
  const pageRecords = pages.map((page, i) => ({
    page_number: i + 1,
    text: String(page.text || ""),
    markdown: typeof page.markdown === "string" ? page.markdown : String(page.text || ""),
    // OCR page ordinals are not proof of a physical PDF page. Only a native
    // page mapping or provider-supplied physical page number may set this.
    physical_page: Number.isInteger(page.physical_page) && page.physical_page > 0 ? page.physical_page : null,
    source_sha256: page.source_sha256 || validated.sha256,
    model: typeof page.model === "string" ? page.model : null,
    usage: page.usage && typeof page.usage === "object" ? page.usage : null,
    quote: page.quote && typeof page.quote === "object" ? page.quote : null,
    raster_sha256: typeof page.raster_sha256 === "string" ? page.raster_sha256 : null,
    raster_profile: page.raster_profile || null,
    raster_width_px: Number.isInteger(page.raster_width_px) ? page.raster_width_px : null,
    raster_height_px: Number.isInteger(page.raster_height_px) ? page.raster_height_px : null,
    source_text_candidate: typeof page.unresolved_native_text_candidate === "string" ?
      page.unresolved_native_text_candidate : null,
    alternate_ocr_candidate: page.alternate_ocr_candidate || null,
    candidate_conflict: page.candidate_conflict === true,
    rotation_degrees: Number.isFinite(page.rotation_degrees) ? ((page.rotation_degrees % 360) + 360) % 360 : null,
    source_width: page.source_width ?? null, source_height: page.source_height ?? null,
    coordinate_origin: page.coordinate_origin ?? null, coordinate_units: page.coordinate_units ?? null,
    bbox_format: page.bbox_format ?? null, exif_orientation: page.exif_orientation ?? null,
    pdf_raster_already_rotated: page.pdf_raster_already_rotated === true,
    pdf_rotation_degrees: page.pdf_rotation_degrees ?? null,
    extraction_method: page.extraction_method || (mimeType === "application/pdf" ? "pdf_text" : "ocr"),
    confidence: Number.isFinite(page.confidence) ? Math.max(0, Math.min(1, page.confidence)) : null,
    blocks: (page.blocks || []).map((block) => ({
      text: String(block.text || ""),
      confidence: Number.isFinite(block.confidence) ? Math.max(0, Math.min(1, block.confidence)) : null,
      bbox: block.bbox || null,
      bbox_format: block.bbox_format ?? null,
      units: block.units ?? null,
      origin: block.origin ?? null,
    })),
  }));
  return {
    id, filename: String(filename || "document"), ...validated,
    page_count: pageRecords.length,
    pages: pageRecords,
    extraction: { engine: extraction?.engine || "injected-adapter", version: extraction?.version || null },
    review_required: pageRecords.some((p) => p.confidence == null || p.confidence < 0.85 || !p.text.trim()),
  };
}

async function extractDocument({ id, filename, mimeType, buffer, provider, expectedPageCount }) {
  validateDocument({ buffer, mimeType });
  if (!provider) throw new Error("An explicit extraction provider is required");
  let result;
  if (mimeType === "application/pdf") {
    if (typeof provider.ocrPdf !== "function") throw new Error("PDF OCR adapter is unavailable");
    result = await provider.ocrPdf(buffer);
  } else {
    if (typeof provider.ocrImage !== "function") throw new Error("Image OCR adapter is unavailable");
    result = await provider.ocrImage(buffer, mimeType.split("/")[1]);
  }
  const rawText = typeof result.markdown === "string" && result.markdown.trim()
    ? result.markdown : String(result.text || "");
  const chunks = rawText.split(/\f|\n---\s*page\s+\d+\s*---\n/i).filter((x) => x.trim());
  const providerPages = Array.isArray(result.pages) && result.pages.length &&
    result.pages.length <= 8 && result.pages.every(p => p && typeof p === "object")
    ? result.pages : null;
  const pages = providerPages ? providerPages.map(page => ({
    text: String(page.text ?? page.markdown ?? ""),
    markdown: String(page.markdown ?? page.text ?? ""),
    extraction_method: "hosted_ocr", confidence: Number.isFinite(page.confidence) ?
      page.confidence : null,
    physical_page: Number.isInteger(page.physical_page) ? page.physical_page : null,
    rotation_degrees: Number.isFinite(page.rotation_degrees) ? page.rotation_degrees : null,
    source_width: page.source_width ?? null, source_height: page.source_height ?? null,
    coordinate_origin: page.coordinate_origin ?? null, coordinate_units: page.coordinate_units ?? null,
    bbox_format: page.bbox_format ?? null, exif_orientation: page.exif_orientation ?? null,
    pdf_raster_already_rotated: page.pdf_raster_already_rotated === true,
    pdf_rotation_degrees: page.pdf_rotation_degrees ?? null,
    blocks: Array.isArray(page.blocks) ? page.blocks.slice(0, 10000) : []
  })) : chunks.map(text => ({ text, markdown: text,
    extraction_method: "hosted_ocr", confidence: null, physical_page: null }));
  const document = buildDocumentRecord({ id, filename, mimeType, buffer, pages: pages.length ? pages : [{ text: "", confidence: null }], extraction: { engine: result.model || "hosted-ocr", version: null } });
  return { ...document, latency_ms: Number.isFinite(result.latency_ms) ? result.latency_ms : null,
    usage: result.usage || null, ocr_audit: result.ocr_audit || null, quality_hold: result.quality_hold || null,
    page_count_check: expectedPageCount == null ? null : detectMissingPages(expectedPageCount, document.page_count) };
}

// Conservative fields for validated born-digital PDF text. This returns only
// literal, label-anchored source values; it is not OCR and never repairs or
// infers a missing financial field. Callers must retain review status.
function parseNativePdfFields(text) {
  const lines = String(text || "").split(/\f|\r?\n/).map(line => line.trim()).filter(Boolean);
  const field = (labels) => {
    const re = new RegExp("^(?:" + labels + ")\\s*[:#-]\\s*(.+?)\\s*$", "i");
    const matches = lines.map(line => line.match(re)).filter(Boolean).map(m => m[1].trim());
    const distinct = [...new Set(matches)];
    return distinct.length === 1 ? distinct[0] : null;
  };
  const money = (labels) => {
    const value = field(labels);
    if (!value) return null;
    const m = value.match(/^(?:INR|Rs\.?|₹)?\s*((?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?)$/i);
    if (!m) return null;
    try { return paiseToString(moneyToPaise(m[1])); } catch { return null; }
  };
  return {
    patient_name: field("patient|patient name|insured person|policyholder"),
    hospital: field("hospital|provider"),
    invoice_number: field("invoice|invoice number|bill number|bill ref|reference"),
    policy_number: field("policy number|policy no"),
    uin: field("uin|product uin"),
    total_bill_rupees: money("grand total|bill total|total amount|total|amount payable"),
    reimbursed_rupees: money("amount reimbursed|reimbursed amount|settled amount|amount settled|paid by insurer"),
    paid_rupees: money("amount paid|paid amount|paid by patient"),
  };
}

function nativePdfFieldEvidence(text, { sourceSha256, model = "native-pdftotext" } = {}) {
  const labels = {
    patient_name: "patient|patient name|insured person|policyholder",
    hospital: "hospital|provider", invoice_number: "invoice|invoice number|bill number|bill ref|reference",
    policy_number: "policy number|policy no", uin: "uin|product uin",
    total_bill_rupees: "grand\\s+total|bill total|total amount|total|amount payable",
    reimbursed_rupees: "amount reimbursed|reimbursed amount|settled amount|amount settled|paid by insurer",
    paid_rupees: "amount paid|paid amount|paid by patient",
  };
  const parsed = parseNativePdfFields(text);
  return Object.fromEntries(Object.entries(labels).map(([field, labelPattern]) => {
    const line = parsed[field] == null ? null : String(text || "").split(/\f|\r?\n/).find(value =>
      new RegExp("^\\s*(?:" + labelPattern + ")\\s*[:#-]\\s*.+$", "i").test(value));
    if (!line) return [field, null];
    const value = parsed[field];
    if (value == null) return [field, null];
    const page = String(text || "").slice(0, String(text || "").indexOf(line)).split("\f").length;
    return [field, { value, source_quote: line.trim(), page,
      physical_page: page, source_sha256: sourceSha256 || null,
      model_id: model, coordinates: null,
      verification_status: "NATIVE_TEXT_OCCURRENCE_REQUIRES_VISIBLE_SOURCE_REVIEW" }];
  }));
}

function parseBillText(document) {
  if (!document || !Array.isArray(document.pages)) throw new TypeError("Document pages are required");
  const items = [];
  const totals = {};
  const uncertainTotals = [];
  const errors = [];
  const seen = new Set();
  let lineNumber = 0;
  for (const page of document.pages) {
    const lines = String(page.text || "").split(/\r?\n/);
    for (const raw of lines) {
      lineNumber++;
      // PDF OCR sometimes joins multiple ITEM rows on one physical OCR line.
      // Keep the original line number; parsed segments are independently reviewable.
      const segments = raw.replace(/(\btotal\s*=\s*[\d,]+\.\d{2})\s+(?=ITEM\s*\|)/gi, "$1\n").split("\n");
      for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
      const line = segments[segmentIndex].trim().replace(/^[-•*]\s+(?=ITEM\s*\|)/i, "");
      if (!line) continue;
      const totalMatch = line.match(/^(subtotal|discount|tax|gst|grand\s+total|total\s+amount|bill\s+total)\s*[:=]?\s*(?:₹\s*)?([\d,]+(?:\.\d{1,2})?)\s*$/i);
      if (totalMatch) {
        const key = totalMatch[1].toLowerCase().replace(/\s+/g, "_");
        try { totals[key] = moneyToPaise(totalMatch[2]); } catch (e) { errors.push(e.message); }
        continue;
      }
      // Do not mistake OCR-damaged total labels for bill items. Preserve the
      // uncertain total token and hold reconciliation; never infer its value.
      if (/^(?:grand\s*t[o0]tal|t[o0]tal\s*amount|bill\s*t[o0]tal)\b/i.test(line)) {
        uncertainTotals.push({ value_as_extracted: line, source: {
          document_id: document.id, document_sha256: document.sha256,
          page: page.page_number, line: lineNumber,
          quote: raw,
        } });
        errors.push("Uncertain total label requires source review at page " + page.page_number + " line " + lineNumber);
        continue;
      }
      // Strict tabular syntax is parsed; other numeric lines remain review candidates.
      const structured = line.match(/^ITEM\s*\|\s*(.*?)\s*\|\s*qty\s*=\s*(\d+(?:\.\d{1,3})?)\s*\|\s*unit\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*discount\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*tax\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*total\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*$/i)
        // OCR may drop only tabular separators while retaining every field
        // label/value. No value is inferred, and this path always needs review.
        || line.match(/^ITEM\s*\|\s*(.+?)\s+(?:\|\s*)?qty\s*=\s*(\d+(?:\.\d{1,3})?)\s+(?:\|\s*)?unit\s*=\s*([\d,]+(?:\.\d{1,2})?)\s+(?:\|\s*)?discount\s*=\s*([\d,]+(?:\.\d{1,2})?)\s+(?:\|\s*)?tax\s*=\s*([\d,]+(?:\.\d{1,2})?)\s+(?:\|\s*)?total\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*$/i);
      const loose = line.match(/^(.*?)\s+(?:₹\s*)?([\d,]+\.\d{2})\s*$/);
      if (!structured && !loose) continue;
      const id = `${document.id || "doc"}-p${page.page_number}-l${lineNumber}${segments.length > 1 ? "-s" + (segmentIndex + 1) : ""}`;
      const duplicateKey = line.toLowerCase().replace(/\s+/g, " ");
      const duplicate = seen.has(duplicateKey);
      seen.add(duplicateKey);
      const normalizeSourceText = (value) => String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
      const matchingBlock = (page.blocks || []).find((block) =>
        normalizeSourceText(block.text) === normalizeSourceText(line));
      const source = {
        document_id: document.id,
        document_sha256: document.sha256,
        page: page.page_number,
        line: lineNumber,
        ...(segments.length > 1 ? { segment: segmentIndex + 1 } : {}),
        ...(matchingBlock?.bbox ? { bbox: matchingBlock.bbox } : {}),
      };
      try {
        if (structured) {
          const [, description, quantity, unit, discount, tax, total] = structured;
          const [quantityWhole, quantityFraction = ""] = quantity.split(".");
          const quantityMilli = BigInt(quantityWhole) * 1000n + BigInt((quantityFraction + "000").slice(0, 3));
          const gross = (moneyToPaise(unit) * quantityMilli + 500n) / 1000n;
          const expected = gross - moneyToPaise(discount) + moneyToPaise(tax);
          const reported = moneyToPaise(total);
          items.push({ id, description, quantity, unit_price_paise: moneyToPaise(unit).toString(), discount_paise: moneyToPaise(discount).toString(), tax_paise: moneyToPaise(tax).toString(), reported_total_paise: reported.toString(), calculated_total_paise: expected.toString(), discrepancy_paise: (reported - expected).toString(), source, confidence: page.confidence, review_required: page.confidence == null || page.confidence < 0.85 || expected !== reported || duplicate || !/\|\s*qty\s*=/i.test(line), ...(!/\|\s*qty\s*=/i.test(line) ? { review_reason: "OCR separator loss; verify every field against original source" } : {}) });
        } else {
          items.push({ id, description: loose[1], reported_total_paise: moneyToPaise(loose[2]).toString(), source, confidence: page.confidence, review_required: true, review_reason: "Unstructured amount line; quantity, discount, tax and total are not independently resolved", duplicate });
        }
      } catch (e) { errors.push(`${id}: ${e.message}`); }
      }
    }
    // SIE image OCR can return an HTML table, even for a photographed bill.
    // Parse only a fully explicit seven-cell ITEM row (or a single cell that
    // contains the full structured grammar). Preserve the unmodified OCR row
    // and its original physical line as source evidence.
    const pageText = String(page.text || "");
    const pageFirstLine = lineNumber - lines.length + 1;
    let htmlRowIndex = 0;
    for (const htmlRow of pageText.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      htmlRowIndex++;
      const cells = [...htmlRow[1].matchAll(/<t([dh])\b[^>]*>([\s\S]*?)<\/t\1>/gi)]
        .map((match) => match[2].replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").trim());
      if (!cells.length) continue;
      const line = (cells.length === 1 ? cells[0] : cells.join(" | ")).trim();
      const totalMatch = line.match(/^(grand\s+total|total\s+amount|bill\s+total)\s*[:=]?\s*(?:₹\s*)?([\d,]+(?:\.\d{1,2})?)\s*$/i);
      if (totalMatch) {
        try { totals[totalMatch[1].toLowerCase().replace(/\s+/g, "_")] = moneyToPaise(totalMatch[2]); }
        catch (e) { errors.push(e.message); }
        continue;
      }
      const structured = line.match(/^ITEM\s*\|\s*(.*?)\s*\|\s*qty\s*=\s*(\d+(?:\.\d{1,3})?)\s*\|\s*unit\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*discount\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*tax\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*\|\s*total\s*=\s*([\d,]+(?:\.\d{1,2})?)\s*$/i);
      if (!structured) continue;
      const [, description, quantity, unit, discount, tax, total] = structured;
      const sourceLine = pageFirstLine + pageText.slice(0, htmlRow.index).split(/\r?\n/).length - 1;
      const id = String(document.id || "doc") + "-p" + page.page_number + "-l" + sourceLine + "-html" + htmlRowIndex;
      const duplicateKey = line.toLowerCase().replace(/\s+/g, " ");
      const duplicate = seen.has(duplicateKey);
      seen.add(duplicateKey);
      try {
        const [whole, fraction = ""] = quantity.split(".");
        const milli = BigInt(whole) * 1000n + BigInt((fraction + "000").slice(0, 3));
        const gross = (moneyToPaise(unit) * milli + 500n) / 1000n;
        const calculated = gross - moneyToPaise(discount) + moneyToPaise(tax);
        const reported = moneyToPaise(total);
        items.push({ id, description, quantity, unit_price_paise: moneyToPaise(unit).toString(),
          discount_paise: moneyToPaise(discount).toString(), tax_paise: moneyToPaise(tax).toString(),
          reported_total_paise: reported.toString(), calculated_total_paise: calculated.toString(),
          discrepancy_paise: (reported - calculated).toString(), duplicate, confidence: page.confidence,
          review_required: true,
          source: { document_id: document.id, document_sha256: document.sha256,
            page: page.page_number, line: sourceLine, html_row: htmlRowIndex, quote: htmlRow[0] } });
      } catch (e) { errors.push(id + ": " + e.message); }
    }
  }
  const sum = items.reduce((acc, item) => acc + BigInt(item.reported_total_paise), 0n);
  const stated = totals.grand_total ?? totals.total_amount ?? totals.bill_total;
  const reconciliation = {
    item_sum_paise: sum.toString(),
    stated_total_paise: stated?.toString() ?? null,
    discrepancy_paise: stated == null ? null : (stated - sum).toString(),
    status: stated == null ? "NEEDS_TOTAL_REVIEW" : stated === sum ? "RECONCILED" : "DISCREPANCY_REVIEW_REQUIRED",
    errors,
  };
  return { items, totals: Object.fromEntries(Object.entries(totals).map(([k,v]) => [k, v.toString()])),
    uncertain_totals: uncertainTotals, reconciliation, review_required: items.some((x) => x.review_required) || reconciliation.status !== "RECONCILED" || errors.length > 0 };
}

function detectMissingPages(expectedPageCount, actualPageCount) {
  if (!Number.isInteger(expectedPageCount) || expectedPageCount < 1 || !Number.isInteger(actualPageCount) || actualPageCount < 0)
    throw new TypeError("Page counts must be non-negative integers");
  return { expected_page_count: expectedPageCount, actual_page_count: actualPageCount, missing_page_count: Math.max(0, expectedPageCount - actualPageCount), status: expectedPageCount === actualPageCount ? "PAGE_COUNT_MATCH" : "PAGE_COUNT_REVIEW_REQUIRED" };
}

module.exports = { ALLOWED_MIME_TYPES, MAX_DOCUMENT_BYTES, inspectImageQuality, buildDocumentRecord, detectMissingPages, extractDocument, moneyToPaise, paiseToString, parseBillText, parseNativePdfFields, nativePdfFieldEvidence, sha256, validateDocument };
