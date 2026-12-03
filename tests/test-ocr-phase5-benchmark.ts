// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  parseArgs, readManifest, micro, credits, authorize, score, requestFor, planRun
} = require("../scripts/evaluate-ocr-phase5-hosted");
const { summarize, wilson } = require("../src/ocr-phase5-benchmark-metrics");

const sha = b => crypto.createHash("sha256").update(b).digest("hex");
test("a 41-case synthetic-only frozen manifest contains source and code hashes", () => {
  const { manifest, manifestSha } = readManifest();
  assert.match(manifestSha, /^[a-f0-9]{64}$/);
  assert.equal(manifest.synthetic_only, true);
  assert.equal(manifest.patient_data_allowed, false);
  assert.equal(manifest.cases.length, 41);
  assert.equal(manifest.cases.filter(x => x.track === "REGRESSION_FULL_LABELS").length, 5);
  assert.equal(manifest.cases.filter(x => x.track === "DEVELOPMENT_PARTIAL_LABELS").length, 36);
  assert.ok(manifest.cases.some(x => x.quality_stratum.includes("low_resolution")));
  assert.ok(manifest.cases.some(x => x.mime_type === "application/pdf"));
  assert.ok(manifest.cases.every(x => x.label_origin.includes("not_independent")));
});
test("exact microcredit parser refuses scientific, negative and fractional overprecision", () => {
  assert.equal(micro("186.5"), 186500000n);
  assert.equal(credits(micro("0.000001")), "0.000001");
  for (const invalid of ["1e3", "-1", "", "0.0000001", "unknown"]) {
    assert.throws(() => micro(invalid), /UNPRICED_CREDIT_QUOTE/);
  }
});
test("execution requires an external authorization file and an exact run identifier", () => {
  assert.throws(() => parseArgs(["--execute"]), /AUTHORIZATION_FILE/);
  assert.throws(() => parseArgs(["--run", "../x"]), /INVALID_BENCHMARK/);
  assert.throws(() => parseArgs(["--max-cases", "42"]), /INVALID_BENCHMARK/);
  assert.equal(parseArgs(["--quote-only", "--run", "phase5-hosted-v90"]).mode, "quote-only");
});
test("approved plan is tied to SHA digests, exact cases/models, per-call and total caps", () => {
  const plan = { run: "phase5-hosted-v99", stage: "quote-only",
    models: { primary: "docling:ocr", pdf: "docling:ocr", retry: "zai-org/GLM-OCR" },
    cases: [{ id: "case_1", primary_quote: { estimated_credits: "186" },
      retry_full_page_quote_diagnostic: { estimated_credits: "25" } }] };
  const auth = { intent: "AUTHORIZE_HOSTED_SIE_PAID_OCR", processing_permitted: true,
    synthetic_only: true, no_unsettled_prior_billing_confirmed: true,
    relay_processing_permitted: false, experiment_version: "1.0",
    plan_sha256: "a".repeat(64), manifest_sha256: "b".repeat(64),
    run: plan.run, max_calls: 2, approved_case_ids: ["case_1"],
    approved_models: ["zai-org/GLM-OCR", "docling:ocr"],
    authorizer_reference: "operator-written-approved-file",
    processing_approval_reference: "synthetic-only-consent",
    spending_approval_reference: "spending-limit",
    total_credit_cap: "300", per_call_credit_cap: "200" };
  const allowed = authorize(auth, plan, "a".repeat(64), "b".repeat(64));
  assert.equal(allowed.total, 300000000n);
  assert.equal(allowed.perCall, 200000000n);
  assert.throws(() => authorize({ ...auth, plan_sha256: "c".repeat(64) },
    plan, "a".repeat(64), "b".repeat(64)), /MISSING_OR_MISMATCHED/);
  assert.throws(() => authorize({ ...auth, approved_case_ids: ["different"] },
    plan, "a".repeat(64), "b".repeat(64)), /DOES_NOT_COVER/);
  assert.throws(() => authorize({ ...auth, per_call_credit_cap: "250.000001" },
    plan, "a".repeat(64), "b".repeat(64)), /INVALID_SPENDING/);
});
test("quoted input modalities preserve image vs document processing", () => {
  const img = requestFor("docling:ocr", Buffer.from("abc"), "image/png");
  assert.equal(img.quoteBody.items[0].images[0].format, "png");
  assert.equal(img.data.images[0].length, 3);
  const pdf = requestFor("docling:ocr", Buffer.from("abc"), "application/pdf");
  assert.equal(pdf.quoteBody.items[0].document.format, "pdf");
  assert.equal(pdf.data.document.format, "pdf");
  const glm = requestFor("zai-org/GLM-OCR", Buffer.from("abc"), "image/png");
  assert.equal(glm.quoteBody.params.options.task, "<OCR>");
});
test("exact row scoring preserves multiplicity and rejects wrong monetary values", () => {
  const expected = { items: [
    { description: "Ward", quantity: "1", unit_price_paise: "10000",
      discount_paise: "0", tax_paise: "0", reported_total_paise: "10000" },
    { description: "Ward", quantity: "1", unit_price_paise: "10000",
      discount_paise: "0", tax_paise: "0", reported_total_paise: "10000" }
  ], stated_total_paise: "20000" };
  const incomplete = score(expected, [expected.items[0]], "20000");
  assert.equal(incomplete.line_items.true_positive, 1);
  assert.equal(incomplete.line_items.false_negative, 1);
  assert.equal(incomplete.exact_row_count, false);
  const wrong = score(expected, [
    { ...expected.items[0], reported_total_paise: "11000" }, expected.items[1]
  ], "20000");
  assert.equal(wrong.exact_item_sum, false);
  assert.equal(wrong.fields.reported_total_paise.true_positive, 1);
  assert.equal(wrong.fields.reported_total_paise.false_negative, 1);
  assert.equal(wrong.accepted_automatically, false);
});
test("dry-run creates a private, create-only, zero-inference plan", async () => {
  const { manifest, manifestSha } = readManifest();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "claimsathi-p5-dry-"));
  try {
    const dir = path.join(folder, "run");
    const run = await planRun({
      mode: "dry-run", run: "phase5-hosted-v91", maxCases: 5,
      primaryModel: "docling:ocr", pdfModel: "docling:ocr",
      retryModel: "zai-org/GLM-OCR"
    }, manifest, manifestSha, dir);
    assert.equal(run.plan.cases.length, 5);
    assert.equal(run.plan.permission_to_dispatch, false);
    assert.equal(run.plan.new_hosted_dispatch_count, 0);
    assert.equal(run.plan.stage, "dry-run");
    assert.equal(run.plan.quote_status, "DRY_RUN_NO_NETWORK");
    assert.equal(sha(fs.readFileSync(run.planPath)), run.planSha);
    assert.throws(() => fs.writeFileSync(run.planPath, "alter", { flag: "wx" }), /EEXIST/);
    await assert.rejects(() => planRun({
      mode: "dry-run", run: "phase5-hosted-v91", maxCases: 5,
      primaryModel: "docling:ocr", pdfModel: "docling:ocr"
    }, manifest, manifestSha, dir), /OUTPUT_DIRECTORY_EXISTS/);
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});

