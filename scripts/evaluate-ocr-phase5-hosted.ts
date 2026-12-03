// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * ClaimSathi Phase 5 hosted OCR paired benchmark.
 * --dry-run creates an immutable offline plan.
 * --quote-only makes nonbillable capability/quote requests on synthetic sources.
 * --execute requires a separate exact-plan, exact-model, exact-case, hard-cap
 * operator authorization file, AND explicit --execute. It does not auto-retry.
 * Never use this runner for identifiable patient records.
 */
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { SIEClient } = require("@superlinked/sie-sdk");
const { usageMetadata, safeResultText } = require("../src/sie-provider");
const { processDocument } = require("../src/ocr-pipeline");
const { parseBillText, buildDocumentRecord } = require("../src/document-intelligence");
const { verifyLayoutBill } = require("../src/ocr-verification");
const { lineItemDetection, extractionMetrics } = require("../src/phase5a-ocr-evaluation");
const { analyzeRetryNeed, executeRetryPlan, proposalView, defaultBudget } = require("../src/ocr-retry");
const { compareCandidates } = require("../src/ocr-candidate-comparison");
const { summarize } = require("../src/ocr-phase5-benchmark-metrics");
const { rasterizePdfPages } = require("../src/phase5a-pdf-raster");
const { cropSourceRegion } = require("../src/ocr-image-crop");

