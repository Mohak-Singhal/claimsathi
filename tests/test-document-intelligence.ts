// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { buildDocumentRecord, detectMissingPages, extractDocument, moneyToPaise, paiseToString, parseBillText, validateDocument } = require("../src/document-intelligence");

const fixture = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/phase5a/synthetic-hospital-bill.txt"), "utf8");
const pdf = Buffer.from("%PDF-1.7 synthetic fixture");

test("money uses exact paise arithmetic and supports Indian grouping", () => {
  assert.equal(moneyToPaise("₹ 12,34,567.89"), 123456789n);
  assert.equal(paiseToString(moneyToPaise("0.10") + moneyToPaise("0.20")), "0.30");
  assert.throws(() => moneyToPaise("1.234"), /Invalid rupee amount/);
});

test("validates content signatures, size and allowed types", () => {
  assert.equal(validateDocument({ buffer: pdf, mimeType: "application/pdf" }).sha256.length, 64);
  assert.throws(() => validateDocument({ buffer: Buffer.from("not pdf"), mimeType: "application/pdf" }), /signature/);
  assert.throws(() => validateDocument({ buffer: pdf, mimeType: "application/x-msdownload" }), /Unsupported/);
  assert.throws(() => validateDocument({ buffer: Buffer.alloc(20 * 1024 * 1024 + 1), mimeType: "image/png" }), /20 MiB/);
});

test("bill parsing preserves page and hash provenance and reconciles synthetic totals", () => {
  const record = buildDocumentRecord({ id: "synthetic-bill", filename: "bill.txt", mimeType: "image/png", buffer: Buffer.from([137,80,78,71,13,10,26,10]), pages: [{ text: fixture, confidence: 0.99, blocks: [{ text: "Ward bed occupancy", confidence: 0.99, bbox: [12,20,220,40] }] }], extraction: { engine: "fixture-ocr", version: "1" } });
  const parsed = parseBillText(record);
  assert.equal(parsed.items.length, 3);
  assert.equal(parsed.reconciliation.status, "RECONCILED");
  assert.equal(parsed.reconciliation.item_sum_paise, "428000");
  assert.deepEqual(parsed.items[0].source, { document_id: "synthetic-bill", document_sha256: record.sha256, page: 1, line: 2 });
  assert.equal(parsed.items[1].calculated_total_paise, "60000");
  assert.equal(parsed.review_required, false);
});

test("bill rows retain OCR source coordinates and page rotation metadata when supplied", () => {
  const row = "ITEM | Ward bed | qty=1 | unit=1000.00 | discount=0.00 | tax=0.00 | total=1000.00";
  const record = buildDocumentRecord({
    id: "coordinate-bill", mimeType: "application/pdf", buffer: pdf,
    pages: [{ text: `${row}\nGRAND TOTAL 1000.00`, rotation_degrees: 450, confidence: 0.91,
      blocks: [{ text: row, bbox: [20, 40, 540, 72] }] }],
  });
  const parsed = parseBillText(record);
  assert.equal(record.pages[0].rotation_degrees, 90);
  assert.deepEqual(parsed.items[0].source.bbox, [20, 40, 540, 72]);
  assert.equal(parsed.items[0].source.page, 1);
});

test("does not silently repair a bill total discrepancy", () => {
  const record = buildDocumentRecord({ id: "discrepant", mimeType: "application/pdf", buffer: pdf, pages: [{ text: "ITEM | Lab test | qty=1 | unit=10.00 | discount=0.00 | tax=0.00 | total=10.00\nGRAND TOTAL 11.00", confidence: 0.99 }] });
  const parsed = parseBillText(record);
  assert.equal(parsed.reconciliation.status, "DISCREPANCY_REVIEW_REQUIRED");
  assert.equal(parsed.reconciliation.discrepancy_paise, "100");
  assert.equal(parsed.review_required, true);
});

test("flags duplicates, unstructured lines and low confidence for correction", () => {
  const text = "CBC test 600.00\nCBC test 600.00";
  const record = buildDocumentRecord({ id: "low-confidence", mimeType: "application/pdf", buffer: pdf, pages: [{ text, confidence: 0.42 }] });
  const parsed = parseBillText(record);
  assert.equal(parsed.items[1].duplicate, true);
  assert.equal(parsed.items.every((x) => x.review_required), true);
  assert.equal(record.review_required, true);
});