test("aggregate denominator retains holds and labels partial fields explicitly", () => {
  const expected = { items: [{ description: "Ward", quantity: "1",
    unit_price_paise: "10000", discount_paise: "0", tax_paise: "0",
    reported_total_paise: "10000" }], stated_total_paise: "10000" };
  const complete = score(expected, expected.items, "10000");
  const held = score(expected, [], null);
  const all = summarize([
    { quality_stratum: "clean", latency_ms: 100, arm_a: complete, arm_b: complete,
      arm_c: { actual_retry_calls: 0 } },
    { quality_stratum: "low_resolution", latency_ms: 300, arm_a: held, arm_b: held,
      arm_c: { actual_retry_calls: 0 } }
  ]);
  assert.equal(all.paired_cases, 2);
  assert.equal(all.arm_b.line_items.tp, 1);
  assert.equal(all.arm_b.line_items.fn, 1);
  assert.equal(all.arm_b.line_items.recall, 0.5);
  assert.equal(all.arm_b.exact_stated_totals.denominator, 2);
  assert.equal(all.arm_b.exact_stated_totals.correct, 1);
  assert.equal(all.by_quality_stratum.low_resolution.case_count, 1);
  assert.equal(all.arm_c.actual_hosted_retry_requests, 0);
  assert.equal(all.primary_latency_ms.median, 100);
  assert.equal(all.primary_latency_ms.p95, "INSUFFICIENT_SAMPLE_FOR_STABLE_P95");
  assert.equal(all.independent_production_accuracy_accepted, false);
  assert.ok(wilson(1, 2).upper < 1);
});
