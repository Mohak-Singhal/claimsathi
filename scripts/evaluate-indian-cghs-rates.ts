// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Authentic Indian CGHS official 2025 tariff, Annexure I, printed PDF page 8.
 * Ground truth below is human transcribed from the published page image, not
 * generated from the OCR output. This is a rate TABLE, not a hospital invoice.
 * Source: https://nta.esic.gov.in/attachments/circularfile/
 *        CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf
 * No patient data. Local OCR only. Do not interpret as an insurance benefit.
 */
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");
const { processDocument } = require("../src/ocr-pipeline");
const exec = promisify(execFile);
const source = path.resolve(__dirname, "../work/ocr-upgrade/indian-cghs-2025.pdf");
const dir = path.resolve(__dirname, "../work/ocr-upgrade");
const EXPECTED_PDF_SHA256 = "85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
const sha = x => crypto.createHash("sha256").update(x).digest("hex");
// "Non-NABH", "NABH", "Super speciality" INR, independent of quantities,
// taxes, hospital room rates or policy coverage.
const TRUTH = Object.freeze([
  ["LB022",298,350,350], ["LB023",680,800,800],
  ["LB024",10200,12000,12000], ["LB025",247,290,290],
  ["LB026",85,100,100], ["LB027",680,800,800],
  ["LB028",1275,1500,1500], ["LB029",1275,1500,1500],
  ["LB030",1075,1265,1265], ["LB031",2873,3380,3380],
  ["LB032",1105,1300,1300], ["LB033",850,1000,1000],
  ["LB034",850,1000,1000], ["LB035",850,1000,1000],
  ["LB036",77,90,90], ["LB037",170,200,200],
  ["LB038",170,200,200], ["LB039",213,250,250],
  ["LB040",893,1050,1050], ["LB041",1942,2285,2285],
  ["LB042",255,300,300], ["LB043",425,500,500],
  ["LB044",327,385,385], ["LB045",85,100,100],
  ["LB046",255,300,300]
]);