test("OCR adapter handles scanned PDFs and reports page-count discrepancy", async () => {
  const result = await extractDocument({ id: "scan", filename: "scan.pdf", mimeType: "application/pdf", buffer: pdf, expectedPageCount: 2, provider: { async ocrPdf() { return { text: "first page\fsecond page", model: "synthetic-ocr", latency_ms: 23, usage: { pages: 2 } }; } } });
  assert.equal(result.pages.length, 2);
  assert.equal(result.page_count_check.status, "PAGE_COUNT_MATCH");
  assert.equal(result.review_required, true); // OCR confidence was not calibrated/provided.
  assert.equal(result.extraction.engine, "synthetic-ocr");
  assert.equal(result.latency_ms, 23);
});

test("poor-quality image OCR remains explicitly review-required", async () => {
  const png = Buffer.from([137,80,78,71,13,10,26,10,0]);
  const poor = await extractDocument({
    id: "rotated-synthetic-scan", filename: "rotated.png", mimeType: "image/png", buffer: png,
    provider: { async ocrImage() { return { text: "", model: "synthetic-ocr", latency_ms: 7 }; } },
  });
  assert.equal(poor.pages.length, 1);
  assert.equal(poor.pages[0].text, "");
  assert.equal(poor.review_required, true);
  assert.equal(poor.pages[0].confidence, null);
  assert.equal(poor.page_count_check, null);
});

test("page-count omissions are explicit", () => {
  assert.deepEqual(detectMissingPages(4, 3), { expected_page_count: 4, actual_page_count: 3, missing_page_count: 1, status: "PAGE_COUNT_REVIEW_REQUIRED" });
});

test("joined PDF OCR rows retain original line anchors", () => {
  const text = "ITEM | Ward bed | qty=2 | unit=1000.00 | discount=0.00 | tax=100.00 | total=2100.00 ITEM | Lab test | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00\nGRAND TOTAL 2600.00";
  const document = { id: "pdf-joined", sha256: "a".repeat(64), pages: [{page_number: 1, text, confidence: null}] };
  const result = require("../src/document-intelligence").parseBillText(document);
  assert.equal(document.pages[0].text, text);
  assert.equal(result.items.length, 2);
  assert.deepEqual(result.items.map(x => x.description), ["Ward bed", "Lab test"]);
  assert.deepEqual(result.items.map(x => x.source.line), [1, 1]);
  assert.deepEqual(result.items.map(x => x.source.segment), [1, 2]);
  assert.notEqual(result.items[0].id, result.items[1].id);
  assert.equal(result.reconciliation.status, "RECONCILED");
});

test("OCR HTML table rows preserve raw source and exact paise without auto-accepting", () => {
  const raw = [
    "<table>",
    "  <tr><td>ITEM</td><td>Radiology scan</td><td>qty=1</td><td>unit=1250.00</td><td>discount=50.00</td><td>tax=0.00</td><td>total=1200.00</td></tr>",
    "  <tr><td>ITEM | Nursing care | qty=3 | unit=400.00 | discount=0.00 | tax=60.00 | total=1260.00</td></tr>",
    "  <tr><td>GRAND TOTAL 2460.00</td></tr>",
    "</table>"
  ].join("\n");
  const doc = { id: "html-doc", sha256: "d".repeat(64), pages: [{ page_number: 1, text: raw, confidence: null }] };
  const parsed = require("../src/document-intelligence").parseBillText(doc);
  assert.equal(doc.pages[0].text, raw);
  assert.equal(parsed.items.length, 2);
  assert.deepEqual(parsed.items.map(i => i.description), ["Radiology scan", "Nursing care"]);
  assert.deepEqual(parsed.items.map(i => i.reported_total_paise), ["120000", "126000"]);
  assert.deepEqual(parsed.items.map(i => i.source.line), [2, 3]);
  assert.ok(parsed.items.every(i => i.source.quote.includes("<tr>") && i.review_required));
  assert.equal(parsed.reconciliation.status, "RECONCILED");
});

