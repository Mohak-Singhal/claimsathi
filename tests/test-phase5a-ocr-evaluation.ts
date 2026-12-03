// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULT_CORPUS, evaluateOcrCorpus, extractionMetrics, lineItemDetection, metricCounts, verifyCorpus } = require("../src/phase5a-ocr-evaluation");
const corpus = JSON.parse(fs.readFileSync(DEFAULT_CORPUS, "utf8"));
const truth = "ITEM | Ward bed | qty=2 | unit=1000.00 | discount=0.00 | tax=100.00 | total=2100.00\nITEM | Lab test | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00\nGRAND TOTAL 2600.00";
const fakeProvider = {
  async ocrPdf() { return { text: truth, model: "fixture-fake-ocr", latency_ms: 2, usage: null }; },
  async ocrImage() { return { text: truth, model: "fixture-fake-ocr", latency_ms: 3, usage: null }; },
};

test("synthetic OCR corpus has immutable hashes and clean, rotated, and low-resolution scan strata", () => {
  assert.equal(verifyCorpus(corpus, path.dirname(DEFAULT_CORPUS)), true);
  assert.deepEqual(corpus.fixtures.map((x) => x.quality_stratum), ["clean_rasterized_pdf", "clean_photo", "rotated_90_degrees", "low_resolution_260px"]);
  assert.equal(corpus.synthetic_only, true);
});

test("field metrics count exact matches, wrong values, omissions, and extra OCR lines", () => {
  const expected = [{ description: "CBC", quantity: "1" }, { description: "X-ray", quantity: "1" }];
  const actual = [{ description: "CBC", quantity: "2" }, { description: "Ultrasound", quantity: "1" }, { description: "Extra", quantity: "1" }];
  assert.deepEqual(metricCounts(expected, actual, "description"), { true_positive: 1, false_positive: 2, false_negative: 1, precision: 1/3, recall: 1/2, f1: 0.4 });
  assert.deepEqual(metricCounts(expected, actual, "quantity"), { true_positive: 1, false_positive: 2, false_negative: 1, precision: 1/3, recall: 1/2, f1: 0.4 });
});

test("line item detection accounts for duplicate descriptions and misses", () => {
  const expected = [{ description: "Ward bed" }, { description: "Ward bed" }, { description: "Lab test" }];
  const actual = [{ description: "Ward bed" }, { description: "Ward bed" }, { description: "Other" }];
  assert.deepEqual(lineItemDetection(expected, actual), {
    true_positive: 2, false_positive: 1, false_negative: 1,
    precision: 2 / 3, recall: 2 / 3, f1: 2 / 3,
  });
});

test("per-field OCR and reconciliation results preserve provenance and no silent corrections", async () => {
  const result = await evaluateOcrCorpus({ provider: fakeProvider, modelId: "fixture-only-fake-ocr", modelConfig: { mode: "test-double", deterministic: true } });
  assert.equal(result.fixture_count, 4);
  assert.equal(result.extraction_errors, 0);
  assert.equal(result.status, "SYNTHETIC_ENGINEERING_EVALUATION_NOT_INDEPENDENTLY_VALIDATED");
  assert.equal(result.annotation_independence_verified, false);
  assert.equal(result.field_metrics.description.f1, 1);
  assert.equal(result.line_item_detection.f1, 1);
  assert.equal(result.review_required_count, 4);
  assert.equal(result.failure_rate, 0);
  assert.equal(result.fixtures[0].extracted_text, truth);
  assert.equal(result.field_metrics.unit_price_paise.f1, 1);
  assert.deepEqual(result.reconciliation, { item_count_exact: 4, item_sum_exact: 4, stated_total_exact: 4, reconciliation_status_exact: 4, provenance_valid: true, no_silent_corrections: true });
  assert.ok(result.fixtures.every((x) => x.provenance_valid && x.input_sha256.length === 64));
  assert.ok(result.fixtures.every((x) => x.review_required === true)); // OCR confidence is not calibrated.
});

