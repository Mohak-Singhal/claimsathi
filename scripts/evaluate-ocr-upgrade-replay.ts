// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Replays HISTORICAL hosted OCR TEXT against parsers only. This does NOT call
// SIE, prove image recognition accuracy, or alter historical evaluation files.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { parseBillText } = require("../src/document-intelligence");
const { tokenizeLayout } = require("../src/ocr-layout");
const { verifyLayoutBill, toItem } = require("../src/ocr-verification");
const { lineItemDetection, extractionMetrics } = require("../src/phase5a-ocr-evaluation");
const { assessOcrAcceptance } = require("../src/ocr-acceptance");
const root = path.resolve(__dirname, "..");
const historyPath = path.join(root, "work/phase5a/final-unseen-v6.json");
const manifestPath = path.join(root, "work/phase5a/holdout-v6/manifest.json");
const replayName = process.argv[2] || "replay-v2";
if (!/^replay-v[0-9]+$/.test(replayName)) throw Error("REPLAY_OUTPUT_NAME_INVALID");
const outputPath = path.join(root, "work/ocr-upgrade", replayName + ".json");
const markdownPath = path.join(root, "work/ocr-upgrade", replayName + ".md");
const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const historical = JSON.parse(fs.readFileSync(historyPath, "utf8"));
const manifestBytes = fs.readFileSync(manifestPath);
const manifest = JSON.parse(manifestBytes.toString("utf8"));
if (!historical.synthetic_only || !manifest.synthetic_only ||
    historical.fixtures.length !== manifest.fixtures.length)
  throw Error("SYNTHETIC_FIXED_CORPUS_REQUIRED");
const results = [];
const fieldNames = ["description", "quantity", "unit_price_paise",
  "discount_paise", "tax_paise", "reported_total_paise"];
for (const record of manifest.fixtures) {
  const archived = historical.fixtures.find(x => x.id === record.id);
  if (!archived || archived.input_sha256 !== record.sha256)
    throw Error("HISTORICAL_FIXTURE_IDENTITY_MISMATCH");
  const filepath = path.resolve(path.dirname(manifestPath), record.path);
  if (!filepath.startsWith(path.dirname(manifestPath) + path.sep) ||
      digest(fs.readFileSync(filepath)) !== record.sha256)
    throw Error("FROZEN_FIXTURE_HASH_MISMATCH");
  const original = archived.extracted_text || "";
  const doc = { id: record.id, sha256: record.sha256,
    pages: original.split("\f").map((text, i) =>
      ({ page_number: i + 1, text, markdown: text, physical_page: null })) };
  const baseline = parseBillText(doc);
  const tokenized = tokenizeLayout(doc);
  const layoutOnly = tokenized.records.filter(x =>
    x.kind === "table_item" || x.kind === "candidate")
    .map((record, i) => toItem(record, i + 1)).filter(Boolean);
  const verified = verifyLayoutBill(doc);
  const expected = record.ground_truth;
  const actuals = { A_historical_parser: baseline.items,
    B_layout_parser_only: layoutOnly,
    C_layout_normalization_exact_verification: verified.line_items };
  const variants = {};
  for (const [name, rows] of Object.entries(actuals)) {
    const line = lineItemDetection(expected.items, rows);
    const fields = extractionMetrics(expected.items, rows);
    const source = rows.every(x => x.source?.document_id === record.id &&
      x.source?.document_sha256 === record.sha256 &&
      Number.isInteger(x.source?.page) &&
      doc.pages[x.source.page - 1]?.text.includes(x.source.quote || ""));
    const itemSum = rows.length && rows.every(x => x.reported_total_paise != null)
      ? rows.reduce((acc, x) => acc + BigInt(x.reported_total_paise), 0n).toString() : null;
    const stated = name === "A_historical_parser" ?
      baseline.reconciliation.stated_total_paise :
      name === "B_layout_parser_only" ?
        (tokenized.records.filter(x => x.kind === "total")
          .find(x => x.total.normalization_method === "EXACT" &&
            ["GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL"].includes(x.total.normalized_label))?.total.raw_amount ?? null) :
        verified.verification.stated_total_paise;
    const actualTotal = name === "B_layout_parser_only" && stated != null ?
      require("../src/ocr-verification").exactPaise(stated) : stated;
    variants[name] = { detected: line, fields, item_sum_exact:
      itemSum === expected.items.reduce((s, x) => s + BigInt(x.reported_total_paise), 0n).toString(),
      stated_total_exact: actualTotal === expected.stated_total_paise,
      item_count_exact: rows.length === expected.items.length,
      source_quote_and_identity_valid: source,
      extracted_rows: rows.length, expected_rows: expected.items.length,
      review_required: true };
  }
  results.push({ id: record.id, quality_stratum: record.quality_stratum,
    input_sha256: record.sha256, archived_ocr_text_sha256: digest(original),
    archived_hosted_status: archived.status, variants });
}
const methods = Object.keys(results[0].variants);
const aggregate = {};
for (const method of methods) {
  const tp = results.reduce((s, r) => s + r.variants[method].detected.true_positive, 0);
  const fp = results.reduce((s, r) => s + r.variants[method].detected.false_positive, 0);
  const fn = results.reduce((s, r) => s + r.variants[method].detected.false_negative, 0);
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const fields = {};
  for (const field of fieldNames) {
    const t = ["true_positive", "false_positive", "false_negative"].map(x =>
      results.reduce((s, r) => s + r.variants[method].fields[field][x], 0));
    const p = t[0] + t[1] ? t[0] / (t[0] + t[1]) : 0;
    const rec = t[0] + t[2] ? t[0] / (t[0] + t[2]) : 0;
    fields[field] = { tp: t[0], fp: t[1], fn: t[2],
      precision: p, recall: rec, f1: p + rec ? 2 * p * rec / (p + rec) : 0 };
  }
  aggregate[method] = {
    line_items: { tp, fp, fn, precision, recall,
      f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 },
    fields, item_count_exact: results.filter(r => r.variants[method].item_count_exact).length,
    item_sum_exact: results.filter(r => r.variants[method].item_sum_exact).length,
    stated_total_exact: results.filter(r => r.variants[method].stated_total_exact).length,
    source_quote_and_identity_valid: results.every(r =>
      r.variants[method].source_quote_and_identity_valid),
    review_count: results.filter(r => r.variants[method].review_required).length
  };
}
const report = {
  schema_version: "1.0",
  status: "OFFLINE_PARSER_REPLAY_ON_ARCHIVED_HOSTED_SYNTHETIC_OCR_NOT_NEW_HOSTED_EVALUATION",
  corpus_id: manifest.evaluation_id, corpus_manifest_sha256: digest(manifestBytes),
  historical_report_sha256: digest(fs.readFileSync(historyPath)),
  document_count: results.length, expected_line_items:
    manifest.fixtures.reduce((s, x) => s + x.ground_truth.items.length, 0),
  historical_hosted_responses: historical.hosted_response_count,
  historical_quality_holds: historical.quality_hold_count,
  new_hosted_calls: 0, new_credit_usage: "0 (no hosted requests)",
  limitations: ["Same archived OCR output across A/B/C; no newly measured OCR image recognition",
    "Candidate C structured SIE itemization NOT RUN; replay covers deterministic parsing only",
    "Source provenance quotes are from OCR output, not independently verified against image",
    "All held documents remain in primary denominator", "No independent production validation"],
  aggregate, fixtures: results
};
report.acceptance = assessOcrAcceptance({
  aggregate, document_count: results.length,
  independent_annotations_verified: false, live_ocr_measured_in_this_run: false
});
fs.mkdirSync(path.dirname(outputPath), { recursive: true, mode: 0o700 });
if (fs.existsSync(outputPath) || fs.existsSync(markdownPath))
  throw Error("REFUSE_TO_OVERWRITE_OCR_REPLAY_ARTIFACT");