function extractCghsRows(text) {
  const rows = new Map(), ambiguous = [], codeRe = /\b(LB0(?:2[2-9]|3\d|4[0-6]))\b/;
  for (const original of String(text).split(/\r?\n/)) {
    const line = original.trim(), match = codeRe.exec(line);
    if (!match) continue;
    const code = match[1], rest = line.slice(match.index + code.length);
    // Read three adjacent rate columns. Codes and prices are never inferred
    // from a sum or a known tariff; unreadable cells stay null.
    const groups = [...rest.matchAll(/(?:^|\s)(\d{1,6})\s+(\d{1,6})\s+(\d{1,6})(?=\s|$)/g)];
    const triple = groups.length ? groups.at(-1).slice(1,4).map(Number) : null;
    if (rows.has(code)) {
      rows.delete(code);
      ambiguous.push(code);
    } else if (!ambiguous.includes(code)) rows.set(code, {
      code, rates: triple, text_excerpt_sha256: sha(line)
    });
  }
  return { rows, ambiguous };
}
function score(text) {
  const parsed = extractCghsRows(text);
  const byRow = TRUTH.map(([code, ...expected]) => {
    const actual = parsed.rows.get(code)?.rates || null;
    return { code, expected, actual,
      found: parsed.rows.has(code), correct: Boolean(actual && actual.every((x,i) => x === expected[i])),
      component_matches: expected.map((v,i) => actual?.[i] === v) };
  });
  const accepted = byRow.filter(r => r.correct).length;
  return { rows_expected: TRUTH.length, rows_with_code: byRow.filter(r=>r.found).length,
    exact_rate_triples: accepted, exact_rate_cells: byRow.reduce((sum,r) =>
      sum + r.component_matches.filter(Boolean).length,0), rate_cells_expected: TRUTH.length*3,
    row_recall: accepted/TRUTH.length, cell_accuracy: byRow.reduce((sum,r)=>
      sum + r.component_matches.filter(Boolean).length,0)/(TRUTH.length*3),
    ambiguous_codes: parsed.ambiguous, by_row: byRow };
}
async function run() {
  const pdf = await fs.readFile(source);
  if (sha(pdf) !== EXPECTED_PDF_SHA256) throw Error("CGHS_SOURCE_HASH_MISMATCH");
  const { stdout: native } = await exec("pdftotext",
    ["-f", "8", "-l", "8", "-layout", source, "-"],
    { maxBuffer: 1_000_000, timeout: 15000 });
  const raster = path.resolve(dir, "indian-cghs-real-page-8");
  await exec("pdftoppm", ["-f", "8", "-l", "8", "-r", "220",
    "-singlefile", "-png", source, raster], { timeout: 35000 });
  const png = await fs.readFile(raster + ".png");
  const imageHash = sha(png);
  const engines = { native_pdf_text_layout: native };
  const tesseract = {};
  for (const mode of [3, 6, 11]) {
    const started = Date.now();
    const { stdout } = await exec("tesseract",
      [raster + ".png", "stdout", "-l", "eng", "--psm", String(mode)],
      { timeout: 40000, maxBuffer: 1_000_000 });
    engines["tesseract_psm_" + mode] = stdout;
    tesseract["tesseract_psm_" + mode] = { latency_ms: Date.now() - started,
      output_sha256: sha(stdout) };
    console.log("CGHS_LOCAL_OCR", mode, JSON.stringify({
      ...((({ rows_expected, rows_with_code, exact_rate_triples, exact_rate_cells }) =>
        ({rows_expected,rows_with_code,exact_rate_triples,exact_rate_cells}))(score(stdout))),
      latency_ms: tesseract["tesseract_psm_" + mode].latency_ms }));
  }
  const pipeline = await processDocument({
    id: "cghs-public-tariff-page-8", filename: "cghs-tariff-page-8.png",
    mimeType: "image/png", buffer: png, kind: "public_medical_tariff_table",
    expectedPageCount: 1, nativeText: false,
    provider: { async ocrImage() {
      return { text: engines.tesseract_psm_6,
        markdown: engines.tesseract_psm_6, model: "tesseract-local-psm6" };
    } }
  });
  const report = {
    kind: "AUTHENTIC_PUBLIC_INDIAN_MEDICAL_RATE_TABLE_NOT_HOSPITAL_BILL",
    source_url: "https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf",
    source_sha256: sha(pdf), source_page_printed: 8, source_page_pdf_index: 8,
    source_title: "Ministry of Health and Family Welfare CGHS Rate List 2025; Tier I X City semi-private ward",
    original_document_is_real: true, patient_documents_included: false,
    human_transcribed_25_ground_truth_rows: true, independent_annotator_validated: false,
    representative_hospital_bill_invoice: false, pipeline_source_hash_valid: pipeline.document.sha256 === imageHash,
    pipeline_review_required: pipeline.document.review_required,
    extracted_page_sha256: imageHash, raster_dpi: 220,
    labels_are_rates_not_paid_claims: true,
    score_method: "exact CGHS service code + 3 printed monetary columns; absent/ambiguous/unparsed count as misses",
    by_engine: Object.fromEntries(Object.entries(engines).map(([name,text]) =>
      [name, { ...score(text), source_output_sha256: sha(text),
        latency_ms: tesseract[name]?.latency_ms ?? null }])),
    note: "Real Indian public tariffs test local financial-table OCR; not a source of actual hospital invoices. Do not use rates to decide coverage or payability."
  };
  const output = path.resolve(dir,"cghs-real-rates-v1.json");
  await fs.writeFile(output, JSON.stringify(report,null,2)+"\n",
    { flag:"wx",mode:0o600 });
  console.log("CGHS_REAL_REPORT", output);
  await fs.rm(raster+".png",{force:true});
}
if(require.main===module) run().catch(e=>{
  console.error("CGHS_REAL_EVAL_ABORTED",e.message);
  process.exitCode=1;
});
module.exports={TRUTH,extractCghsRows,score};
