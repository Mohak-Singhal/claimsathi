// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// ClaimSathi OCR Phase 1: immutable baseline verification and nonbillable,
// read-only Superlinked model discovery. NEVER call extract/chatCompletions.
// Public government documents and engineering-authored synthetic labels only.
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { promisify } = require("node:util");
const { execFile } = require("node:child_process");
const { PDFDocument } = require("pdf-lib");
const { SIEClient } = require("@superlinked/sie-sdk");
const { buildItemizedRequest } = require("../src/ocr-structured");
const exec = promisify(execFile);
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_PDF = path.join(ROOT, "work/ocr-upgrade/indian-cghs-2025.pdf");
const FROZEN_MANIFEST = path.join(ROOT, "work/phase5a/holdout-v6/manifest.json");
const FROZEN_REPORT = path.join(ROOT, "work/phase5a/final-unseen-v6.json");
const PUBLIC_PDF_SHA = "85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
const FROZEN_MANIFEST_SHA = "f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef";
const IMAGE_MODELS = [
  "lightonai/LightOnOCR-2-1B", "zai-org/GLM-OCR", "lightonai/LightOnOCR-3-4B"
];
const ALL_MODELS = ["docling:ocr", ...IMAGE_MODELS, "Qwen/Qwen3.5-4B",
  "fastino/gliner2-base-v1"];
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const safeCode = error => /^[A-Z][A-Z0-9_]{1,60}$/.test(error?.code || "") ?
  error.code : "MODEL_ROUTE_UNAVAILABLE";
