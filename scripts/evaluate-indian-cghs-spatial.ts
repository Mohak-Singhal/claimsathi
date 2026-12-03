// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { TRUTH } = require("./evaluate-indian-cghs-rates");
const { parseTesseractTsv, reconstructSpatialRateRows } = require("../src/ocr-spatial");
const exec = promisify(execFile);
const ROOT = path.resolve(__dirname, "../work/ocr-upgrade");
const SOURCE = path.join(ROOT, "indian-cghs-2025.pdf");
const SOURCE_SHA256 = "85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
const sha = input => crypto.createHash("sha256").update(input).digest("hex");
async function run() {
  if (sha(await fs.readFile(SOURCE)) !== SOURCE_SHA256)
    throw Error("SOURCE_IMAGE_CHANGED");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "claimsathi-spatial-"));
  try {
    await fs.chmod(dir, 0o700);
    const base = path.join(dir, "public-page");
    await exec("pdftoppm", ["-f", "8", "-l", "8", "-r", "220",
      "-singlefile", "-png", SOURCE, base], { timeout: 35000 });
    // Dimensions from actual PNG header, not benchmark labels.
    const bytes = await fs.readFile(base + ".png");
    if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
      throw Error("OCR_SPATIAL_IMAGE_FORMAT");
    const imageWidth = bytes.readUInt32BE(16), imageHeight = bytes.readUInt32BE(20);
    const results = {};
    for (const mode of [3, 6, 11]) {
      const start = Date.now();
      const { stdout } = await exec("tesseract", [base + ".png", "stdout",
        "--psm", String(mode), "tsv"], { maxBuffer: 3 * 1024 * 1024, timeout: 45000 });
      const words = parseTesseractTsv(stdout, { imageWidth, imageHeight });
      const reconstructed = reconstructSpatialRateRows(words, { imageWidth, imageHeight });
      const byCode = new Map(), duplicates = new Set();
      for (const row of reconstructed.rows) {
        if (byCode.has(row.proposed_code)) duplicates.add(row.proposed_code);
        byCode.set(row.proposed_code, row);
      }
      const evaluated = TRUTH.map(([code, ...expected]) => {
        const row = byCode.get(code);
        const amounts = row?.amount_strings?.map(Number) || null;
        const ratesExact = Boolean(amounts?.length === 3 &&
          amounts.every((num, i) => num === expected[i]));
        const codeRawExact = row?.code_status === "SOURCE_TOKEN_EXACT";
        const nonDuplicated = !duplicates.has(code);
        return { code, expected, raw_ocr_token: row?.raw_code || null,
          source_code_exact: Boolean(codeRawExact),
          status: row?.status || "SOURCE_ROW_NOT_FOUND",
          amounts: amounts, amounts_exact: ratesExact && nonDuplicated,
          exact_raw_code_and_rates: ratesExact && nonDuplicated && codeRawExact,
          contains_proposed_code_alias: Boolean(row && !codeRawExact),
          bbox: row ? { code: row.anchor_bbox, rates: row.amount_bboxes } : null };
      });
      results["tesseract_psm_" + mode] = {
        input_image_sha256: sha(bytes), source_page: 8,
        source_word_count: words.length,
        recognized_code_tokens: reconstructed.anchor_count,
        exact_printed_rate_triples: evaluated.filter(x => x.amounts_exact).length,
        exact_printed_rate_cells: evaluated.reduce((sum, row) =>
          sum + (row.amounts || []).filter((amount,i) => amount === row.expected[i]).length, 0),
        exact_code_and_rate_triples_without_alias: evaluated.filter(x => x.exact_raw_code_and_rates).length,
        original_code_alias_review_required: evaluated.filter(x => x.contains_proposed_code_alias).length,
        unmatched_codes: evaluated.filter(x => !x.raw_ocr_token).length,
        duplicate_code_candidates: [...duplicates],
        latency_ms: Date.now() - start,
        rows: evaluated,
        all_source_geometry_unverified: true,
        source_review_required: true
      };
      const s = results["tesseract_psm_" + mode];
      console.log("SPATIAL_CGHS_MODE", mode,
        JSON.stringify({ exact_rates:s.exact_printed_rate_triples,
          exact_code_and_rates:s.exact_code_and_rate_triples_without_alias,
          alias_review_required:s.original_code_alias_review_required,
          unmatched:s.unmatched_codes, latency_ms:s.latency_ms }));
    }
    const report = {
      benchmark: "REAL_PUBLIC_INDIAN_CGHS_PDF_TABLE_SPATIAL_LAYOUT_DIAGNOSTIC",
      source_pdf_sha256: SOURCE_SHA256,
      source_page_pdf_index: 8,
      source_image_sha256: sha(bytes),
      source_url: "https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf",
      source_is_patient_invoice: false,
      is_real_government_document: true,
      manually_transcribed_ground_truth_rows: 25,
      row_labels_independently_annotated: false,
      hosted_ocr_inference_count: 0,
      method: "Tesseract TSV word boxes, row anchors, noncontiguous source word positions; constrained code-O/0 alias is marked unverified",
      ground_truth_used_for_extraction: false,
      source_confidence_is_calibrated: false,
      by_engine: results
    };
    await fs.writeFile(path.join(ROOT, "cghs-spatial-real-v2.json"),
      JSON.stringify(report, null, 2) + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
    console.log("SPATIAL_CGHS_REPORT_SAVED", path.join(ROOT, "cghs-spatial-real-v2.json"));
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
if (require.main === module) run().catch(e => {
  console.error("SPATIAL_CGHS_EVALUATION_FAILED", e?.message || "unknown");
  process.exitCode = 1;
});
module.exports = { run };