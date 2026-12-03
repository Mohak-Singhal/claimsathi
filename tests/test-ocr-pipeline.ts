// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { processDocument, buildTypedBillProposal } = require("../src/ocr-pipeline");
const { createSIEProvider } = require("../src/sie-provider");
const { buildBillReview, applyBillReview } = require("../src/bill-review");
const { parseNativePdfFields, nativePdfFieldEvidence } = require("../src/document-intelligence");
const png = Buffer.from("89504e470d0a1a0a", "hex");
async function syntheticScan(text = "Scan fee | qty=1 | unit=70.00 | discount=0.00 | tax=0.00 | total=70.00") {
  const sharp = require("sharp");
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="240"><rect width="100%" height="100%" fill="white"/><text x="35" y="125" font-family="Arial" font-size="26" fill="black">${escaped}</text></svg>`);
  return Buffer.from(await sharp(svg).png().toBuffer());
}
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
  const pdf = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/phase5a/synthetic-scan.pdf"));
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
test("fictional Case 4/5 PDFs use native text and literal source fields without OCR calls", async t => {
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const cases = [
    ["case-04-duplicate-settlement", "current-bill.pdf", "hospital_bill", { invoice_number:"WPH-7781", hospital:"Willow Park Hospital", total_bill_rupees:"21750.00" }],
    ["case-04-duplicate-settlement", "previous-settlement.pdf", "prior_settlement", { invoice_number:"WPH-7781", hospital:"Willow Park Hospital", reimbursed_rupees:"21750.00" }],
    ["case-05-partial-settlement", "bill.pdf", "hospital_bill", { invoice_number:"JB-55102", hospital:"Juniper Bay Hospital", patient_name:"Mira Das", total_bill_rupees:"64000.00" }],
    ["case-05-partial-settlement", "policy-schedule.pdf", "policy_schedule", { policy_number:"SYN-POL-MD-0005", uin:"SYN-UIN-2026-005", patient_name:"Mira Das" }],
    ["case-05-partial-settlement", "settlement-statement.pdf", "settlement_statement", { invoice_number:"JB-55102", reimbursed_rupees:"58000.00" }],
  ];
  for (const [folder, filename, kind, expected] of cases) {
    const buffer = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/m2", folder, filename));
    const result = await processDocument({ id: filename, filename, mimeType:"application/pdf", buffer,
      kind, nativeText:true, provider:{ async ocrPdf(){throw Error("no OCR");} } });
    assert.equal(result.error_code, null, filename);
    assert.equal(result.document.extraction.engine, "native-pdftotext", filename);
    assert.equal(result.document.sha256.length, 64);
    assert.equal(result.document.pages[0].physical_page, 1);
    const evidence = nativePdfFieldEvidence(result.document.pages[0].text,
      { sourceSha256: result.document.sha256 });
    for (const [field, value] of Object.entries(expected)) {
      assert.equal(evidence[field]?.value, value, `${filename}:${field}`);
      assert.equal(evidence[field]?.source_sha256, result.document.sha256);
      assert.equal(evidence[field]?.page, 1);
      assert.match(evidence[field]?.source_quote || "", /:/);
      assert.equal(evidence[field]?.coordinates, null);
      assert.equal(evidence[field]?.verification_status,
        "NATIVE_TEXT_OCCURRENCE_REQUIRES_VISIBLE_SOURCE_REVIEW");
    }
    assert.deepEqual(parseNativePdfFields(result.document.pages[0].text),
      { ...parseNativePdfFields(result.document.pages[0].text), ...expected }, filename);
    assert.equal(result.document.review_required, true, "native PDF text is always review-required");
  }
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
test("offline PDF processing holds image-only pages without invoking OCR providers", async () => {
  let calls = 0;
  const buffer = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/m2/case-04-duplicate-settlement/current-bill.pdf"));
  const result = await processDocument({ id:"offline-no-text", filename:"bill.pdf",
    mimeType:"application/pdf", buffer, nativeText:false, allowHosted:false,
    provider:{ async ocrPdf(){ calls++; throw Error("hosted OCR must not run"); } } });
  assert.equal(result.error_code, "OFFLINE_NATIVE_TEXT_UNAVAILABLE");
  assert.equal(result.document.review_required, true);
  assert.equal(calls, 0);
});
test("conflicting native PDF totals abstain and keep monetary field evidence empty", () => {
  const { nativePdfFieldEvidence } = require("../src/document-intelligence");
  const text = "Invoice: X-1\nTotal: INR 64,000.00\nGrand Total: INR 63,500.00";
  assert.equal(parseNativePdfFields(text).total_bill_rupees, null);
  assert.equal(nativePdfFieldEvidence(text,{sourceSha256:"a".repeat(64)}).total_bill_rupees,null);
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
test("mixed PDF keeps native page text and OCRs only the scan-only physical page", async t => {
  const { PDFDocument } = require("pdf-lib");
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const original = await PDFDocument.load(fs.readFileSync(path.join(PROJECT_ROOT,
    "data/evals/phase5a/synthetic-scan.pdf")));
  const scan = await syntheticScan();
  const embedded = await original.embedPng(scan);
  const scanPage = original.addPage([612,792]);
  scanPage.drawImage(embedded, { x: 50, y: 300, width: 500, height: 110 });
  const bytes = Buffer.from(await original.save());
  const routed = [];
  const p = await processDocument({ id:"mixed-pdf", filename:"mixed.pdf",
    mimeType:"application/pdf", buffer:bytes, nativeText:true,
    provider:{async ocrPdf() { throw Error("whole-document PDF OCR is not a mixed-page fallback"); },
      async ocrPdfPages(pdf, pages) {
        routed.push({ pdf, pages });
        return { model:"zai-org/GLM-OCR", latency_ms:7,
          usage:{page_receipts:[{physical_page:2}]},
          quote:{estimated_credits:"25.000000"},
          ocr_audit:{mode:"MOCK_QUOTED_PAGE_OCR"},
          pages:[{physical_page:2, text:"ITEM | Scan fee | qty=1 | unit=70.00 | discount=0.00 | tax=0.00 | total=70.00",
            raster_sha256:"a".repeat(64), raster_width_px:420, raster_height_px:560}] };
      }} });
  assert.equal(routed.length,1);
  assert.deepEqual(routed[0].pages,[2],"only scan-only physical page is routed to SIE OCR");
  assert.equal(p.document.pages.length,2);
  assert.equal(p.document.pages[0].extraction_method,"native-pdftotext");
  assert.match(p.document.pages[0].text,/GRAND TOTAL/);
  assert.equal(p.document.pages[1].physical_page,2);
  assert.equal(p.document.pages[1].extraction_method,"sie_glm_ocr_page");
  assert.match(p.document.pages[1].text,/Scan fee/);
  assert.equal(p.document.pages[1].source_sha256,p.document.sha256);
  assert.equal(p.document.pages[1].raster_sha256,"a".repeat(64));
  assert.equal(p.document.pages[1].model,"zai-org/GLM-OCR");
  assert.equal(p.document.quality_hold,null);
  assert.equal(p.proposal.human_confirmation_required,true);
});
test("offline mixed PDF holds scan-only page without calling either hosted OCR method", async t => {
  const { PDFDocument } = require("pdf-lib");
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const original=await PDFDocument.load(fs.readFileSync(path.join(PROJECT_ROOT,"data/evals/phase5a/synthetic-scan.pdf")));
  const pngBytes=await syntheticScan();
  const image=await original.embedPng(pngBytes), page=original.addPage([612,792]);
  page.drawImage(image,{x:40,y:300,width:500,height:110});
  const bytes=Buffer.from(await original.save()); let calls=0;
  const result=await processDocument({id:"offline-mixed",filename:"mixed.pdf",mimeType:"application/pdf",
    buffer:bytes,nativeText:true,allowHosted:false,provider:{
      async ocrPdf(){calls++;},async ocrPdfPages(){calls++;}
    }});
  assert.equal(calls,0);
  assert.equal(result.error_code,"OFFLINE_MIXED_PDF_PAGE_OCR_REQUIRED");
  assert.equal(result.document.pages[0].extraction_method,"native-pdftotext");
  assert.equal(result.document.pages[1].text,"");
  assert.equal(result.document.pages[1].physical_page,2);
  assert.equal(result.document.quality_hold.code,result.error_code);
  assert.equal(result.document.sha256.length,64);
});
test("mixed PDF never silently invokes whole-PDF OCR when page OCR is unconfigured", async t => {
  const { PDFDocument } = require("pdf-lib");
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const original=await PDFDocument.load(fs.readFileSync(path.join(PROJECT_ROOT,"data/evals/phase5a/synthetic-scan.pdf")));
  const pngBytes=await syntheticScan();
  const image=await original.embedPng(pngBytes), page=original.addPage([612,792]);
  page.drawImage(image,{x:40,y:300,width:500,height:110});
  let calls=0;
  const result=await processDocument({id:"unconfigured-mixed",filename:"mixed.pdf",mimeType:"application/pdf",
    buffer:Buffer.from(await original.save()),nativeText:true,provider:{async ocrPdf(){calls++;}}});
  assert.equal(calls,0);
  assert.equal(result.error_code,"PDF_PAGE_IMAGE_OCR_NOT_CONFIGURED");
  assert.equal(result.document.pages[0].text.length>0,true);
  assert.equal(result.document.pages[1].text,"");
});
test("conflicting weak text-layer candidate remains separate and blocks bill parsing", async t => {
  const { PDFDocument } = require("pdf-lib");
  const fs = require("node:fs"), path = require("node:path");
  try { require("node:child_process").execFileSync("pdftotext", ["-v"], {stdio:"ignore"}); }
  catch { t.skip("Poppler pdftotext not installed"); return; }
  const original=await PDFDocument.load(fs.readFileSync(path.join(PROJECT_ROOT,"data/evals/phase5a/synthetic-scan.pdf")));
  const pngBytes=await syntheticScan("Total 100.00");
  const image=await original.embedPng(pngBytes), page=original.addPage([612,792]);
  page.drawImage(image,{x:40,y:300,width:500,height:110});
  page.drawText("Total 999.00",{x:30,y:30,size:8}); // weak, conflicting text-layer fragment
  const result=await processDocument({id:"conflict-mixed",filename:"mixed.pdf",mimeType:"application/pdf",
    buffer:Buffer.from(await original.save()),nativeText:true,provider:{async ocrPdfPages(){
      return {model:"zai-org/GLM-OCR",pages:[{physical_page:2,text:"Total 100.00"}]};
    }}});
  assert.equal(result.error_code,"PDF_PAGE_TEXT_CANDIDATE_CONFLICT_REVIEW_REQUIRED");
  const conflict=result.document.pages[1];
  assert.equal(conflict.text,"");
  assert.match(conflict.source_text_candidate,/999\.00/);
  assert.equal(conflict.alternate_ocr_candidate.text,"Total 100.00");
  assert.equal(result.proposal,null);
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