fs.writeFileSync(outputPath, JSON.stringify(report, null, 2) + "\n",
  { encoding: "utf8", mode: 0o600, flag: "wx" });
const summary = [
  "# ClaimSathi OCR archived-text replay — " + replayName,
  "",
  "**" + report.status + "**",
  "",
  "Frozen manifest SHA-256: `" + report.corpus_manifest_sha256 + "`",
  "New hosted inference requests: **0**. Independent annotations: **not verified**.",
  "Quality holds remain in all denominators.",
  "",
  "| Parser | Precision | Recall | F1 | Exact sums | Exact stated totals |",
  "|---|---:|---:|---:|---:|---:|",
  ...Object.entries(aggregate).map(([name, value]) =>
    "| " + name + " | " + (100 * value.line_items.precision).toFixed(1) +
    "% | " + (100 * value.line_items.recall).toFixed(1) +
    "% | " + (100 * value.line_items.f1).toFixed(1) +
    "% | " + value.item_sum_exact + "/" + results.length +
    " | " + value.stated_total_exact + "/" + results.length + " |"),
  "",
  "Numerical gate passed: **" + report.acceptance.numerical_gate_passed + "**.",
  "Production validation passed: **" + report.acceptance.production_validation_passed + "**.",
  "",
  "Passing unit tests or parser replay cannot establish OCR accuracy on real hospital documents."
].join("\n") + "\n";
fs.writeFileSync(markdownPath, summary, { encoding: "utf8", mode: 0o600, flag: "wx" });
console.log("OCR_REPLAY_SAVED", outputPath);
for (const [name, stats] of Object.entries(aggregate))
  console.log(name, JSON.stringify({ line_items: stats.line_items,
    item_sum_exact: stats.item_sum_exact, stated_total_exact: stats.stated_total_exact }));
