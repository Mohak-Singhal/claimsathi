// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { PDFDocument } = require("pdf-lib");
const { processDocument } = require("../src/ocr-pipeline");
const { score } = require("./evaluate-indian-cghs-rates");
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
const ROOT = path.resolve(__dirname, "../work/ocr-upgrade");
const PDF_SHA = "85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
async function run() {
  const source = await fs.readFile(path.join(ROOT, "indian-cghs-2025.pdf"));
  if (sha(source) !== PDF_SHA) throw Error("ORIGINAL_PDF_HASH_MISMATCH");
  const original = await PDFDocument.load(source, {ignoreEncryption:false});
  if (original.getPageCount() !== 331) throw Error("ORIGINAL_PDF_PAGE_COUNT_CHANGED");
  const selected = await PDFDocument.create();
  const [page] = await selected.copyPages(original, [7]);
  selected.addPage(page);
  const bytes = Buffer.from(await selected.save());
  let hostedCalls = 0;
  const processed = await processDocument({
    id: "cghs-public-official-pdf-page-8",
    filename: "single-page-from-government-cghs-tariff.pdf",
    mimeType: "application/pdf",
    buffer: bytes,
    kind: "public_medical_tariff_table",
    nativeText: true,
    provider: { async ocrPdf() {
      hostedCalls++;
      throw Error("NEVER_DISPATCH_HOSTED_FOR_DIGITAL_SOURCE");
    } }
  });
  if (hostedCalls !== 0 || processed.error_code ||
      processed.document.extraction.engine !== "native-pdftotext" ||
      processed.document.pages.length !== 1 ||
      processed.document.pages[0].physical_page !== 1)
    throw Error("NATIVE_PDF_INTEGRATION_FAILED");
  const outcome = score(processed.document.pages[0].text);
  const report = {
    kind: "PUBLIC_INDIAN_MEDICAL_TARIFF_NATIVE_PDF_PIPELINE_EVALUATION",
    original_pdf_sha256: PDF_SHA, pdf_page_original_index: 8,
    derived_single_page_pdf_sha256: sha(bytes),
    extracted_page_text_sha256: sha(processed.document.pages[0].text),
    pipeline_source_hash_matches_derived_pdf: processed.document.sha256 === sha(bytes),
    pipeline_engine: processed.document.extraction.engine,
    actual_pdf_original_is_real_government_document: true,
    no_personal_patient_bill_data: true,
    benchmark_is_not_an_itemized_hospital_invoice: true,
    original_pdf_page_physical: 8,
    pipeline_page_index_in_derived_pdf: 1,
    hosted_calls: hostedCalls,
    source_authenticated_by_visual_review: false,
    response_requires_human_source_review: processed.document.review_required,
    labels_independently_adjudicated: false,
    score: outcome
  };
  const dest = path.join(ROOT,"cghs-native-pipeline-real-v3.json");
  await fs.writeFile(dest, JSON.stringify(report,null,2)+"\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("CGHS_NATIVE_PIPELINE",JSON.stringify({
    source_hash_valid:report.pipeline_source_hash_matches_derived_pdf,
    exact_rows:outcome.exact_rate_triples,expected_rows:outcome.rows_expected,
    hosted_calls:hostedCalls,source_review_required:report.response_requires_human_source_review
  }));
  console.log("CGHS_NATIVE_PIPELINE_SAVED",dest);
}
if(require.main===module)run().catch(e=>{console.error("CGHS_NATIVE_PIPELINE_FAILED",e.message);process.exitCode=1});
module.exports={run};