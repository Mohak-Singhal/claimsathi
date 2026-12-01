"use strict";
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");
const { PDFDocument } = require("pdf-lib");
const { buildDocumentRecord, detectMissingPages, extractDocument, validateDocument } = require("./document-intelligence");
const { verifyLayoutBill } = require("./ocr-verification");
const { reconstructInvoiceTableCandidates } = require("./ocr-spatial-invoice");
const exec = promisify(execFile);
const VERSION = "ocr-pipeline-v2.0";

async function pdfPageCount(buffer) {
  try {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: false });
    return doc.getPageCount();
  } catch { return null; }
}
async function nativePdfText(buffer, pageCount, { kind = "hospital_bill" } = {}) {
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 8) return null;
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "claimsathi-native-pdf-"));
  try {
    await fs.chmod(temp, 0o700);
    const input = path.join(temp, "source.pdf");
    await fs.writeFile(input, buffer, { mode: 0o600, flag: "wx" });
    const { stdout } = await exec("pdftotext",
      ["-layout", "-enc", "UTF-8", "-f", "1", "-l", String(pageCount), input, "-"],
      { timeout: 15000, maxBuffer: 1024 * 1024 });
    const chunks = stdout.split("\f");
    if (!chunks.at(-1)?.trim()) chunks.pop();
    const content = chunks.join("\n");
    // A PDF can mix genuine text pages with raster-only pages. A single
    // credible text page must NOT suppress OCR for the other physical pages.
    const pageReadable = chunks.every(page => page.trim().length >= 30 &&
      (page.match(/[a-zA-Z]{2,}/g) || []).length >= 5 &&
      /[0-9]/.test(page));
    const substantial = kind === "hospital_bill" ?
      content.replace(/\s+/g, " ").length >= 90 &&
      /\b(?:grand\s+total|total\s+amount|bill\s+total|net\s+amount|amount\s+payable)\b/i.test(content) &&
      /(?:\d{1,3},)?\d+\.\d{2}\b/.test(content) &&
      /\b(?:item|particulars|description|ward|service|quantity|qty)\b/i.test(content) :
      content.replace(/\s+/g, " ").length >= 90 &&
      /\b(?:service|tariff|procedure|rate|laboratory|investigation|items?)\b/i.test(content) &&
      (content.match(/\d+/g) || []).length >= 3;
    if (chunks.length !== pageCount || !pageReadable || !substantial) return null;
    return chunks.map((text, index) => ({ text, markdown: text,
      extraction_method: "native_pdf_text", physical_page: index + 1, confidence: null }));
  } catch { return null; }
  finally { await fs.rm(temp, { recursive: true, force: true }); }
}
function modelSuggestions(data, document) {
  const schema = ["hospital", "hospital_name", "patient_name", "invoice_number",
    "invoice_date", "admission_date", "discharge_date", "currency",
    "grand_total", "total_bill_rupees", "paid_rupees", "reimbursed_rupees"];
  const result = {};
  if (!data || typeof data !== "object" || Array.isArray(data)) return result;
  for (const name of schema) {
    const value = data[name];
    if (typeof value === "string" && value.length <= 500 && value.trim()) {
      const page = document.pages.find(x => x.text.includes(value));
      result[name] = {
        model_suggested_value: value, raw_extracted_value: null,
        validated_value: null, human_confirmed_value: null,
        source_page: page?.page_number ?? null,
        source_quote: page ? value : null,
        verification_status: page ? "TEXT_OCCURRENCE_ONLY_NOT_SOURCE_VERIFIED" : "UNSUPPORTED_MODEL_SUGGESTION"
      };
    }
  }
  if (data.line_items !== undefined) {
    result.line_items = {
      model_suggested_value: Array.isArray(data.line_items) ?
        data.line_items.slice(0, 200).map(x => x && typeof x === "object" ? {
          description: typeof x.description === "string" ? x.description.slice(0, 300) : null,
          quantity: typeof x.quantity === "string" ? x.quantity : null,
          unit_price: typeof x.unit_price === "string" ? x.unit_price : null,
          reported_total: typeof x.reported_total === "string" ? x.reported_total : null,
          source_quote: typeof x.source_quote === "string" ? x.source_quote : null,
          source_quote_verified_in_ocr: x.source_quote_verified_in_ocr === true,
          verification_status: x.verification_status || "MODEL_PROPOSAL_UNVERIFIED"
        } : null) : null,
      verification_status: "MODEL_ARRAY_UNVERIFIED_NOT_MERGED"
    };
  }
  return result;
}
function buildTypedBillProposal(document, structured = null) {
  const parsed = verifyLayoutBill(document);
  const spatial = reconstructInvoiceTableCandidates(document);
  return {
    schema_version: "2.0",
    document: {
      id: document.id, kind: "hospital_bill", mime_type: document.mime_type,
      sha256: document.sha256, page_count: document.page_count
    },
    processing: {
      provider: document.extraction.engine === "native-pdftotext" ? "native-pdftotext" : "superlinked-sie",
      ocr_model: document.extraction.engine,
      extraction_model: structured?.model || null,
      pipeline_version: VERSION, latency_ms: document.latency_ms ?? null,
      usage: document.usage || null,
      status: "COMPLETED_WITH_REVIEW"
    },
    raw_extraction: {
      pages: document.pages.map(x => ({
        ocr_page: x.page_number, physical_page: x.physical_page ?? null,
        raw_text: x.text, markdown: x.markdown ?? x.text,
        method: x.extraction_method, confidence: x.confidence ?? null,
        rotation_degrees: x.rotation_degrees ?? null,
        source_width: x.source_width ?? null, source_height: x.source_height ?? null,
        coordinate_origin: x.coordinate_origin ?? null,
        coordinate_units: x.coordinate_units ?? null,
        bbox_format: x.bbox_format ?? null, exif_orientation: x.exif_orientation ?? null,
        pdf_raster_already_rotated: x.pdf_raster_already_rotated === true,
        pdf_rotation_degrees: x.pdf_rotation_degrees ?? null,
        blocks: x.blocks || []
      })),
      model_response: document.ocr_audit || null
    },
    structured_proposal: {
      fields: modelSuggestions(structured?.data || structured, document),
      line_items: parsed.line_items, totals: parsed.totals,
      sie_financial_summaries: parsed.sie_financials.financial_summaries,
      sie_section_subtotals: parsed.sie_financials.section_subtotals,
      sie_charge_reconciliation: parsed.sie_financials.charge_reconciliation,
      sie_settlement_reconciliation: parsed.sie_financials.settlement_reconciliation,
      grand_total: parsed.grand_total,
      unresolved_rows: parsed.unresolved_rows,
      spatial_word_candidates: spatial.candidates,
      spatial_layout_issues: spatial.issues
    },
    raw_extraction_model_proposal: structured?.data ?? null,
    validation: parsed.verification,
    source_evidence: parsed.line_items.map(x => ({ item_id: x.id, source: x.source })),
    review_status: parsed.review_status,
    confirmed_values: null,
    human_confirmation_required: true,
    quality_hold: document.quality_hold || null,
    page_count_check: document.page_count_check || null
  };
}
async function processDocument({ id, filename, mimeType, buffer, provider,
  expectedPageCount = null, kind = "hospital_bill", structured = null, nativeText = true }) {
  validateDocument({ buffer, mimeType });
  if (!["application/pdf", "image/png", "image/jpeg"].includes(mimeType))
    throw Object.assign(Error("OCR format is not supported"), { code: "UNSUPPORTED_OCR_MIME" });
  let count = expectedPageCount;
  if (mimeType === "application/pdf") {
    const actual = await pdfPageCount(buffer);
    if (actual === null) {
      return { document: { id, sha256: require("node:crypto").createHash("sha256").update(buffer).digest("hex"),
        mime_type: mimeType, page_count: 0, pages: [], extraction: { engine: "not-run" },
        review_required: true, processing_error: "INVALID_OR_ENCRYPTED_PDF" },
        proposal: null, status: "REVIEW_REQUIRED", error_code: "INVALID_OR_ENCRYPTED_PDF" };
    }
    if (actual > 8 || actual === 0) {
      return { document: { id, sha256: require("node:crypto").createHash("sha256").update(buffer).digest("hex"),
        mime_type: mimeType, page_count: actual, pages: [], extraction: { engine: "not-run" },
        review_required: true, processing_error: "PDF_PAGE_LIMIT" },
        proposal: null, status: "REVIEW_REQUIRED", error_code: "PDF_PAGE_LIMIT" };
    }
    count ??= actual;
  }
  let document;
  if (mimeType === "application/pdf" && nativeText) {
    const pages = await nativePdfText(buffer, count, { kind });
    if (pages) {
      document = buildDocumentRecord({ id, filename, mimeType, buffer, pages,
        extraction: { engine: "native-pdftotext", version: "poppler-layout" } });
      document.review_required = true; // A native text layer is NOT source authentication.
      document.latency_ms = null; document.usage = null;
      document.page_count_check = detectMissingPages(count, pages.length);
    }
  }
  if (!document) document = await extractDocument({
    id, filename, mimeType, buffer, provider, expectedPageCount: count
  });
  const proposal = kind === "hospital_bill" ? buildTypedBillProposal(document, structured) : null;
  return { document, proposal, status: "COMPLETED_WITH_REVIEW", error_code: null };
}
module.exports = { VERSION, pdfPageCount, nativePdfText, buildTypedBillProposal, modelSuggestions, processDocument };