test("corpus rejects tampered fixture bytes and configuration rejects embedded credentials", async () => {
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "phase5a-"));
  try {
    fs.writeFileSync(path.join(tmp, "f.pdf"), "%PDF-fake");
    const altered = structuredClone(corpus);
    altered.fixtures = [{ ...altered.fixtures[0], path: "f.pdf" }];
    assert.throws(() => verifyCorpus(altered, tmp), /digest mismatch/);
    await assert.rejects(evaluateOcrCorpus({ provider: fakeProvider, modelId: "x", modelConfig: { api_key: "never" } }), /must not contain credentials/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("malformed PDF is captured as extraction failure before the OCR provider is called", async () => {
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "phase5a-malformed-"));
  let calls = 0;
  try {
    const bytes = Buffer.from("not a PDF");
    fs.writeFileSync(path.join(tmp, "malformed.pdf"), bytes);
    const record = { ...corpus.fixtures[0], path: "malformed.pdf", sha256: require("../src/phase5a-ocr-evaluation").sha256(bytes) };
    const localCorpus = { ...corpus, fixtures: [record] };
    const corpusFile = path.join(tmp, "corpus.json");
    fs.writeFileSync(corpusFile, JSON.stringify(localCorpus));
    const result = await evaluateOcrCorpus({ corpusPath: corpusFile, root: tmp,
      provider: { async ocrPdf() { calls++; return { text: truth }; }, async ocrImage() { calls++; return { text: truth }; } },
      modelId: "fixture-only", modelConfig: { mode: "test" } });
    assert.equal(calls, 0);
    assert.equal(result.extraction_errors, 1);
    assert.equal(result.fixtures[0].status, "EXTRACTION_ERROR");
    assert.equal(result.fixtures[0].error, "OCR provider request failed");
    assert.equal(result.fixtures[0].review_required, true);
    assert.equal(result.fixtures[0].provenance_valid, false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("OCR total discrepancy remains visible and is never silently corrected", async () => {
  const wrong = truth.replace("total=2100.00", "total=2200.00");
  const result = await evaluateOcrCorpus({ provider: { async ocrPdf() { return { text: wrong }; }, async ocrImage() { return { text: wrong }; } },
    modelId: "fixture-only-fake-ocr", modelConfig: { mode: "test-double" } });
  assert.equal(result.reconciliation.no_silent_corrections, true);
  assert.equal(result.fixtures[0].reconciliation_metrics.reconciliation_status_exact, false);
  assert.equal(result.fixtures[0].reconciliation_metrics.actual_reconciliation, "DISCREPANCY_REVIEW_REQUIRED");
  assert.equal(result.fixtures[0].parsed_items[0].reported_total_paise, "220000");
  assert.equal(result.fixtures[0].parsed_items[0].discrepancy_paise, "10000");
});


test("field accuracy aligns rows by exact description and penalizes extra or missing lines", () => {
  const expected = [
    { description: "Ward", quantity: "2", reported_total_paise: "20000" },
    { description: "Lab", quantity: "1", reported_total_paise: "5000" },
  ];
  const reversed = [expected[1], expected[0]];
  const swapped = extractionMetrics(expected, reversed);
  assert.equal(swapped.description.f1, 1);
  assert.equal(swapped.quantity.f1, 1);
  assert.equal(swapped.reported_total_paise.f1, 1);
  const wrong = extractionMetrics(expected, [
    { description: "Ward", quantity: "2", reported_total_paise: "30000" },
    { description: "Unknown", quantity: "1", reported_total_paise: "5000" },
  ]);
  assert.deepEqual([wrong.description.true_positive, wrong.description.false_positive, wrong.description.false_negative], [1, 1, 1]);
  assert.deepEqual([wrong.reported_total_paise.true_positive, wrong.reported_total_paise.false_positive, wrong.reported_total_paise.false_negative], [0, 2, 2]);
});
test("PDF raster review creates verifiable page images without changing PDF bytes", async (t) => {
  const cp = require("node:child_process");
  if (cp.spawnSync("pdftoppm", ["-v"], { encoding: "utf8" }).error?.code === "ENOENT") return t.skip("poppler unavailable");
  const { PDFDocument } = require("pdf-lib");
  const { rasterizePdfPages } = require("../src/phase5a-pdf-raster");
  const doc = await PDFDocument.create();
  const originalPng = fs.readFileSync(path.join(PROJECT_ROOT,"data/evals/phase5a/synthetic-photo.png"));
  const png = await doc.embedPng(originalPng);
  doc.addPage([png.width, png.height]).drawImage(png,{ x:0,y:0,width:png.width,height:png.height });
  const pdf = Buffer.from(await doc.save());
  const snapshot = Buffer.from(pdf);
  const actual = await rasterizePdfPages(pdf);
  assert.equal(actual.page_count,1);
  assert.equal(actual.images.length,1);
  assert.match(actual.images[0].sha256,/^[a-f0-9]{64}$/);
  assert.deepEqual(pdf,snapshot);
  assert.equal(actual.images[0].bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
});
test("more complete reconciled PDF raster OCR is a review-only candidate with both original texts retained", () => {
  const { choosePdfOcrReviewCandidate } = require("../src/phase5a-pdf-raster");
  const original = {text:"ITEM | Ward | qty=1 | unit=10.00 | discount=0.00 | tax=0.00 | total=10.00\nGRANDT0TAL 30.00"};
  const alternate = {text:"ITEM | Ward | qty=1 | unit=10.00 | discount=0.00 | tax=0.00 | total=10.00\nITEM | Lab | qty=1 | unit=20.00 | discount=0.00 | tax=0.00 | total=20.00\nGRAND TOTAL 30.00"};
  const before = structuredClone(original);
  const selected = choosePdfOcrReviewCandidate({pdfSha256:"a".repeat(64),primary:original,secondary:alternate});
  assert.equal(selected.selected,"primary");
  assert.equal(selected.review_candidate,"raster_review");
  assert.equal(selected.review_required,true);
  assert.deepEqual(original,before);
  const suspect = {text:alternate.text.replace("GRAND TOTAL 30.00","GRAND TOTAL 31.00")};
  assert.equal(choosePdfOcrReviewCandidate({pdfSha256:"a".repeat(64),primary:original,secondary:suspect}).selected,"primary");
});

test("low-quality hosted image preflight abstains before spending provider credits", async () => {
  const { createSIEProvider } = require("../src/sie-provider");
  const makePngHeader = (w, h) => {
    const b = Buffer.alloc(24);
    Buffer.from("89504e470d0a1a0a", "hex").copy(b);
    b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };
  let calls = 0;
  const client = {
    async getModel() { return { state: "available", inputs: ["image"] }; },
    async estimate() { return { estimated_credits_decimal: "186.000000" }; },
    extract: async () => { calls++; return { data: { text: "SYNTHETIC" } }; }
  };
  const provider = createSIEProvider({
    env: { SIE_BASE_URL: "https://api.superlinked.com", SIE_API_KEY: "synthetic-not-a-secret" },
    client,
  });
  const low = await provider.ocrImage(makePngHeader(260, 86), "png");
  assert.equal(low.quality_hold.status, "RESCAN_REQUIRED");
  assert.equal(low.text, "");
  assert.equal(low.usage, null);
  assert.equal(calls, 0);
  const high = await provider.ocrImage(makePngHeader(1400, 430), "png");
  assert.equal(high.text, "SYNTHETIC");
  assert.equal(calls, 1);
});
