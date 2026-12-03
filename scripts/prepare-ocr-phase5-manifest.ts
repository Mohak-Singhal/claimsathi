// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Create-only frozen, synthetic-only benchmark manifest. This prepares inputs;
// it NEVER makes network calls, modifies existing fixtures, or runs inference.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");
const DIR = path.join(ROOT, "work/ocr-upgrade/phase5-synthetic-v1");
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const read = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
const digestFile = rel => sha(fs.readFileSync(path.join(ROOT, rel)));
function paise(rupees) {
  if (!Number.isSafeInteger(rupees) || rupees < 0) throw Error("INVALID_SYNTHETIC_AMOUNT");
  return String(rupees * 100);
}
function source(rel, expectedSha) {
  if (typeof rel !== "string" || !rel.startsWith("work/") || rel.includes(".."))
    throw Error("SOURCE_PATH_NOT_PRIVATE_SYNTHETIC");
  const bytes = fs.readFileSync(path.join(ROOT, rel));
  const actual = sha(bytes);
  if (expectedSha && actual !== expectedSha) throw Error("SOURCE_HASH_MISMATCH:" + rel);
  return actual;
}
function make() {
  const files = [
    "src/ocr-pipeline.js", "src/ocr-layout.js", "src/ocr-structured.js", "src/ocr-normalization.js",
    "src/ocr-verification.js", "src/ocr-retry.js", "src/ocr-candidate-comparison.js",
    "src/ocr-image-crop.js", "src/ocr-source-preview.js", "src/sie-provider.js",
    "src/phase5a-ocr-evaluation.js", "src/ocr-real-corpus-acceptance.js"
  ];
  const cases = [];
  const originalFolder = "work/ocr-upgrade/sie-hackathon-original-synthetic/";
  const original = read(originalFolder + "original-indian-hospital-bill.labels.json");
  if (original.kind !== "ORIGINAL_SYNTHETIC_NOT_REAL_PATIENT") throw Error("ORIGINAL_NOT_SYNTHETIC");
  const originalFile = originalFolder + "original-indian-hospital-bill.png";
  cases.push({
    id: "phase5-original-fictional", source_path: originalFile, source_sha256: source(originalFile, original.source_sha256),
    mime_type: "image/png", expected_pages: 1, quality_stratum: "original_clean",
    track: "REGRESSION_FULL_LABELS", label_origin: "generator_known_not_independent",
    ground_truth: {
      items: original.rows.map(row => ({
        description: row.label, quantity: String(row.quantity),
        unit_price_paise: paise(row.unit_inr), discount_paise: "0", tax_paise: "0",
        reported_total_paise: paise(row.total_inr)
      })),
      stated_total_paise: paise(original.financial.grand_total),
      subtotal_paise: paise(original.financial.subtotal),
      discount_paise: paise(original.financial.discount),
      tax_paise: paise(original.financial.tax)
    }
  });
  const v6 = read("work/phase5a/holdout-v6/manifest.json");
  if (v6.synthetic_only !== true) throw Error("HISTORICAL_HOLDOUT_NOT_SYNTHETIC");
  for (const x of v6.fixtures) {
    const f = "work/phase5a/holdout-v6/" + x.path;
    cases.push({
      id: "phase5-" + x.id, source_path: f, source_sha256: source(f, x.sha256),
      mime_type: x.mime_type, expected_pages: x.expected_pages,
      quality_stratum: x.quality_stratum, track: "REGRESSION_FULL_LABELS",
      label_origin: "historical_generator_known_not_independent",
      ground_truth: x.ground_truth
    });
  }
  const dir = "work/public-phase2-4/synthetic-indian-bills-v1/";
  const batch = read(dir + "synthetic-ground-truth.json");
  if (batch.status !== "ORIGINAL_SYNTHETIC_DEVELOPMENT_FIXTURES_NOT_HUMAN_GOLD" ||
      batch.count !== 36 || batch.invoices?.length !== 36)
    throw Error("DEVELOPMENT_FIXTURE_PROVENANCE_INVALID");
  for (const [i, bill] of batch.invoices.entries()) {
    if (bill.fictional !== true || bill.real_patient_data !== false ||
        bill.independent_gold_annotation !== false || bill.line_items?.length !== 8)
      throw Error("NOT_AN_ORIGINAL_DEVELOPMENT_FIXTURE");
    const f = dir + bill.filename;
    const summary = Object.fromEntries(bill.financial_fields.map(x => [x.label, String(x.amount_paise)]));
    cases.push({
      id: "phase5-development-" + String(i + 1).padStart(3, "0"),
      source_path: f, source_sha256: source(f, bill.sha256),
      mime_type: "image/png", expected_pages: 1, quality_stratum: "multi_section_clean",
      track: "DEVELOPMENT_PARTIAL_LABELS", label_origin: "generator_known_not_independent",
      ground_truth: {
        items: bill.line_items.map(row => ({
          description: row.description, quantity: String(row.quantity),
          unit_price_paise: String(row.unit_rate_paise),
          reported_total_paise: String(row.amount_paise)
        })),
        stated_total_paise: null, subtotal_paise: summary["Sub Total"] || null,
        deposit_paise: summary["Deposit Amt (-)"] || null,
        discount_paise: summary["Discount Amt (-)"] || null,
        balance_due_paise: summary["Balance Due"] || null
      },
      unlabelled_fields: ["discount_paise", "tax_paise", "stated_total_paise"]
    });
  }
  const git = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  const manifest = {
    schema_version: "1.0", experiment_id: "claimsathi-phase5-synthetic-v1",
    synthetic_only: true, patient_data_allowed: false, real_data_authorized: false,
    frozen_before_new_hosted_run: true,
    historical_holdout_reuse: "REGRESSION_NOT_NEW_UNSEEN_HOLDOUT",
    benchmark_status: "PREPARED_NOT_HOSTED_MEASURED",
    code_baseline_commit: git,
    code_file_sha256: Object.fromEntries(files.map(f => [f, digestFile(f)])),
    dataset: { total_sources: cases.length, full_label_regression: 5,
      partial_label_development: 36, independent_real_invoice_count: 0 },
    cases
  };
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const dest = path.join(DIR, "manifest.json");
  fs.writeFileSync(dest, bytes, { flag: "wx", mode: 0o600 });
  process.stdout.write(JSON.stringify({
    status: "SYNTHETIC_MANIFEST_FROZEN", path: dest,
    manifest_sha256: sha(bytes), count: cases.length,
    source_hashes_valid: true, new_paid_inference_calls: 0,
    independently_adjudicated_holdout: false
  }) + "\n");
}
if (require.main === module) {
  try { make(); } catch (e) { console.error("PHASE5_PREPARE_FAILED", e.message); process.exitCode = 1; }
}
module.exports = { make, paise };
