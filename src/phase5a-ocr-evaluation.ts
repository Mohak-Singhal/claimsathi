// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

// Synthetic-only OCR evaluation harness. Ground truth is for engineering
// measurement and has not been independently reviewed.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { extractDocument, parseBillText } = require("./document-intelligence");

const DEFAULT_CORPUS = path.join(PROJECT_ROOT, "data/evals/phase5a/ocr-fixtures.json");
const FIELDS = ["description", "quantity", "unit_price_paise", "discount_paise", "tax_paise", "reported_total_paise"];
const FIELD_MAP = Object.fromEntries(FIELDS.map((field) => [field, field]));
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

function ensureSafeConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) throw Error("A non-secret model/config object is required");
  const serialized = JSON.stringify(config);
  if (/"[^"]*(?:api[_-]?key|token|secret|password|authorization|credential)[^"]*"\s*:/i.test(serialized))
    throw Error("Model configuration must not contain credentials or secrets");
  return serialized;
}
function metricCounts(expectedRows, actualRows, field) {
  const counts = { true_positive: 0, false_positive: 0, false_negative: 0 };
  const n = Math.max(expectedRows.length, actualRows.length);
  for (let i = 0; i < n; i++) {
    const expected = expectedRows[i]?.[field];
    const actual = actualRows[i]?.[FIELD_MAP[field]];
    if (expected === undefined) {
      if (actual !== undefined) counts.false_positive++;
    } else if (actual === undefined) {
      counts.false_negative++;
    } else if (String(actual) === String(expected)) {
      counts.true_positive++;
    } else {
      counts.false_positive++;
      counts.false_negative++;
    }
  }
  const precision = counts.true_positive + counts.false_positive
    ? counts.true_positive / (counts.true_positive + counts.false_positive) : 0;
  const recall = counts.true_positive + counts.false_negative
    ? counts.true_positive / (counts.true_positive + counts.false_negative) : 0;
  return { ...counts, precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
}
function lineItemDetection(expectedRows, actualRows) {
  // Count exact description detections as a multiset; preserve duplicates.
  const remaining = new Map();
  for (const row of expectedRows) {
    const key = String(row.description).normalize("NFKC").trim().toLowerCase();
    remaining.set(key, (remaining.get(key) || 0) + 1);
  }
  let true_positive = 0;
  for (const row of actualRows) {
    const key = String(row.description).normalize("NFKC").trim().toLowerCase();
    if (remaining.get(key) > 0) { true_positive++; remaining.set(key, remaining.get(key) - 1); }
  }
  const false_positive = actualRows.length - true_positive;
  const false_negative = expectedRows.length - true_positive;
  const precision = actualRows.length ? true_positive / actualRows.length : 0;
  const recall = expectedRows.length ? true_positive / expectedRows.length : 0;
  return { true_positive, false_positive, false_negative, precision, recall,
    f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
}
function extractionMetrics(expectedRows, actualRows) {
  // Align rows by exact, multiplicity-aware description rather than position.
  // Reordered correct OCR rows should not be scored as six wrong fields.
  // Unknown descriptions are NOT matched by amount: they count as one missing
  // labelled row plus an additional unverified extracted row.
  const unused = new Set(actualRows.map((_, index) => index));
  const pairs = [];
  for (const expected of expectedRows) {
    const key = String(expected.description).normalize("NFKC").trim().toLowerCase();
    const index = [...unused].find(i =>
      String(actualRows[i].description).normalize("NFKC").trim().toLowerCase() === key);
    if (index === undefined) pairs.push([expected, null]);
    else { unused.delete(index); pairs.push([expected, actualRows[index]]); }
  }
  for (const index of unused) pairs.push([null, actualRows[index]]);
  return Object.fromEntries(FIELDS.map(field => {
    const counts = { true_positive: 0, false_positive: 0, false_negative: 0 };
    for (const [expectedRow, actualRow] of pairs) {
      const expected = expectedRow?.[field], actual = actualRow?.[field];
      if (expected === undefined && actual !== undefined) counts.false_positive++;
      else if (expected !== undefined && actual === undefined) counts.false_negative++;
      else if (expected !== undefined && actual !== undefined) {
        if (String(expected) === String(actual)) counts.true_positive++;
        else { counts.false_positive++; counts.false_negative++; }
      }
    }
    const precision = counts.true_positive + counts.false_positive
      ? counts.true_positive / (counts.true_positive + counts.false_positive) : 0;
    const recall = counts.true_positive + counts.false_negative
      ? counts.true_positive / (counts.true_positive + counts.false_negative) : 0;
    return [field, { ...counts, precision, recall,
      f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 }];
  }));
}
function safeFixturePath(root, relative) {
  if (typeof relative !== "string" || path.isAbsolute(relative)) throw Error("Fixture paths must be relative to corpus root");
  const resolved = path.resolve(root, relative);
  const rel = path.relative(path.resolve(root), resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw Error("Fixture path escapes corpus root");
  return resolved;
}
function verifyCorpus(corpus, root) {
  if (corpus?.schema_version !== "1.0" || corpus.synthetic_only !== true ||
      !Array.isArray(corpus.fixtures) || !corpus.fixtures.length)
    throw Error("OCR evaluation corpus must be a nonempty synthetic-only v1 manifest");
  const ids = new Set();
  for (const fixture of corpus.fixtures) {
    if (!fixture || typeof fixture.id !== "string" || ids.has(fixture.id) ||
        !/^[0-9a-f]{64}$/.test(fixture.sha256 || "") ||
        !Array.isArray(fixture.ground_truth?.items) ||
        !["application/pdf", "image/png", "image/jpeg", "image/tiff"].includes(fixture.mime_type))
      throw Error("Invalid, duplicate, or incomplete synthetic OCR fixture record");
    ids.add(fixture.id);
    const location = safeFixturePath(root, fixture.path);
    const bytes = fs.readFileSync(location);
    if (sha256(bytes) !== fixture.sha256) throw Error(`Fixture digest mismatch: ${fixture.id}`);
  }
  return true;
}
function provenanceValid(document, parsed) {
  return parsed.items.every((item) => item.source?.document_id === document.id &&
    item.source?.document_sha256 === document.sha256 &&
    Number.isInteger(item.source?.page) && item.source.page >= 1 && item.source.page <= document.page_count);
}
function reconciliationMetrics(parsed, truth) {
  const stated = parsed.reconciliation.stated_total_paise;
  const extractedSum = parsed.reconciliation.item_sum_paise;
  const expectedSum = truth.items.reduce((sum, item) => sum + BigInt(item.reported_total_paise), 0n).toString();
  return {
    item_count_exact: parsed.items.length === truth.items.length,
    item_sum_exact: extractedSum === expectedSum,
    stated_total_exact: stated === truth.stated_total_paise,
    expected_reconciliation: truth.expected_reconciliation,
    actual_reconciliation: parsed.reconciliation.status,
    reconciliation_status_exact: parsed.reconciliation.status === truth.expected_reconciliation,
    extracted_item_sum_paise: extractedSum,
    expected_item_sum_paise: expectedSum,
    extracted_stated_total_paise: stated,
    expected_stated_total_paise: truth.stated_total_paise,
    discrepancy_paise: parsed.reconciliation.discrepancy_paise,
  };
}
async function evaluateOcrCorpus({ corpusPath = DEFAULT_CORPUS, root = path.dirname(corpusPath), provider, modelId, modelConfig }) {
  if (!provider) throw Error("An explicit OCR provider is required; no local or mock default is selected");
  if (typeof modelId !== "string" || !modelId.trim()) throw Error("A pinned OCR model ID is required");
  const configText = ensureSafeConfig(modelConfig);
  const corpusBytes = fs.readFileSync(corpusPath);
  const corpus = JSON.parse(corpusBytes.toString("utf8"));
  verifyCorpus(corpus, root);
  const results = [];
  for (const fixture of corpus.fixtures) {
    const location = safeFixturePath(root, fixture.path);
    const bytes = fs.readFileSync(location);
    const base = { id: fixture.id, quality_stratum: fixture.quality_stratum, input_sha256: fixture.sha256, model_id: modelId };
    try {
      const document = await extractDocument({ id: fixture.id, filename: path.basename(location), mimeType: fixture.mime_type,
        buffer: bytes, provider, expectedPageCount: fixture.expected_pages });
      const parsed = parseBillText(document);
      const rows = {
        ...base,
        status: document.quality_hold?.status === "RESCAN_REQUIRED" ? "SOURCE_QUALITY_HOLD" : "MEASURED",
        quality_hold: document.quality_hold || null,
        extracted_pages: document.page_count,
        extracted_text: document.pages.map((page) => page.text).join("\f"),
        line_item_detection: lineItemDetection(fixture.ground_truth.items, parsed.items),
        expected_pages: fixture.expected_pages,
        page_count_status: document.page_count_check?.status ?? "NOT_CHECKED",
        extraction_model_reported: document.extraction.engine,
        ocr_audit: document.ocr_audit || null,
        latency_ms: document.latency_ms,
        usage: document.usage,
        extraction_metrics: extractionMetrics(fixture.ground_truth.items, parsed.items),
        reconciliation_metrics: reconciliationMetrics(parsed, fixture.ground_truth),
        provenance_valid: provenanceValid(document, parsed),
        no_silent_corrections: parsed.items.every((item) => item.calculated_total_paise == null || item.discrepancy_paise ===
          (BigInt(item.reported_total_paise) - BigInt(item.calculated_total_paise)).toString()),
        review_required: document.review_required || parsed.review_required,
        parsed_items: parsed.items,
        totals: parsed.totals,
      };
      results.push(rows);
    } catch (error) {
      // Do not serialize provider exception messages: SDK/HTTP errors can echo
      // request metadata. Keep only a fixed safe diagnostic and error class.
      results.push({ ...base, status: "EXTRACTION_ERROR", error: "OCR provider request failed",
        error_name: /^[A-Za-z][A-Za-z0-9]{0,40}$/.test(error?.name || "") ? error.name : "Error",
        extraction_metrics: extractionMetrics(fixture.ground_truth.items, []),
        line_item_detection: lineItemDetection(fixture.ground_truth.items, []),
        reconciliation_metrics: { item_count_exact: false, item_sum_exact: false, stated_total_exact: false,
          expected_reconciliation: fixture.ground_truth.expected_reconciliation, actual_reconciliation: "EXTRACTION_ERROR", reconciliation_status_exact: false },
        provenance_valid: false, no_silent_corrections: true, review_required: true });
    }
  }
  const fieldAggregate = Object.fromEntries(FIELDS.map((field) => {
    const sums = results.reduce((acc, row) => {
      const metric = row.extraction_metrics[field];
      for (const key of ["true_positive", "false_positive", "false_negative"]) acc[key] += metric[key];
      return acc;
    }, { true_positive: 0, false_positive: 0, false_negative: 0 });
    const precision = sums.true_positive + sums.false_positive ? sums.true_positive / (sums.true_positive + sums.false_positive) : 0;
    const recall = sums.true_positive + sums.false_negative ? sums.true_positive / (sums.true_positive + sums.false_negative) : 0;
    return [field, { ...sums, precision, recall, f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 }];
  }));
  return {
    schema_version: "1.0", evaluation_id: corpus.evaluation_id,
    status: "SYNTHETIC_ENGINEERING_EVALUATION_NOT_INDEPENDENTLY_VALIDATED",
    synthetic_only: true, no_patient_data: true, annotation_independence_verified: false,
    corpus_sha256: sha256(corpusBytes), model_id: modelId, model_config_sha256: sha256(configText),
    model_config: JSON.parse(configText), fixture_count: results.length,
    extraction_errors: results.filter((x) => x.status === "EXTRACTION_ERROR").length,
    quality_hold_count: results.filter((x) => x.status === "SOURCE_QUALITY_HOLD").length,
    hosted_response_count: results.filter((x) => x.status === "MEASURED").length,
    field_metrics: fieldAggregate,
    line_item_detection: (() => {
      const tp = results.reduce((sum, row) => sum + row.line_item_detection.true_positive, 0);
      const fp = results.reduce((sum, row) => sum + row.line_item_detection.false_positive, 0);
      const fn = results.reduce((sum, row) => sum + row.line_item_detection.false_negative, 0);
      const precision = tp + fp ? tp / (tp + fp) : 0;
      const recall = tp + fn ? tp / (tp + fn) : 0;
      return { true_positive: tp, false_positive: fp, false_negative: fn, precision, recall,
        f1: precision + recall ? 2 * precision * recall / (precision + recall) : 0 };
    })(),
    review_required_count: results.filter((row) => row.review_required).length,
    failure_rate: results.filter((row) => row.status === "EXTRACTION_ERROR").length / results.length,
    reconciliation: {
      item_count_exact: results.filter((x) => x.reconciliation_metrics.item_count_exact).length,
      item_sum_exact: results.filter((x) => x.reconciliation_metrics.item_sum_exact).length,
      stated_total_exact: results.filter((x) => x.reconciliation_metrics.stated_total_exact).length,
      reconciliation_status_exact: results.filter((x) => x.reconciliation_metrics.reconciliation_status_exact).length,
      provenance_valid: results.every((x) => x.provenance_valid),
      no_silent_corrections: results.every((x) => x.no_silent_corrections),
    },
    fixtures: results,
  };
}
function csvReport(result) {
  const quote = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [["fixture_id", "quality_stratum", "field", "true_positive", "false_positive", "false_negative", "precision", "recall", "f1"]];
  for (const [field, metric] of Object.entries(result.field_metrics))
    rows.push(["ALL", "all_strata", field, metric.true_positive, metric.false_positive, metric.false_negative, metric.precision, metric.recall, metric.f1]);
  for (const fixture of result.fixtures) {
    for (const [field, metric] of Object.entries(fixture.extraction_metrics))
      rows.push([fixture.id, fixture.quality_stratum, field, metric.true_positive, metric.false_positive, metric.false_negative, metric.precision, metric.recall, metric.f1]);
  }
  return rows.map((row) => row.map(quote).join(",")).join("\n") + "\n";
}
function markdownReport(result) {
  const fields = Object.entries(result.field_metrics).map(([field, metric]) =>
    `| ${field} | ${metric.true_positive} | ${metric.false_positive} | ${metric.false_negative} | ${(metric.precision * 100).toFixed(1)}% | ${(metric.recall * 100).toFixed(1)}% | ${(metric.f1 * 100).toFixed(1)}% |`).join("\n");
  const fixtures = result.fixtures.map((fixture) =>
    `| ${fixture.id} | ${fixture.quality_stratum} | ${fixture.status} | ${fixture.page_count_status || "not checked"} | ${fixture.review_required ?? true} |`).join("\n");
  return `# Phase 5A synthetic OCR evaluation\n\n**${result.status}**\n\n- Corpus: ${result.evaluation_id} (${result.fixture_count} fixtures; ${result.extraction_errors} errors; ${result.quality_hold_count || 0} explicit rescan holds; ${result.hosted_response_count ?? result.fixture_count - result.extraction_errors} hosted responses)\n- Corpus SHA-256: \`${result.corpus_sha256}\`\n- Configured model ID(s): \`${result.model_id}\`\n- Model configuration SHA-256: \`${result.model_config_sha256}\`\n- Synthetic only: ${result.synthetic_only}; independent annotation verified: ${result.annotation_independence_verified}\n\n## Per-field exact metrics\n\n| Field | TP | FP | FN | Precision | Recall | F1 |\n|---|---:|---:|---:|---:|---:|---:|\n${fields}\n\n## Fixture outcomes\n\n| Fixture | Stratum | Status | Page count | Review required |\n|---|---|---|---|---|\n${fixtures}\n\n## Reconciliation and integrity\n\n- Item count exact: ${result.reconciliation.item_count_exact}/${result.fixture_count}\n- Item sum exact: ${result.reconciliation.item_sum_exact}/${result.fixture_count}\n- Stated total exact: ${result.reconciliation.stated_total_exact}/${result.fixture_count}\n- Reconciliation status exact: ${result.reconciliation.reconciliation_status_exact}/${result.fixture_count}\n- Source provenance valid: ${result.reconciliation.provenance_valid}\n- No silent corrections: ${result.reconciliation.no_silent_corrections}\n\nThese synthetic engineering fixtures do not establish OCR accuracy on hospital documents and were not independently annotated. Financial mismatches remain unchanged and require review.\n`;
}
module.exports = { DEFAULT_CORPUS, FIELDS, lineItemDetection, csvReport, evaluateOcrCorpus, extractionMetrics, markdownReport, metricCounts, safeFixturePath, sha256, verifyCorpus };
