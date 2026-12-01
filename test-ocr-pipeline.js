"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { processDocument, buildTypedBillProposal } = require("./ocr-pipeline");
const { createSIEProvider } = require("./sie-provider");
const { buildBillReview, applyBillReview } = require("./bill-review");
const png = Buffer.from("89504e470d0a1a0a", "hex");
const text = "| Item | Qty | Rate | Discount | Tax | Amount |\n|---|---|---|---|---|---|\n| X-ray | 1 | 500.00 | 0.00 | 0.00 | 500.00 |\nGRANDT0TAL 500.00";
test("document-to-Markdown pipeline makes source linked typed bill JSON offline", async () => {
  const result = await processDocument({ id: "synthetic", filename: "scan.png",
    mimeType: "image/png", buffer: png, kind: "hospital_bill",
    provider: { async ocrImage() { return { text: "", markdown: text,
      model: "synthetic-stub", latency_ms: 5, usage: { credits_debited: null } }; } }
  });
  assert.equal(result.error_code, null);
  assert.equal(result.proposal.schema_version, "2.0");
  assert.equal(result.document.pages[0].markdown, text);
  assert.equal(result.proposal.raw_extraction.pages[0].markdown, text);
  assert.equal(result.proposal.structured_proposal.line_items.length, 1);
  assert.equal(result.proposal.structured_proposal.grand_total.raw_label, "GRANDT0TAL");
  assert.equal(result.proposal.structured_proposal.line_items[0].source.document_sha256,
    result.document.sha256);
  assert.equal(result.proposal.validation.source_verified, false);
  assert.equal(result.proposal.confirmed_values, null);
});
test("blank OCR is review-required, not a claim that the document is empty", async () => {
  const result = await processDocument({ id: "synthetic", mimeType: "image/png",
    filename: "no-text.png", buffer: png, provider: { async ocrImage() {
      return { text: "", model: "stub" };
    } } });
  assert.equal(result.proposal.structured_proposal.line_items.length, 0);
  assert.equal(result.proposal.validation.arithmetic_status, "INSUFFICIENT_INFORMATION");
  assert.equal(result.proposal.human_confirmation_required, true);
});
test("wrong model suggestions remain separate from source-linked parsed items", async () => {
  const p = await processDocument({ id: "synthetic", mimeType: "image/png",
    filename: "source.png", buffer: png, provider: { async ocrImage() {
      return { text, model: "stub" };
    } } });
  const typed = buildTypedBillProposal(p.document, { model: "model-stub", data: {
    hospital: "Invented Hospital", total_bill_rupees: "99999.00",
    line_items: [{ description: "X-ray", reported_total: "888.00" }]
  } });
  assert.equal(typed.structured_proposal.fields.hospital.verification_status, "UNSUPPORTED_MODEL_SUGGESTION");
  assert.equal(typed.structured_proposal.fields.line_items.verification_status, "MODEL_ARRAY_UNVERIFIED_NOT_MERGED");
  assert.equal(typed.structured_proposal.line_items[0].reported_total_paise, "50000");
  assert.equal(typed.structured_proposal.grand_total.raw_amount, "500.00");
});
test("born-digital PDF may use a validated native text layer without OCR inference", async t => {
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], { stdio: "ignore" }); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const pdf = fs.readFileSync(path.join(__dirname, "data/evals/phase5a/synthetic-scan.pdf"));
  let called = 0;
  const result = await processDocument({
    id: "synthetic-pdf", filename: "synthetic-scan.pdf", mimeType: "application/pdf",
    buffer: pdf, nativeText: true, provider: { async ocrPdf() { called++; throw Error("unexpected hosted call"); } }
  });
  assert.equal(called, 0);
  assert.equal(result.error_code, null);
  assert.equal(result.document.extraction.engine, "native-pdftotext");
  assert.equal(result.document.pages[0].physical_page, 1);
  assert.equal(result.proposal.structured_proposal.line_items.length, 2);
  assert.equal(result.proposal.human_confirmation_required, true);
});