const ROOT = path.resolve(__dirname, "..");
const MANIFEST = path.join(ROOT, "work/ocr-upgrade/phase5-synthetic-v1/manifest.json");
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const FIELDS = ["description", "quantity", "unit_price_paise", "discount_paise", "tax_paise", "reported_total_paise"];
const OFFICIAL = "https://api.superlinked.com";
const shaPattern = /^[a-f0-9]{64}$/;
function micro(raw) {
  const s = String(raw ?? "");
  if (!/^\d+(?:\.\d{1,6})?$/.test(s)) throw Error("UNPRICED_CREDIT_QUOTE");
  const [whole, fraction = ""] = s.split(".");
  return BigInt(whole) * 1000000n + BigInt((fraction + "000000").slice(0, 6));
}
function credits(n) {
  return (n / 1000000n).toString() + "." + (n % 1000000n).toString().padStart(6, "0");
}
function parseArgs(argv) {
  const options = { mode: "dry-run", run: "phase5-hosted-v1", maxCases: 5 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") options.mode = "dry-run";
    else if (a === "--quote-only") options.mode = "quote-only";
    else if (a === "--execute") options.mode = "execute";
    else if (a === "--run") options.run = argv[++i];
    else if (a === "--max-cases") options.maxCases = Number(argv[++i]);
    else if (a === "--authorization") options.authorization = argv[++i];
    else if (a === "--retry-model") options.retryModel = argv[++i];
    else if (a === "--primary-model") options.primaryModel = argv[++i];
    else if (a === "--pdf-model") options.pdfModel = argv[++i];
    else throw Error("UNRECOGNIZED_BENCHMARK_ARGUMENT");
  }
  if (!/^phase5-hosted-v[1-9]\d*$/.test(options.run) ||
      !Number.isSafeInteger(options.maxCases) || options.maxCases < 1 || options.maxCases > 41)
    throw Error("INVALID_BENCHMARK_RUN_OR_SCOPE");
  if (options.mode === "execute" && !options.authorization)
    throw Error("EXPLICIT_OPERATOR_AUTHORIZATION_FILE_REQUIRED");
  return options;
}
function safeSource(caseRecord) {
  const relative = caseRecord.source_path;
  if (typeof relative !== "string" || !relative.startsWith("work/") || relative.includes("..") ||
      path.isAbsolute(relative)) throw Error("UNSAFE_SYNTHETIC_SOURCE_PATH");
  const file = path.resolve(ROOT, relative);
  if (!file.startsWith(path.join(ROOT, "work") + path.sep) ||
      fs.realpathSync(file) !== file || !shaPattern.test(caseRecord.source_sha256))
    throw Error("UNSAFE_SYNTHETIC_SOURCE");
  const bytes = fs.readFileSync(file);
  if (sha(bytes) !== caseRecord.source_sha256) throw Error("FROZEN_SOURCE_SHA_MISMATCH");
  if (bytes.length > 24 * 1024 * 1024) throw Error("SOURCE_TOO_LARGE");
  return bytes;
}
function readManifest() {
  const bytes = fs.readFileSync(MANIFEST);
  const m = JSON.parse(bytes.toString("utf8"));
  if (m.schema_version !== "1.0" || m.synthetic_only !== true ||
      m.patient_data_allowed !== false || m.real_data_authorized !== false ||
      m.cases?.length !== 41 || new Set(m.cases.map(c => c.id)).size !== 41)
    throw Error("UNSAFE_OR_CHANGED_SYNTHETIC_MANIFEST");
  for (const [file, digest] of Object.entries(m.code_file_sha256 || {})) {
    if (!shaPattern.test(digest) || sha(fs.readFileSync(path.resolve(ROOT, file))) !== digest)
      throw Error("BENCHMARK_CODE_FINGERPRINT_MISMATCH");
  }
  for (const c of m.cases) {
    if (!Array.isArray(c.ground_truth?.items) ||
        !["REGRESSION_FULL_LABELS", "DEVELOPMENT_PARTIAL_LABELS"].includes(c.track) ||
        !["image/png", "image/jpeg", "application/pdf"].includes(c.mime_type))
      throw Error("UNSUPPORTED_SYNTHETIC_CASE");
    safeSource(c);
  }
  return { manifest: m, manifestSha: sha(bytes) };
}
function modelFor(c, models) {
  return c.mime_type === "application/pdf" ? models.pdf : models.primary;
}
function optionsFor(model) {
  return model === "docling:ocr" ? { labels: [] } :
    { labels: [], adapterOptions: { task: "<OCR>" } };
}
function requestFor(model, bytes, mime) {
  const option = optionsFor(model);
  const params = { labels: [], ...(option.adapterOptions ? { options: option.adapterOptions } : {}) };
  if (mime === "application/pdf") return {
    endpoint: "/v1/extract/" + encodeURIComponent(model),
    quoteBody: { items: [{ document: { data: bytes.toString("base64"), format: "pdf" } }], params },
    data: { document: { data: new Uint8Array(bytes), format: "pdf" } }, option
  };
  const format = mime === "image/jpeg" ? "jpeg" : "png";
  return {
    endpoint: "/v1/extract/" + encodeURIComponent(model),
    quoteBody: { items: [{ images: [{ data: bytes.toString("base64"), format }] }], params },
    data: { images: [new Uint8Array(bytes)] }, option
  };
}
function outputText(response) {
  const direct = response?.data?.markdown ?? response?.data?.text ?? response?.text;
  if (typeof direct === "string" && direct.trim()) return direct;
  const pages = response?.data?.pages;
  if (Array.isArray(pages)) return pages.map(x => x?.markdown ?? x?.text ?? "").join("\f");
  return safeResultText(response);
}
function harmlessError(e) {
  return { code: /^[A-Z0-9_]{2,70}$/.test(e?.code || "") ? e.code : "PROVIDER_REQUEST_FAILED",
    name: /^[a-zA-Z]{1,70}$/.test(e?.name || "") ? e.name : "Error" };
}
function modelSnapshot(model) {
  return { id: model.id, revision: model.revision || null,
    state: model.state || null, inputs: Array.isArray(model.inputs) ? model.inputs : [],
    outputs: model.outputs || null, languages: model.languages || null,
    formats: model.formats || null,
    actual_inference_readiness: "NOT_PROVEN_BY_CATALOG" };
}
async function quote(client, model, bytes, mime) {
  const meta = await client.getModel(model);
  const needed = mime === "application/pdf" ? ["document", "pdf"] : ["image"];
  if (meta?.state !== "available" || !Array.isArray(meta.inputs) ||
      !needed.some(x => meta.inputs.includes(x))) throw Error("MODEL_NOT_CAPABLE_FOR_INPUT");
  const req = requestFor(model, bytes, mime);
  const result = await client.estimate(req.endpoint, req.quoteBody);
  const quoted = micro(result?.estimated_credits_decimal ?? result?.estimated_credits);
  return { model: { ...modelSnapshot(meta), id: model }, estimated_credits: credits(quoted),
    rate_book_version: result?.rate_book_version || null,
    rate_book_digest: result?.rate_book_digest || null };
}
function maybeLoadKey() {
  if (!process.env.SIE_API_KEY) {
    const localEnv = path.join(ROOT, ".env.local");
    if (fs.existsSync(localEnv) && process.loadEnvFile) process.loadEnvFile(localEnv);
  }
  if ((process.env.SIE_BASE_URL || OFFICIAL) !== OFFICIAL) throw Error("OFFICIAL_SIE_ENDPOINT_REQUIRED");
  return Boolean(process.env.SIE_API_KEY);
}
function sdk() {
  return new SIEClient(OFFICIAL, {
    apiKey: process.env.SIE_API_KEY, timeoutMs: 90000,
    provisionTimeout: 1000, waitForCapacity: false, remote: "forbid"
  });
}
function manifestCases(m, n) {
  const preferred = m.cases.filter(c => c.track === "REGRESSION_FULL_LABELS");
  const rest = m.cases.filter(c => c.track === "DEVELOPMENT_PARTIAL_LABELS");
  return preferred.concat(rest).slice(0, n);
}
async function planRun(opts, m, manifestSha, dir) {
  if (fs.existsSync(dir)) throw Error("BENCHMARK_OUTPUT_DIRECTORY_EXISTS");
  const models = {
    primary: opts.primaryModel || process.env.SIE_OCR_IMAGE_MODEL || "docling:ocr",
    pdf: opts.pdfModel || process.env.SIE_OCR_PDF_MODEL || "docling:ocr",
    retry: opts.retryModel || process.env.SIE_OCR_RETRY_MODEL || null
  };
  if (models.retry && [models.primary, models.pdf].includes(models.retry))
    throw Error("ALTERNATIVE_MODEL_MUST_DIFFER_FROM_PRIMARY");
  const cases = manifestCases(m, opts.maxCases);
  const plan = {
    schema_version: "1.0", run: opts.run, stage: opts.mode,
    manifest_sha256: manifestSha, manifest_path: path.relative(ROOT, MANIFEST),
    runner_sha256: sha(fs.readFileSync(__filename)),
    metrics_sha256: sha(fs.readFileSync(path.join(ROOT, "src/ocr-phase5-benchmark-metrics.js"))),
    synthetic_only: true, independent_real_acceptance: false,
    models, cases: cases.map(c => ({
      id: c.id, track: c.track, source_sha256: c.source_sha256,
      primary_model: modelFor(c, models), mime_type: c.mime_type,
      quality_stratum: c.quality_stratum, primary_quote: null,
      retry_full_page_quote_diagnostic: null
    })), new_hosted_dispatch_count: 0, actual_credits: "NOT_MEASURED",
    permission_to_dispatch: false
  };
  let client;
  try {
    if (opts.mode === "quote-only" && maybeLoadKey()) {
      client = sdk();
      for (const row of plan.cases) {
        const c = cases.find(x => x.id === row.id), bytes = safeSource(c);
        try {
          row.primary_quote = await quote(client, row.primary_model, bytes, c.mime_type);
        } catch (e) { row.primary_quote_error = harmlessError(e); }
        if (models.retry) {
          try {
            let image = bytes;
            let mime = c.mime_type;
            if (mime === "application/pdf") {
              const raster = await rasterizePdfPages(bytes, { pages: [c.expected_pages] });
              const last = raster.images.find(p => p.page === c.expected_pages);
              if (!last?.bytes) throw Error("PDF_RASTER_PAGE_UNAVAILABLE");
              image = last.bytes; mime = "image/png";
            }
            row.retry_full_page_quote_diagnostic = await quote(client, models.retry, image, mime);
          } catch (e) { row.retry_quote_error = harmlessError(e); }
        }
      }
    } else if (opts.mode === "quote-only") {
      plan.quote_status = "NOT_EXECUTED_NO_HOSTED_SIE_API_KEY";
    } else plan.quote_status = "DRY_RUN_NO_NETWORK";
  } finally { if (client) await client.close(); }
  await fsp.mkdir(dir, { recursive: false, mode: 0o700 });
  const planPath = path.join(dir, "plan.json");
  await fsp.writeFile(planPath, JSON.stringify(plan, null, 2) + "\n",
    { flag: "wx", mode: 0o600 });
  return { plan, planSha: sha(fs.readFileSync(planPath)), planPath };
}
function authorize(auth, plan, planSha, manifestSha) {
  if (auth?.intent !== "AUTHORIZE_HOSTED_SIE_PAID_OCR" ||
      auth?.processing_permitted !== true || auth?.synthetic_only !== true ||
      auth?.no_unsettled_prior_billing_confirmed !== true ||
      auth?.relay_processing_permitted !== false ||
      auth?.plan_sha256 !== planSha || auth?.manifest_sha256 !== manifestSha ||
      auth?.run !== plan.run || auth?.experiment_version !== "1.0" ||
      !Number.isSafeInteger(auth?.max_calls) || auth.max_calls < 1 ||
      !Array.isArray(auth?.approved_case_ids) ||
      !Array.isArray(auth?.approved_models))
    throw Error("EXPLICIT_AUTHORIZATION_MISSING_OR_MISMATCHED");
  const expectedCases = plan.cases.map(c => c.id);
  const expectedModels = [...new Set([plan.models.primary, plan.models.pdf,
    ...(plan.models.retry ? [plan.models.retry] : [])])];
  if (JSON.stringify(auth.approved_case_ids) !== JSON.stringify(expectedCases) ||
      JSON.stringify([...auth.approved_models].sort()) !== JSON.stringify(expectedModels.sort()) ||
      !String(auth.authorizer_reference || "").trim() ||
      !String(auth.processing_approval_reference || "").trim() ||
      !String(auth.spending_approval_reference || "").trim())
    throw Error("AUTHORIZATION_DOES_NOT_COVER_EXACT_CASES_MODELS_OR_PROCESSING");
  const total = micro(auth.total_credit_cap), perCall = micro(auth.per_call_credit_cap);
  if (total <= 0n || perCall <= 0n || perCall > 250000000n ||
      total < perCall) throw Error("INVALID_SPENDING_AUTHORIZATION");
  if (plan.stage !== "quote-only" ||
      plan.cases.some(c => !c.primary_quote?.estimated_credits))
    throw Error("APPROVED_PLAN_REQUIRES_SUCCESSFUL_NONBILLABLE_QUOTES");
  if (plan.models.retry && !plan.cases.every(c => c.retry_full_page_quote_diagnostic?.estimated_credits))
    throw Error("ALTERNATIVE_MODEL_QUOTE_UNAVAILABLE");
  return { total, perCall };
}
function score(expected, rows, stated, availableFields) {
  const line = lineItemDetection(expected.items, rows);
  const fields = extractionMetrics(expected.items, rows);
  const selected = availableFields || FIELDS;
  const filtered = Object.fromEntries(selected.map(f => [f, fields[f]]));
  const sum = rows.length && rows.every(r => /^-?\d+$/.test(String(r.reported_total_paise ?? "")))
    ? rows.reduce((acc, x) => acc + BigInt(x.reported_total_paise), 0n).toString() : null;
  const goldSum = expected.items.every(r => /^-?\d+$/.test(String(r.reported_total_paise ?? "")))
    ? expected.items.reduce((acc, x) => acc + BigInt(x.reported_total_paise), 0n).toString() : null;
  const statedKnown = expected.stated_total_paise != null;
  return { line_items: line, fields: filtered,
    exact_row_count: rows.length === expected.items.length,
    exact_item_sum: sum != null && sum === goldSum,
    exact_stated_total: statedKnown ? String(stated) === String(expected.stated_total_paise) : null,
    total_scored: statedKnown, accepted_automatically: false };
}
async function executeRun(opts, m, manifestSha, dir) {
  const planBytes = fs.readFileSync(path.join(dir, "plan.json"));
  const planSha = sha(planBytes), plan = JSON.parse(planBytes);
  if (plan.runner_sha256 !== sha(fs.readFileSync(__filename)) ||
      plan.metrics_sha256 !== sha(fs.readFileSync(path.join(ROOT, "src/ocr-phase5-benchmark-metrics.js"))))
    throw Error("BENCHMARK_RUNNER_CHANGED_SINCE_QUOTATION");
  const authFile = path.resolve(ROOT, opts.authorization);
  if (!authFile.startsWith(path.join(ROOT, "work") + path.sep))
    throw Error("AUTHORIZATION_FILE_MUST_BE_PRIVATE");
  const auth = JSON.parse(fs.readFileSync(authFile));
  if (!maybeLoadKey()) throw Error("SIE_API_KEY_NOT_CONFIGURED");
  const { total, perCall } = authorize(auth, plan, planSha, manifestSha);
  // A missing application retry cap must stop the entire experiment before
  // the FIRST charged request, rather than fail only after a paid primary.
  if (plan.models.retry) {
    const retryLimit = micro(process.env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS);
    if (retryLimit <= 0n || retryLimit > 250000000n || retryLimit > perCall)
      throw Error("APPLICATION_RETRY_CAP_NOT_APPROVED");
  }
  const ledgerPath = path.join(dir, "dispatch-ledger.jsonl");
  const reportPath = path.join(dir, "report.json");
  const rawDir = path.join(dir, "raw");
  for (const p of [ledgerPath, reportPath, rawDir]) if (fs.existsSync(p))
    throw Error("EXISTING_DISPATCH_OR_RESULTS_REFUSE_REPLAY");
  await fsp.mkdir(rawDir, { mode: 0o700 });
  await fsp.writeFile(ledgerPath, JSON.stringify({
    kind: "AUTHORIZED_BENCHMARK_OPEN", manifest_sha256: manifestSha,
    plan_sha256: planSha, auth_sha256: sha(fs.readFileSync(authFile)),
    total_credit_cap: credits(total), per_call_credit_cap: credits(perCall),
    max_calls: auth.max_calls
  }) + "\n", { flag: "wx", mode: 0o600 });
  let reserved = 0n, dispatched = 0, unknown = false;
  const client = sdk(), results = [];
  let status = "HOSTED_BENCHMARK_PARTIAL";
  const append = row => fs.appendFileSync(ledgerPath, JSON.stringify(row) + "\n", { encoding: "utf8", mode: 0o600 });
  async function dispatch(c, model, bytes, mime, id, stage) {
    if (unknown) throw Error("UNSETTLED_PREVIOUS_DISPATCH");
    if (dispatched >= auth.max_calls) throw Error("AUTHORIZED_CALL_COUNT_EXHAUSTED");
    if (!plan.cases.some(x => x.id === c.id && x.source_sha256 === c.source_sha256) ||
        !auth.approved_models.includes(model))
      throw Error("UNAPPROVED_MODEL_OR_INPUT");
    if (sha(safeSource(c)) !== c.source_sha256) throw Error("ORIGINAL_SOURCE_HASH_CHANGED");
    const q = await quote(client, model, bytes, mime);
    const requested = micro(q.estimated_credits);
    const appCap = micro(stage === "retry" ?
      process.env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS :
      (mime === "application/pdf" ? process.env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS || "200" :
        process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS || "200"));
    if (requested > perCall || requested > appCap || reserved + requested > total)
      throw Error("CHARGEABLE_REQUEST_EXCEEDS_AUTHORIZED_OR_APPLICATION_CAP");
    reserved += requested;
    const inputSha = sha(bytes), request = requestFor(model, bytes, mime);
    append({ kind: "BEFORE_CHARGEABLE_DISPATCH", case_id: c.id, stage, model,
      input_sha256: inputSha, source_sha256: c.source_sha256,
      quote_credits: q.estimated_credits, reserved_total_credits: credits(reserved),
      at: new Date().toISOString() });
    dispatched++;
    const started = Date.now();
    let result;
    try {
      result = await client.extract(model, request.data,
        { ...request.option, waitForCapacity: false });
    } catch (e) {
      unknown = true;
      append({ kind: "DISPATCH_FAILED_BILLING_UNKNOWN", case_id: c.id,
        stage, model, input_sha256: inputSha, elapsed_ms: Date.now() - started,
        error: harmlessError(e), billed: "UNKNOWN" });
      throw Error("DISPATCH_FAILED_BILLING_UNKNOWN_STOP");
    }
    const usage = usageMetadata(result), latency = Date.now() - started;
    unknown = usage.credits_debited == null || Boolean(result?.error);
    const safeRaw = { data: result?.data ?? null, text: result?.text ?? null,
      entities: result?.entities ?? null, model: result?.model ?? model, usage };
    const rawPath = path.join(rawDir, id + ".json");
    await fsp.writeFile(rawPath, JSON.stringify(safeRaw, null, 2) + "\n",
      { flag: "wx", mode: 0o600 });
    append({ kind: "DISPATCH_RESULT", case_id: c.id, stage, model,
      input_sha256: inputSha, latency_ms: latency,
      provider_reported_credits: usage.credits_debited ?? "UNKNOWN",
      request_id: usage.request_id, response_sha256: sha(fs.readFileSync(rawPath)),
      response_error: Boolean(result?.error),
      billing_uncertain: unknown });
    if (unknown) throw Error("UNKNOWN_BILLING_OR_HOSTED_ITEM_ERROR_STOP");
    return { text: outputText(result), markdown: outputText(result), model,
      latency_ms: latency, usage, quote: q, pages: Array.isArray(result?.data?.pages) ?
        result.data.pages : null };
  }
  try {
    for (const row of plan.cases) {
      const c = m.cases.find(x => x.id === row.id);
      const bytes = safeSource(c);
      const primary = await dispatch(c, row.primary_model, bytes, c.mime_type,
        c.id + "-primary", "primary");
      const processed = await processDocument({
        id: c.id, filename: path.basename(c.source_path), mimeType: c.mime_type,
        buffer: bytes, nativeText: false,
        expectedPageCount: c.expected_pages, provider: {
          ocrImage: async () => primary, ocrPdf: async () => primary
        }
      });
      const baseline = parseBillText(processed.document);
      const bill = processed.proposal;
      const summary = proposalView(bill);
      const selectedFields = c.track === "DEVELOPMENT_PARTIAL_LABELS" ?
        ["description", "quantity", "unit_price_paise", "reported_total_paise"] : FIELDS;
      const result = {
        id: c.id, track: c.track, quality_stratum: c.quality_stratum,
        source_sha256: c.source_sha256,
        primary_model: primary.model, latency_ms: primary.latency_ms,
        provider_usage: primary.usage, provider_quote: primary.quote,
        raw_output_sha256: sha(Buffer.from(primary.text)),
        arm_a: score(c.ground_truth, baseline.items, baseline.reconciliation.stated_total_paise, selectedFields),
        arm_b: score(c.ground_truth, bill.structured_proposal.line_items,
          bill.validation.stated_total_paise, selectedFields),
        source_verified_against_image: false,
        review_status: bill.review_status, verification: bill.validation,
        arm_c: { status: "NO_HOSTED_RETRY_ATTEMPTED", actual_retry_calls: 0 }
      };
      const retryPlan = analyzeRetryNeed({ document: processed.document, proposal: summary,
        providerReady: Boolean(plan.models.retry), budget: defaultBudget() });
      result.retry_decision = retryPlan;
      if (retryPlan.retry_required && plan.models.retry) {
        const retry = await executeRetryPlan({
          plan: retryPlan, document: processed.document, sourceBuffer: bytes,
          retryModel: plan.models.retry, primaryModel: primary.model,
          adapters: {
            reparse: async () => verifyLayoutBill(processed.document),
            rasterizePdf: rasterizePdfPages,
            cropRegion: cropSourceRegion,
            ocrImage: async (img, format) => dispatch(c, plan.models.retry,
              Buffer.from(img), format === "jpeg" ? "image/jpeg" : "image/png",
              c.id + "-retry", "retry")
          }
        });
        result.arm_c = { status: retry.attempted ? "UNVERIFIED_CANDIDATE_RETAINED" :
          "RETRY_NOT_PERFORMED", actual_retry_calls: retry.attempts.filter(x => x.inference_used).length,
          strategy: retry.strategy, blocked_reason: retry.blocked_reason,
          attempts: retry.attempts, errors: retry.errors, candidates: [] };
        for (const candidate of retry.candidates) {
          if (typeof candidate.text !== "string") {
            result.arm_c.candidates.push({ origin: candidate.origin, inferred: false }); continue;
          }
          const newDoc = buildDocumentRecord({
            id: c.id, filename: path.basename(c.source_path), mimeType: c.mime_type,
            buffer: bytes, pages: [{ text: candidate.text, markdown: candidate.markdown || candidate.text,
              physical_page: candidate.page || null }],
            extraction: { engine: candidate.model }
          });
          const parsed = verifyLayoutBill(newDoc);
          result.arm_c.candidates.push({
            model: candidate.model, origin: candidate.origin, page: candidate.page,
            output_sha256: sha(Buffer.from(candidate.text)),
            diagnostic_independent_accuracy: c.expected_pages === 1 ?
              score(c.ground_truth, parsed.line_items, parsed.verification.stated_total_paise,
                selectedFields) : null,
            comparison: compareCandidates({
              primary: { items: summary.line_items, totals: summary.totals },
              secondary: { items: parsed.line_items, totals: parsed.totals }
            }),
            automatically_confirmed_money: false
          });
        }
      }
      results.push(result);
      // Write a per-case result without raw clinical text or any named patients.
      await fsp.writeFile(path.join(dir, c.id + "-scores.json"),
        JSON.stringify(result, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      if (unknown) break;
    }
    const alternativeRequests = results.reduce((n, r) =>
      n + (r.arm_c?.actual_retry_calls || 0), 0);
    // A primary-only run cannot close the selective-retry benchmark.
    if (results.length === plan.cases.length && !unknown &&
        plan.models.retry && alternativeRequests > 0)
      status = "HOSTED_BENCHMARK_COMPLETED"; // real-world acceptance still blocked
  } catch (e) {
    append({ kind: "STOPPED_NO_MORE_DISPATCH", error: harmlessError(e),
      message_code: /^[A-Z0-9_]{3,90}$/.test(e?.message || "") ? e.message : "INFERENCE_HALTED",
      possibly_unsettled: unknown });
  } finally {
    await client.close().catch(() => {});
    const report = {
      schema_version: "1.0", status, manifest_sha256: manifestSha,
      plan_sha256: planSha, hosted_dispatch_count: dispatched,
      measured_documents: results.length, planned_documents: plan.cases.length,
      reserved_quote_credits: credits(reserved), unsettled_charges: unknown,
      synthetic_only: true, real_invoice_accuracy_verified: false,
      production_accepted: false, operator_human_review_required: true,
      aggregate: summarize(results),
      stage_statuses: {
        hosted_primary: results.length ? "PARTIAL" : "NOT_VERIFIED",
        hosted_selective_retry: results.some(r => r.arm_c?.actual_retry_calls > 0) ? "PARTIAL" : "NOT_VERIFIED",
        genuine_indian_invoices: "NOT_VERIFIED",
        production_acceptance: "NOT_VERIFIED"
      },
      results
    };
    await fsp.writeFile(reportPath, JSON.stringify(report, null, 2) + "\n",
      { flag: "wx", mode: 0o600 });
    process.stdout.write(JSON.stringify({
      status, report_path: reportPath, dispatch_count: dispatched,
      measured_documents: results.length, unsettled_charges: unknown
    }) + "\n");
  }
}
async function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv), frozen = readManifest();
  const dir = path.join(ROOT, "work/ocr-upgrade", opts.run);
  if (opts.mode !== "execute") {
    const output = await planRun(opts, frozen.manifest, frozen.manifestSha, dir);
    process.stdout.write(JSON.stringify({
      status: opts.mode === "dry-run" ? "DRY_RUN_ONLY_NO_INFERENCE" :
        (output.plan.quote_status || "QUOTE_ONLY_NO_INFERENCE"),
      plan_path: output.planPath, plan_sha256: output.planSha,
      manifest_sha256: frozen.manifestSha,
      cases: output.plan.cases.length,
      estimated_total_primary_credits: credits(output.plan.cases.reduce((acc, c) =>
        acc + (c.primary_quote ? micro(c.primary_quote.estimated_credits) : 0n), 0n)),
      actual_hosted_dispatches: 0
    }) + "\n");
    return;
  }
  await executeRun(opts, frozen.manifest, frozen.manifestSha, dir);
}
if (require.main === module) main().catch(e => {
  console.error("PHASE5_BENCHMARK_REFUSED",
    /^[A-Z0-9_]{3,100}$/.test(e?.message || "") ? e.message : "INTERNAL_BENCHMARK_FAILURE");
  process.exitCode = 1;
});
module.exports = { parseArgs, readManifest, micro, credits, quote, authorize, score, requestFor, planRun };