test("bullet-prefixed OCR rows parse without treating damaged total labels as items", () => {
  const raw = "- ITEM | Ultrasound | qty=2 | unit=300.00 | discount=0.00 | tax=0.00 | total=600.00\nGRANDT0TAL 600.00";
  const doc = { id: "damaged-pdf", sha256: "c".repeat(64),
    pages: [{ page_number: 1, text: raw, confidence: null }] };
  const parsed = parseBillText(doc);
  assert.equal(doc.pages[0].text, raw);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].description, "Ultrasound");
  assert.equal(parsed.items[0].reported_total_paise, "60000");
  assert.equal(parsed.items[0].source.line, 1);
  assert.equal(parsed.reconciliation.stated_total_paise, null);
  assert.equal(parsed.reconciliation.status, "NEEDS_TOTAL_REVIEW");
  assert.equal(parsed.uncertain_totals[0].value_as_extracted, "GRANDT0TAL 600.00");
  assert.equal(parsed.uncertain_totals[0].source.line, 2);
  assert.equal(parsed.uncertain_totals[0].source.document_sha256, doc.sha256);
  assert.ok(parsed.reconciliation.errors.some(e => /Uncertain total label/.test(e)));
  assert.equal(parsed.review_required, true);
});


test("PDF OCR missing separators never invents fields and remains review-required", () => {
  const source = "ITEM | Diagnostic ECG  qty=2  unit=450.00  discount=0.00  tax=0.00  total=900.00\nGRANDT0TAL 900.00";
  const doc = { id: "ocr-separator-loss", sha256: "f".repeat(64),
    pages: [{ page_number: 1, text: source, confidence: 0.98 }] };
  const parsed = parseBillText(doc);
  assert.equal(doc.pages[0].text, source);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].description, "Diagnostic ECG");
  assert.equal(parsed.items[0].quantity, "2");
  assert.equal(parsed.items[0].unit_price_paise, "45000");
  assert.equal(parsed.items[0].reported_total_paise, "90000");
  assert.equal(parsed.items[0].review_required, true);
  assert.match(parsed.items[0].review_reason, /separator loss/i);
  assert.equal(parsed.reconciliation.stated_total_paise, null);
  assert.equal(parsed.reconciliation.status, "NEEDS_TOTAL_REVIEW");
});


test("hosted HTML th cells are untrusted OCR rows with source quotes", () => {
  const raw = "<table>\n<tr><th>ITEM</th><th>Diagnostic ECG</th><th>qty=2</th><th>unit=450.00</th><th>discount=0.00</th><th>tax=0.00</th><th>total=900.00</th></tr>\n</table>\nGRAND TOTAL 900.00";
  const doc = { id: "th-ocr", sha256: "f".repeat(64), pages: [{ page_number: 1, text: raw, confidence: null }] };
  const parsed = parseBillText(doc);
  assert.equal(doc.pages[0].text, raw);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].description, "Diagnostic ECG");
  assert.equal(parsed.items[0].reported_total_paise, "90000");
  assert.equal(parsed.items[0].review_required, true);
  assert.match(parsed.items[0].source.quote, /<th>/);
  assert.equal(parsed.reconciliation.status, "RECONCILED");
});

test("pixel dimension preflight reports rescan while never certifying high-resolution OCR accuracy", () => {
  const { inspectImageQuality } = require("../src/document-intelligence");
  const makePngHeader = (w, h) => {
    const b = Buffer.alloc(24);
    Buffer.from("89504e470d0a1a0a", "hex").copy(b);
    b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };
  const low = inspectImageQuality(makePngHeader(260, 86), "image/png");
  assert.equal(low.status, "RESCAN_REQUIRED");
  assert.equal(low.width, 260); assert.equal(low.height, 86);
  const high = inspectImageQuality(makePngHeader(1440, 440), "image/png");
  assert.equal(high.status, "DIMENSION_SCREEN_PASSED");
  assert.match(high.reason, /not_OCR_quality_certification/);
  assert.equal(inspectImageQuality(Buffer.from("broken"), "image/png").status, "UNASSESSED");
});