test("corrupt and encrypted PDFs abstain before provider inference", async () => {
  let calls = 0;
  const response = await processDocument({ id: "synthetic", mimeType: "application/pdf",
    filename: "bad.pdf", buffer: Buffer.from("%PDF-1.7 invalid"), provider: {
      async ocrPdf() { calls++; return { text: "wrong" }; }
    } });
  assert.equal(response.error_code, "INVALID_OR_ENCRYPTED_PDF");
  assert.equal(response.proposal, null);
  assert.equal(calls, 0);
});
test("bill review preserves raw OCR and claimant correction as separate records", async () => {
  const result = await processDocument({ id: "synthetic", mimeType: "image/png",
    filename: "scan.png", buffer: png, provider: { async ocrImage() {
      return { text, model: "stub" };
    } } });
  const review = buildBillReview({ documentId: "synthetic",
    documentSha256: result.document.sha256, text, model: "stub",
    analysis: result.proposal });
  assert.equal(review.items.length, 1);
  assert.equal(review.normalization_candidates[0].raw_label, "GRANDT0TAL");
  assert.equal(review.items[0].field_verification.reported_total_paise, "SOURCE_VERIFICATION_REQUIRED");
  applyBillReview(review, [{ item_id: review.items[0].id,
    action: "correct", description: "X-ray", total_rupees: "550.00" }]);
  assert.equal(review.items[0].extracted.reported_total_paise, "50000");
  assert.equal(review.items[0].claimant_review.values.reported_total_paise, "55000");
  assert.equal(review.items[0].field_verification.reported_total_paise, "CLAIMANT_CORRECTED");
});
test("unresolved financial amounts cannot be claimant-confirmed as zero", () => {
  const review = buildBillReview({ documentId: "synthetic",
    documentSha256: "c".repeat(64), text: "ITEM | Lab | qty=1 | unit=5.00 | discount=0.00 | tax=0.00 | total=5.00" });
  // Simulate a failed amount decode while retaining an untrusted candidate.
  review.items[0].extracted.reported_total_paise = null;
  assert.throws(() => applyBillReview(review, [{
    item_id: review.items[0].id, action: "confirm"
  }]), error => error.code === "UNRESOLVED_BILL_LINE_AMOUNT");
  assert.equal(review.items[0].claimant_review, null);
});

test("itemized SIE model inference abstains when not configured", async () => {
  const provider = createSIEProvider({ env: {},
    client: { async extract() { throw Error("must not execute"); },
      async chatCompletions() { throw Error("must not execute"); } } });
  const response = await provider.extractItemizedBill("synthetic invoice");
  assert.equal(response.status, "NOT_CONFIGURED");
  assert.equal(response.data, null);
});
test("PDF with a readable page and blank/scanned page falls back to OCR for completeness", async t => {
  const { PDFDocument } = require("pdf-lib");
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const original = await PDFDocument.load(fs.readFileSync(path.join(__dirname,
    "data/evals/phase5a/synthetic-scan.pdf")));
  original.addPage([612,792]); // genuinely blank second physical page
  const bytes = Buffer.from(await original.save());
  let called = 0;
  const p = await processDocument({ id:"mixed-pdf", filename:"mixed.pdf",
    mimeType:"application/pdf", buffer:bytes, nativeText:true,
    provider:{async ocrPdf() {called++;return {model:"mock-all-page-ocr",
      pages:[
        {markdown:"ITEM | X-ray | qty=1 | unit=50.00 | discount=0.00 | tax=0.00 | total=50.00\nGRAND TOTAL 50.00"},
        {markdown:""}]};}} });
  assert.equal(called,1,"one good native page cannot silently cover another blank page");
  assert.equal(p.document.pages.length,2);
  assert.equal(p.document.pages[1].text,"");
  assert.ok(p.proposal.validation.errors.includes("BLANK_OR_UNREADABLE_OCR_PAGE"));
  assert.equal(p.proposal.structured_proposal.unresolved_rows.length,1);
  assert.equal(p.proposal.review_status,"CLAIMANT_REVIEW_REQUIRED");
});
test("native text is eligible for non-bill public Indian tariff pages without a grand total", async t => {
  const {PDFDocument,StandardFonts}=require("pdf-lib");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const pdf=await PDFDocument.create();
  const page=pdf.addPage([612,792]), font=await pdf.embedFont(StandardFonts.Helvetica);
  const lines=["Government CGHS laboratory procedure tariff for public rate sheet",
    "LB022 Bone Marrow Smear Examination 298 350 350 Laboratory Investigation",
    "LB023 Bone Marrow Smear with Iron Stain 680 800 800 Laboratory Investigation",
    "LB024 Bone Marrow Smear Cytochemistry 10200 12000 12000 Laboratory Investigation"];
  lines.forEach((line,i)=>page.drawText(line,{x:25,y:740-i*25,size:10,font}));
  const bytes=Buffer.from(await pdf.save());
  let called=0;
  const result=await processDocument({id:"public-tariff-test",filename:"public.pdf",
    mimeType:"application/pdf",buffer:bytes,nativeText:true,
    kind:"public_medical_tariff_table",
    provider:{async ocrPdf(){called++;throw Error("should use native text layer");}}});
  assert.equal(called,0);
  assert.equal(result.document.extraction.engine,"native-pdftotext");
  assert.equal(result.document.pages[0].physical_page,1);
  assert.match(result.document.pages[0].text,/LB024/);
  assert.equal(result.proposal,null);
});