const posixWithin = (folder, file) => {
  const rel = path.relative(folder, file);
  return !!rel && rel !== ".." && !rel.startsWith(".." + path.sep) &&
    !path.isAbsolute(rel);
};
function frozenBaseline(manifestBytes, reportBytes, sourceReader) {
  if (sha(manifestBytes) !== FROZEN_MANIFEST_SHA)
    throw Error("PHASE1_FROZEN_MANIFEST_SHA_MISMATCH");
  const m = JSON.parse(manifestBytes), r = JSON.parse(reportBytes);
  if (m.synthetic_only !== true || r.synthetic_only !== true ||
      !Array.isArray(m.fixtures) || m.fixtures.length !== 4 ||
      !Array.isArray(r.fixtures) || r.fixtures.length !== 4)
    throw Error("PHASE1_FROZEN_CORPUS_SCHEMA_CHANGED");
  const expectedFiles = [];
  for (const record of m.fixtures) {
    const filePath = path.resolve(path.dirname(FROZEN_MANIFEST), record.path);
    if (!posixWithin(path.dirname(FROZEN_MANIFEST), filePath))
      throw Error("PHASE1_FIXTURE_PATH_ESCAPE");
    const image = sourceReader(filePath);
    if (sha(image) !== record.sha256) throw Error("PHASE1_FIXTURE_HASH_CHANGED");
    const archived = r.fixtures.find(f => f.id === record.id);
    if (!archived || archived.input_sha256 !== record.sha256)
      throw Error("PHASE1_HISTORICAL_REPORT_CHANGED");
    expectedFiles.push({
      id: record.id, source_sha256: record.sha256,
      quality_stratum: record.quality_stratum,
      expected_rows: record.ground_truth.items.length,
      historical_measured_status: archived.status
    });
  }
  const archivedCounts = r.line_item_detection;
  const tp = r.fixtures.reduce((x, f) => x + f.line_item_detection.true_positive, 0);
  const fp = r.fixtures.reduce((x, f) => x + f.line_item_detection.false_positive, 0);
  const fn = r.fixtures.reduce((x, f) => x + f.line_item_detection.false_negative, 0);
  if (tp !== archivedCounts.true_positive || fp !== archivedCounts.false_positive ||
      fn !== archivedCounts.false_negative || tp + fn !== 8 ||
      r.quality_hold_count !== 1)
    throw Error("PHASE1_HISTORICAL_METRICS_INCONSISTENT");
  const documentTotals = {
    correct_item_sums: r.fixtures.filter(x =>
      x.reconciliation_metrics.item_sum_exact === true).length,
    correct_stated_totals: r.fixtures.filter(x =>
      x.reconciliation_metrics.stated_total_exact === true).length
  };
  if (documentTotals.correct_item_sums !== r.reconciliation.item_sum_exact ||
      documentTotals.correct_stated_totals !== r.reconciliation.stated_total_exact)
    throw Error("PHASE1_HISTORICAL_TOTALS_INCONSISTENT");
  return {
    classification: "PREVIOUS_HOSTED_INFERENCE_SYNTHETIC_NOT_INDEPENDENT",
    report_sha256: sha(reportBytes),
    manifest_sha256: sha(manifestBytes),
    exact_expected_rows: tp + fn,
    true_positive: tp, false_positive: fp, false_negative: fn,
    precision: tp + fp ? tp / (tp + fp) : 0,
    recall: tp / (tp + fn),
    f1: tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : 0,
    document_count: r.fixture_count,
    quality_hold_count: r.quality_hold_count,
    exact_document_item_sums: documentTotals.correct_item_sums,
    exact_document_stated_totals: documentTotals.correct_stated_totals,
    all_cases_in_denominator: true,
    independent_patient_bill_benchmark: false,
    fixtures: expectedFiles
  };
}
function modelMetadata(model, info) {
  if (!info || info.name !== model)
    return { model, status: "MODEL_DETAILS_NOT_VERIFIED" };
  return {
    model, status: info.state === "available" ? "AVAILABLE_METADATA_ONLY" :
      "NOT_CURRENTLY_AVAILABLE",
    state: info.state || null, inputs: Array.isArray(info.inputs) ? info.inputs : [],
    outputs: Array.isArray(info.outputs) ? info.outputs : [],
    profiles: Object.keys(info.profiles || {}),
    model_revision: info.revision || null,
    release_date: info.releaseDate || null,
    json_schema_capable: Array.isArray(info.capabilities?.grammar) &&
      info.capabilities.grammar.includes("json_schema")
  };
}
function quoteSummary(model, body, quote, source) {
  const amount = Number(quote?.estimated_credits_decimal ?? quote?.estimated_credits);
  if (!Number.isFinite(amount) || amount < 0)
    return { model, status: "INVALID_OR_UNBOUNDED_QUOTE", source };
  return { model, status: "NONBILLABLE_ROUTE_AND_RATE_QUOTED",
    source, conservative_credits_ceiling: String(quote.estimated_credits_decimal ??
      quote.estimated_credits),
    rate_book_version: quote.rate_book_version || null,
    rate_book_digest: quote.rate_book_digest || null,
    request_sha256: sha(Buffer.from(JSON.stringify(body))),
    inference_dispatched: false, charged_credits: 0 };
}
function choiceStatus(models, quotes, providerRecommendation, baseline) {
  return {
    baseline_verified: baseline.true_positive === 6 && baseline.false_negative === 2 &&
      baseline.document_count === 4,
    primary_models_available: ["docling:ocr", "lightonai/LightOnOCR-2-1B"]
      .every(m => models[m]?.status === "AVAILABLE_METADATA_ONLY"),
    primary_models_routable_and_quoted: ["docling:ocr", "lightonai/LightOnOCR-2-1B"]
      .every(m => quotes[m]?.status === "NONBILLABLE_ROUTE_AND_RATE_QUOTED"),
    provider_has_comparative_ocr_evidence: providerRecommendation?.basis === "ranked",
    genuine_indian_bill_accuracy_verified: false,
    new_hosted_ocr_images_measured: 0,
    itemized_hosted_output_compatibility_verified: false,
    fully_signed_off_for_production: false
  };
}
function renderReport(report) {
  const lines = [
    "# OCR Phase 1 — Frozen baseline and live model discovery",
    "",
    "Status: " + report.phase1_status +
      ". This is a development model-selection record, **not clinical or production approval**.",
    "",
    "## Verified baseline",
    "",
    "Earlier archived *hosted* synthetic runs: " +
      report.baseline.true_positive + " TP / " + report.baseline.false_positive +
      " FP / " + report.baseline.false_negative + " FN on " +
      report.baseline.exact_expected_rows + " rows from " +
      report.baseline.document_count + " source files.",
    "Precision " + (100 * report.baseline.precision).toFixed(1) + "%, recall " +
      (100 * report.baseline.recall).toFixed(1) + "%, F1 " +
      (100 * report.baseline.f1).toFixed(1) + "%; exact item sums " +
      report.baseline.exact_document_item_sums + "/4, stated totals " +
      report.baseline.exact_document_stated_totals + "/4. One low-quality hold " +
      "remains in the full denominator.",
    "",
    "Manifest SHA-256: " + report.baseline.manifest_sha256,
    "Old hosted report SHA-256: " + report.baseline.report_sha256,
    "",
    "## Serverless catalogue and nonbillable model/route estimates",
    "",
    "| Model | Listed inputs | Provider metadata | Conservative quote (credits) |",
    "|---|---|---|---:|"
  ];
  for (const name of ALL_MODELS) {
    const model = report.models[name], quote = report.quotes[name];
    lines.push("| " + name + " | " + (model?.inputs || []).join(", ") + " | " +
      (model?.status || "UNAVAILABLE") + " | " +
      (quote?.conservative_credits_ceiling ?? quote?.status ?? "Not quoted") + " |");
  }
  lines.push("",
    "Quotes are *potential reservation ceilings*, not actual charges, quality " +
      "scores, or proof that inference works. This run dispatched **zero** OCR/chat " +
      "inference requests.",
    "",
    "Provider read-only recommendation: fast = " +
      (report.provider_recommendation?.fast?.runtime_id || "unavailable") +
      ", best = " +
      (report.provider_recommendation?.best?.runtime_id || "unavailable") +
      "; evidence basis = " + (report.provider_recommendation?.basis || "unavailable") + ".",
    "",
    "## Provisional configuration selection",
    "",
    "- Native PDF text first when complete and source-linked; **docling:ocr** " +
      "as the scanned/partial PDF fallback. Budget controls and source review remain necessary.",
    "- **lightonai/LightOnOCR-2-1B** is the existing primary image-OCR default, " +
      "and the provider's general-benchmark best recommendation.",
    "- **zai-org/GLM-OCR** is a lower-quoted image review alternative, not a " +
      "verified upgrade in actual Indian hospital-bill accuracy.",
    "- **Qwen/Qwen3.5-4B** supports JSON-schema grammar in model metadata; " +
      "the structured-chat request was priced but no output was generated.",
    "",
    "## Remaining gates",
    "",
    "No independent genuine Indian itemized hospital bill gold labels were supplied. " +
      "Phase 1 engineering baselining and catalogue discovery are performed, " +
      "but hosted candidates are NOT newly measured against original source images. " +
      "The 95%/99% targets remain unproven on genuine bills.",
    "",
    "Sources: archived synthetic holdout, public 2025 Government of India CGHS PDF; " +
      "Superlinked authenticated metadata, recommendation and estimate endpoints. " +
      "Only the public government source page and synthetic text were sent to " +
      "the nonbillable estimate route; no private patient images or records were sent.",
    ""
  );
  return lines.join("\n");
}
async function main() {
  const prefix = process.argv[2] || "phase1-live-discovery-v1";
  if (!/^phase1-[a-z0-9-]{4,56}$/.test(prefix)) throw Error("PHASE1_OUTPUT_NAME_INVALID");
  const outputDir = path.join(ROOT, "work/ocr-upgrade");
  const jsonPath = path.join(outputDir, prefix + ".json");
  const mdPath = path.join(outputDir, prefix + ".md");
  if (fs.existsSync(jsonPath) || fs.existsSync(mdPath))
    throw Error("PHASE1_OUTPUT_ALREADY_EXISTS");
  if (sha(fs.readFileSync(PUBLIC_PDF)) !== PUBLIC_PDF_SHA)
    throw Error("PUBLIC_CGHS_PDF_SOURCE_HASH_CHANGED");
  const baseline = frozenBaseline(fs.readFileSync(FROZEN_MANIFEST),
    fs.readFileSync(FROZEN_REPORT), p => fs.readFileSync(p));
  if (!process.env.SIE_API_KEY && fs.existsSync(path.join(ROOT, ".env.local")))
    process.loadEnvFile(path.join(ROOT, ".env.local"));
  const base = process.env.SIE_BASE_URL || "https://api.superlinked.com";
  if (base !== "https://api.superlinked.com" || !process.env.SIE_API_KEY)
    throw Error("OFFICIAL_SIE_CREDENTIALS_REQUIRED_FOR_DISCOVERY");
  const client = new SIEClient(base, { apiKey: process.env.SIE_API_KEY, timeoutMs: 18000 });
  const models = {};
  for (const model of ALL_MODELS) {
    try { models[model] = modelMetadata(model, await client.getModel(model)); }
    catch (e) { models[model] = { model, status: "MODEL_DETAILS_REQUEST_FAILED",
      error_code: safeCode(e) }; }
  }
  let providerRecommendation = null;
  try {
    const r = await client.recommend("ocr");
    providerRecommendation = {
      task: r.task, basis: r.basis,
      shared_benchmarks: Array.isArray(r.shared_benchmarks) ? r.shared_benchmarks : [],
      fast: r.fast ? { runtime_id: r.fast.runtime_id,
        quality_ref: r.fast.quality_ref || null, profile: r.fast.profile || null } : null,
      best: r.best ? { runtime_id: r.best.runtime_id,
        quality_ref: r.best.quality_ref || null, profile: r.best.profile || null } : null
    };
  } catch(e) { providerRecommendation = { error_code: safeCode(e) }; }
  const temp = await fsp.mkdtemp(path.join(os.tmpdir(), "claimsathi-phase1-"));
  const quotes = {};
  const quoteOne = async (model, endpoint, body, source) => {
    if (models[model]?.status !== "AVAILABLE_METADATA_ONLY") {
      quotes[model] = { model, status: "MODEL_UNAVAILABLE_NOT_QUOTED" }; return;
    }
    try {
      const q = await client.estimate(endpoint, body);
      quotes[model] = quoteSummary(model, body, q, source);
    } catch(e) { quotes[model] = { model, status: "QUOTE_UNAVAILABLE",
      error_code: safeCode(e), source, inference_dispatched: false }; }
  };
  let pageImage, onePagePdf;
  try {
    await fsp.chmod(temp, 0o700);
    const imgPath = path.join(temp, "public-cghs-page-8");
    await exec("pdftoppm", ["-f","8","-l","8","-r","180","-singlefile",
      "-png",PUBLIC_PDF,imgPath], {timeout:35000,maxBuffer:1000000});
    pageImage = await fsp.readFile(imgPath + ".png");
    if (pageImage.length > 8 * 1024 * 1024 ||
        pageImage.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
      throw Error("PUBLIC_CGHS_RASTER_INVALID");
    const doc = await PDFDocument.load(fs.readFileSync(PUBLIC_PDF));
    if (doc.getPageCount() !== 331) throw Error("PUBLIC_CGHS_PAGE_COUNT_CHANGED");
    const single = await PDFDocument.create();
    const [page] = await single.copyPages(doc, [7]);
    single.addPage(page);
    onePagePdf = Buffer.from(await single.save());
    for (const model of IMAGE_MODELS) {
      const body = { items: [{ images: [{
        data: pageImage.toString("base64"), format: "png" }] }] };
      await quoteOne(model,"/v1/extract/" + encodeURIComponent(model), body,
        "PUBLIC_CGHS_2025_ORIGINAL_PDF_PAGE_8_RASTER_180_DPI");
    }
    await quoteOne("docling:ocr", "/v1/extract/" +
      encodeURIComponent("docling:ocr"), { items: [{ document: {
        data: onePagePdf.toString("base64"), format: "pdf" } }] },
      "PUBLIC_CGHS_2025_ONE_PAGE_DERIVED_PDF");
    const synthetic = "ITEM | X-ray | qty=1 | unit=250.00 | " +
      "discount=0.00 | tax=0.00 | total=250.00\nGRAND TOTAL 250.00";
    const request = buildItemizedRequest("Qwen/Qwen3.5-4B", synthetic);
    await quoteOne("Qwen/Qwen3.5-4B","/v1/chat/completions",request,
      "ENGINEERING_GENERATED_SYNTHETIC_OCR_TEXT");
    quotes["fastino/gliner2-base-v1"] = { model:"fastino/gliner2-base-v1",
      status:"SUMMARY_ONLY_NOT_PHASE1_OCR_CANDIDATE" };
  } finally {
    await fsp.rm(temp, {recursive:true,force:true});
  }
  const validation = choiceStatus(models,quotes,providerRecommendation,baseline);
  const report = {
    schema_version: "1.0", run_at: new Date().toISOString(),
    phase: "OCR_PHASE_1_FROZEN_BASELINE_MODEL_DISCOVERY",
    phase1_status: validation.baseline_verified && validation.primary_models_available &&
      validation.primary_models_routable_and_quoted &&
      validation.provider_has_comparative_ocr_evidence ?
      "PHASE1_ENGINEERING_BASELINE_AND_DISCOVERY_COMPLETE_NOT_ACCURACY_ACCEPTED" :
      "PHASE1_DISCOVERY_INCOMPLETE",
    runtime: {node:process.version,sie_sdk:JSON.parse(fs.readFileSync(path.join(ROOT,
      "node_modules/@superlinked/sie-sdk/package.json"),"utf8")).version,
      base_url:"https://api.superlinked.com"},
    inference_calls: 0, credits_debited: 0,
    source_data: {cg_hs_pdf_sha256:PUBLIC_PDF_SHA,
      raster_image_sha256:sha(pageImage),raster_dpi:180,
      derived_one_page_pdf_sha256:sha(onePagePdf),
      patient_or_private_records_used:false,
      original_public_pdf_used_for_inference:false,
      original_public_pdf_used_for_estimate:true},
    baseline, models, provider_recommendation:providerRecommendation,quotes,validation,
    provisional_model_selection: {
      PDF_NATIVE:"Poppler native complete-text first; otherwise docling:ocr",
      IMAGE_PRIMARY:"lightonai/LightOnOCR-2-1B",
      IMAGE_REVIEW_ALTERNATIVE:"zai-org/GLM-OCR",
      ITEMIZED_MODEL_CANDIDATE:"Qwen/Qwen3.5-4B (grammar metadata + estimate only)",
      decision_status:"PROVISIONAL_GENERAL_OCR_NOT_VALIDATED_ON_INDIAN_HOSPITAL_BILLS"
    },
    limits: [
      "NONBILLABLE_QUOTES_NOT_EQUIVALENT_TO_LIVE_INFERENCE_OUTPUT_CONTRACT",
      "SOURCE_PDF_VS_IMAGE_ROUTE_CREDIT_QUOTES_NOT_DIRECTLY_COMPARABLE",
      "CATALOGUE_EVIDENCE_NOT_INDIAN_HOSPITAL_BILL_EVIDENCE",
      "NO_NEW_HOSTED_OCR_EXECUTED",
      "NO_INDEPENDENT_GENUINE_HOSPITAL_BILL_ANNOTATIONS",
      "SOURCE_PROVENANCE_NOT_AUTHENTICATED_BY_INFERENCE"
    ]
  };
  await fsp.mkdir(outputDir,{recursive:true,mode:0o700});
  await fsp.writeFile(jsonPath,JSON.stringify(report,null,2) + "\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  await fsp.writeFile(mdPath,renderReport(report),
    {encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("PHASE1_DISCOVERY_STATUS",report.phase1_status);
  console.log("PHASE1_HISTORICAL_BASELINE",JSON.stringify({
    tp:baseline.true_positive,fp:baseline.false_positive,fn:baseline.false_negative,
    recall:baseline.recall}));
  console.log("PHASE1_PROVIDER_RECOMMENDATION",JSON.stringify(providerRecommendation));
  console.log("PHASE1_QUOTE_SUMMARY",JSON.stringify(Object.fromEntries(
    Object.entries(quotes).map(([model,q])=>[model,{
      status:q.status,credits:q.conservative_credits_ceiling||null,
      rate_book_version:q.rate_book_version||null}]))));
  console.log("PHASE1_RESULTS_SAVED",jsonPath,mdPath);
  return report;
}
if(require.main===module)main().catch(e=>{
  console.error("PHASE1_DISCOVERY_FAILED",
    /^[A-Z][A-Z0-9_]{3,100}$/.test(e.message||"")?e.message:"DISCOVERY_ERROR");
  process.exitCode=1;
});
module.exports={frozenBaseline,modelMetadata,quoteSummary,choiceStatus,
  renderReport,sha,ALL_MODELS,IMAGE_MODELS};