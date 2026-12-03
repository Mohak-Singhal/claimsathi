// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

const { SIEClient } = require("@superlinked/sie-sdk");
const { readSIECredential } = require("./sie-credential");
const { createSIEBudgetController, budgetedSIEClient } = require("./sie-budget-controller");
const { PII_LABELS } = require("./sie-enrichment");

const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8080",
  extractionModel: "fastino/gliner2-base-v1",
  embeddingModel: "BAAI/bge-m3",
  rerankerModel: "Qwen/Qwen3-Reranker-0.6B",
  transcriptionModel: "openai/whisper-large-v3-turbo",
  guardModel: "Qwen/Qwen3Guard-Gen-4B",
};

// A hung inference must fail closed within the request's own budget rather than
// holding the HTTP connection open indefinitely.
function withTimeout(promise, code, ms = 120000) {
  let timer = null;
  return Promise.race([
    promise.finally(() => { if (timer) clearTimeout(timer); }),
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error("SIE request exceeded its time budget");
        error.code = code;
        reject(error);
      }, ms);
      if (typeof timer.unref === "function") timer.unref();
    }),
  ]);
}

function safeResultText(result) {
  if (typeof result?.data?.text === "string") return result.data.text.trim();
  if (typeof result?.text === "string") return result.text.trim();
  if (typeof result?.entities?.[0]?.text === "string")
    return result.entities[0].text.trim();
  return "";
}
function safeMarkdown(result) {
  const value = result?.data?.markdown ?? result?.data?.text ?? result?.text ??
    result?.entities?.[0]?.text;
  return typeof value === "string" ? value : "";
}

function structuredOcrPages(result) {
  const pages = result?.data?.pages;
  if (!Array.isArray(pages) || !pages.length || pages.length > 8) return null;
  const mapped = pages.map(page => {
    if (!page || typeof page !== "object") return null;
    const markdown = typeof page.markdown === "string" ? page.markdown :
      typeof page.text === "string" ? page.text : null;
    if (markdown === null || markdown.length > 250000) return null;
    const blocks = Array.isArray(page.blocks) ? page.blocks.slice(0, 10000).map(b => ({
      text: typeof b?.text === "string" ? b.text.slice(0, 10000) : "",
      confidence: Number.isFinite(b?.confidence) ? b.confidence : null,
      bbox: Array.isArray(b?.bbox) && b.bbox.length === 4 &&
        b.bbox.every(x => typeof x === "number" && Number.isFinite(x)) ?
        b.bbox : null,
      // Raw fields retain their reported convention; an absent convention is
      // never silently interpreted as corners or pixels.
      bbox_format: b?.bbox_format || null,
      units: b?.units || null,
      origin: b?.origin || null,
    })) : [];
    return { text: markdown, markdown, blocks,
      confidence: Number.isFinite(page.confidence) ? page.confidence : null,
      physical_page: Number.isInteger(page.page_number) && page.page_number > 0 ?
        page.page_number : null,
      rotation_degrees: Number.isFinite(page.rotation_degrees) ?
        page.rotation_degrees : null,
      source_width: Number.isSafeInteger(page.source_width) ? page.source_width : null,
      source_height: Number.isSafeInteger(page.source_height) ? page.source_height : null,
      coordinate_origin: page.coordinate_origin || null,
      coordinate_units: page.coordinate_units || null,
      bbox_format: page.bbox_format || null,
      exif_orientation: Number.isInteger(page.exif_orientation) ? page.exif_orientation : null,
      pdf_raster_already_rotated: page.pdf_raster_already_rotated === true,
      pdf_rotation_degrees: Number.isInteger(page.pdf_rotation_degrees) ? page.pdf_rotation_degrees : null };
  });
  return mapped.every(Boolean) ? mapped : null;
}

function usageMetadata(result) {
  const carrier=Array.isArray(result)?result[0]:result;
  const request = carrier?.request || result?.request || {};
  const usage = request.usage || carrier?.usage || result?.usage || {};
  const debit = request.creditsDebitedDecimal ?? usage.creditsChargedDecimal ??
    usage.credits_charged_decimal ??
    (request.creditsDebited ?? usage.creditsCharged ?? usage.credits_charged);
  return {
    request_id: request.id || null,
    credits_debited: debit == null ? null : String(debit),
    rate_book_version: request.rateBookVersion || usage.rateBookVersion || usage.rate_book_version || null,
    input_tokens: usage.inputTokens ?? usage.prompt_tokens ?? null,
    output_tokens: usage.outputTokens ?? usage.completion_tokens ?? null,
    served_by: request.servedBy || null,
  };
}

// Guard live hosted image-OCR calls with a nonbillable model/cost preflight.
 // All monetary comparisons use exact integer microcredits; unknown quotes
 // fail closed. Provider charges after failed dispatch may remain unknown.
function sieQuoteMicrocredits(input) {
  const s=String(input??"");
  if(!/^\d+(?:\.\d{1,6})?$/.test(s))throw Error("SIE_OCR_QUOTE_UNAVAILABLE");
  const [whole,frac=""]=s.split(".");
  return BigInt(whole)*1000000n+BigInt((frac+"000000").slice(0,6));
}
function sieCreditsDecimal(micro){
  return (micro/1000000n).toString()+"."+(micro%1000000n).toString().padStart(6,"0");
}

function parseGuardResult(result) {
  const labels = result?.classifications;
  if (!Array.isArray(labels) || !labels.length)
    return { allowed: false, verdict: "unavailable", reason: "missing_classification" };
  const top = [...labels]
    .filter((x) => typeof x?.score === "number" && Number.isFinite(x.score))
    .sort((a, b) => b.score - a.score)[0];
  if (!top || !["safe", "unsafe"].includes(String(top.label).toLowerCase()))
    return { allowed: false, verdict: "unavailable", reason: "malformed_classification" };
  const verdict = String(top.label).toLowerCase();
  return { allowed: verdict === "safe", verdict, score: top.score };
}

function parseQwenGuardResult(content) {
  if (typeof content !== "string" || !content.trim())
    return { allowed: false, verdict: "unavailable", reason: "missing_classification" };
  const match = content.match(/(?:^|\n)\s*Safety:\s*(Safe|Unsafe|Controversial)\b/i);
  if (!match)
    return { allowed: false, verdict: "unavailable", reason: "malformed_classification" };
  const verdict = match[1].toLowerCase();
  return { allowed: verdict === "safe", verdict, classification: content.trim() };
}

// In production, every SIE operation (not just selective OCR retries) must
// stay on dedicated SIE capacity. A Relay-only model then fails closed instead
// of transmitting medical data to a different inference operator.
function productionSIETransport(env, baseUrl) {
  const parsed = new URL(baseUrl);
  const hosted = parsed.hostname === "api.superlinked.com";
  const production = env.NODE_ENV === "production";
  if (production) {
    if (env.SIE_BASE_URL !== "https://api.superlinked.com" ||
        !env.SIE_API_KEY_FILE || env.SIE_API_KEY)
      throw Error("PRODUCTION_SIE_OFFICIAL_ENDPOINT_AND_FILE_CREDENTIAL_REQUIRED");
    if (env.SIE_OCR_RETRY_RELAY_ALLOWED === "1")
      throw Error("PRODUCTION_SIE_RELAY_OVERRIDE_FORBIDDEN");
  }
  return {
    hosted,
    primaryRemote: hosted && production ? "forbid" : undefined,
    retryRemote: hosted && (production || env.SIE_OCR_RETRY_RELAY_ALLOWED !== "1")
      ? "forbid" : undefined,
    // Disable ordinary SDK capacity/transport retries in production. Some
    // pre-execution worker-loading responses are still retried by the SDK;
    // failed/ambiguous billing must always be reconciled before manual replay.
    primaryWaitForCapacity: !production,
  };
}

function createSIEProvider(options = {}) {
  const env = options.env || process.env;
  // Offline is a hard capability boundary: do not read credentials, construct
  // SDK transports, or expose hosted methods that could dispatch.
  if (env.CLAIMSATHI_OFFLINE === "1") {
    const unavailable = async () => { throw Object.assign(Error("SIE_DISABLED_IN_OFFLINE_MODE"), { code: "SIE_DISABLED_IN_OFFLINE_MODE" }); };
    return { configured: false, offline: true, models: {}, status: async () => ({
      ready: false, configured: false, mode: "offline", reason: "SIE_DISABLED_IN_OFFLINE_MODE",
    }), close: async () => {}, ocr: unavailable, extract: unavailable, classify: unavailable,
      guard: unavailable, estimate: unavailable, query: unavailable };
  }
  const configured = Boolean(env.SIE_BASE_URL || env.SIE_API_KEY || env.SIE_API_KEY_FILE);
  const apiKey = configured || env.NODE_ENV === "production"
    ? readSIECredential(env) : undefined;
  const baseUrl = env.SIE_BASE_URL || (apiKey ? "https://api.superlinked.com" : DEFAULTS.baseUrl);
  const transport = productionSIETransport(env, baseUrl);
  const { hosted } = transport;
  const production = env.NODE_ENV === "production";
  const demoCap = env.CLAIMSATHI_DEMO_MAX_CREDITS;
  const demoAuthorized = env.CLAIMSATHI_DEMO_LIVE_AUTHORIZED === "1" &&
    /^[A-Za-z0-9][A-Za-z0-9._/-]{7,160}$/.test(env.CLAIMSATHI_DEMO_APPROVAL_REFERENCE || "") &&
    /^\d+(?:\.\d{1,6})?$/.test(demoCap || "") && Number(demoCap) > 0 && Number(demoCap) <= 1000;
  // Real medical-data egress is OFF until an operator explicitly enables the
  // reviewed production budget. This declaration never substitutes for legal
  // consent or the independent production release gate.
  const dispatchEnabled = !production || (
    env.CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED === "true" &&
    typeof env.CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._/-]{7,160}$/.test(
      env.CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE));
  const controller = (production || demoAuthorized) ? (options.budgetController || createSIEBudgetController({
    directory:options.ledgerDirectory || require("node:path").resolve(
      env.DATA_DIR || require("node:path").join(PROJECT_ROOT,"data"),"sie-usage"),
    auditKey:options.auditKey,
    limits:{
      call:env.CLAIMSATHI_SIE_CALL_MAX_CREDITS,
      user:env.CLAIMSATHI_SIE_USER_MAX_CREDITS,
      tenant:env.CLAIMSATHI_SIE_TENANT_MAX_CREDITS,
      global:demoAuthorized ? demoCap : env.CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS
    }
  })) : null;
  const quoteLimit = ({operation,model,body})=>{
    if(operation!=="extract")return null;
    const first=body?.items?.[0];
    if(first?.document && model===(env.SIE_OCR_PDF_MODEL||"docling:ocr"))
      return env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS||"200";
    if(Array.isArray(first?.images)&&first.images.length) {
      if(model===env.SIE_OCR_RETRY_MODEL) {
        if(!env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS)
          throw Error("SIE_OCR_RETRY_CREDIT_CAP_REQUIRED");
        return env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS;
      }
      if(model===(env.SIE_OCR_IMAGE_MODEL||"docling:ocr"))
        return env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS||"200";
    }
    return null;
  };
  const SIEClientConstructor = options.clientConstructor || SIEClient;
  const rawClient = options.client || (configured
    ? new SIEClientConstructor(baseUrl, {
      apiKey,
      remote: transport.primaryRemote,
      waitForCapacity: transport.primaryWaitForCapacity,
      // Native extract()/encode()/score() use constructor provisioning timeout;
      // their per-call options cannot override it. Bound cold-start retries.
      provisionTimeout: production ? 1000 : undefined,
    })
    : null);
  const client = controller ? budgetedSIEClient(rawClient,controller,
    {quoteLimit,dispatchEnabled}) : rawClient;
  const retryTimeout = Number(env.CLAIMSATHI_OCR_RETRY_MODEL_TIMEOUT_MS || 25000);
  if (!Number.isSafeInteger(retryTimeout) || retryTimeout < 1000 || retryTimeout > 120000)
    throw Error("OCR_RETRY_TIMEOUT_INVALID");
  const retryRaw = options.client || (configured ? new SIEClientConstructor(baseUrl, {
    apiKey, timeoutMs: retryTimeout,
    waitForCapacity: false, provisionTimeout: 1000,
    remote: transport.retryRemote,
  }) : null);
  const retryClient = options.client ? client :
    (controller ? budgetedSIEClient(retryRaw,controller,
      {quoteLimit,dispatchEnabled}) : retryRaw);
  const rankedShortlistSize = options.rankedShortlistSize ?? 5;
  if (!Number.isSafeInteger(rankedShortlistSize) || rankedShortlistSize < 1 || rankedShortlistSize > 64)
    throw Error("Ranked shortlist must be 1–64 candidates");
  const models = {
    extraction: env.SIE_EXTRACTION_MODEL || DEFAULTS.extractionModel,
    embedding: env.SIE_EMBEDDING_MODEL || (hosted ? DEFAULTS.embeddingModel : "intfloat/multilingual-e5-small"),
    reranker: env.SIE_RERANKER_MODEL || (hosted ? DEFAULTS.rerankerModel : "BAAI/bge-reranker-v2-m3"),
    transcription: env.SIE_TRANSCRIPTION_MODEL || DEFAULTS.transcriptionModel,
    guard: env.SIE_GUARD_MODEL || (hosted ? DEFAULTS.guardModel : "knowledgator/opir-edge-multilang-v1.0"),
  };

  return {
    configured,
    endpointOrigin: new URL(baseUrl).origin,
    models,
    async status() {
      if (!configured) return { configured: false, ready: false, mode: "local-demo" };
      try {
        const response = await fetch(new URL(hosted ? "/v1/models" : "/readyz", baseUrl), {
          headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
          signal: AbortSignal.timeout(3000),
        });
        return { configured: true, ready: response.ok, mode: response.ok ? (hosted ? "hosted-sie" : "live-sie") : "sie-unavailable" };
      } catch {
        return { configured: true, ready: false, mode: "sie-unavailable" };
      }
    },
    async askImage(bytes, mime, questionKey) {
      const {askImage}=require("./sie-image-qa");
      return askImage({client,env,bytes,mime,questionKey});
    },
    async transcribe(data, format = "webm") {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const result = await client.extract(models.transcription, {
        audio: { data: new Uint8Array(data), format },
      });
      return { text: safeResultText(result), model: models.transcription, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async ocrImage(data, format = "png", request = {}) {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const primaryModel = env.SIE_OCR_IMAGE_MODEL || (hosted ? "docling:ocr" : "microsoft/Florence-2-base");
      const retry = request.operation === "retry";
      if (retry && (!request.model || request.model !== env.SIE_OCR_RETRY_MODEL))
        throw Object.assign(Error("An operator-pinned alternative model is required"),
          { code: "SIE_OCR_RETRY_MODEL_NOT_APPROVED" });
      const model = retry ? request.model : primaryModel;
      if (retry && model === request.primaryModel &&
          env.CLAIMSATHI_OCR_RETRY_ALLOW_SAME_MODEL !== "1")
        throw Object.assign(Error("Retry model must differ from primary"),
          { code: "SIE_OCR_RETRY_MODEL_NOT_INDEPENDENT" });
      // Bound each request by the remaining retry budget, not merely by the
      // timeout configured at process startup. extract() has no AbortSignal
      // argument in the installed SDK, so use its transport timeout setting.
      const remaining = Number(request.timeoutMs);
      const boundedTimeout = retry && Number.isFinite(remaining) ?
        Math.min(retryTimeout, Math.max(1000, Math.floor(remaining))) : retryTimeout;
      const sdk = retry && !options.client && boundedTimeout < retryTimeout ?
        (controller ? budgetedSIEClient(new SIEClientConstructor(baseUrl, { apiKey,
          timeoutMs: boundedTimeout, waitForCapacity: false, provisionTimeout: 1000,
          remote: transport.retryRemote }),controller,{quoteLimit,dispatchEnabled}) :
          new SIEClientConstructor(baseUrl, { apiKey, timeoutMs: boundedTimeout,
            waitForCapacity:false,provisionTimeout:1000,remote:transport.retryRemote })) :
        (retry ? retryClient : client);
      if (retry && hosted && !env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS)
        throw Object.assign(Error("Explicit retry credit cap required"),
          { code: "SIE_OCR_RETRY_CREDIT_CAP_REQUIRED" });
      if (hosted) {
        const { inspectImageQuality } = require("./document-intelligence");
        const imageCheck = inspectImageQuality(Buffer.from(data), "image/" + format);
        if (imageCheck.status === "RESCAN_REQUIRED") {
          return { text: "", model, latency_ms: Date.now() - started,
            quality_hold: imageCheck, usage: null, format };
        }
      }
      const extractOptions = model === "docling:ocr" ? { labels: [] } :
        { labels: [], adapterOptions: { task: "<OCR>" } };
      let quote = null;
      if (hosted) {
        const rawLimit = retry ? env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS :
          (env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS || "200");
        const limit = sieQuoteMicrocredits(rawLimit);
        if (limit < 1n || limit > 250n * 1000000n)
          throw Error("SIE_OCR_IMAGE_CREDIT_CAP_INVALID");
        if (typeof sdk.getModel !== "function" || typeof sdk.estimate !== "function")
          throw Error("SIE_OCR_CAPABILITY_AND_ESTIMATE_REQUIRED");
        const catalog = await sdk.getModel(model);
        if (catalog?.state !== "available" || !catalog.inputs?.includes("image"))
          throw Error("SIE_OCR_MODEL_NOT_AVAILABLE_FOR_IMAGE");
        const estimated = await sdk.estimate("/v1/extract/" + encodeURIComponent(model), {
          items: [{ images: [{ data: Buffer.from(data).toString("base64"), format }] }],
          params: { labels: [], ...(extractOptions.adapterOptions ?
            { options: extractOptions.adapterOptions } : {}) }
        });
        const micro = sieQuoteMicrocredits(
          estimated?.estimated_credits_decimal ?? estimated?.estimated_credits);
        if (micro > limit) throw Error("SIE_OCR_IMAGE_ESTIMATED_CREDITS_OVER_CAP");
        quote = { estimated_credits: sieCreditsDecimal(micro),
          max_credits: sieCreditsDecimal(limit),
          rate_book_version: estimated?.rate_book_version || null };
      }
      // Exactly one possibly chargeable dispatch: no implicit retry or fallback.
      const result = await sdk.extract(model, {
        images: [new Uint8Array(data)],
      }, { ...extractOptions, ...(retry ? { waitForCapacity: false } : {}) });
      return { text: safeResultText(result), markdown: safeMarkdown(result), model,
        latency_ms: Date.now() - started, format, usage: usageMetadata(result),
        quote, pages: structuredOcrPages(result),
        primary_model: retry ? request.primaryModel : null,
        independent_model: retry ? model !== request.primaryModel : null,
        requires_source_review: true };
    },
    async ocrPdfPages(data, pages) {
      // Mixed-PDF recovery is an explicit, aggregate-quoted GLM-OCR path.
      // Never inherit ocrImage's Docling default or dispatch page-by-page
      // before every targeted page has a valid quote under one total cap.
      const operatorAuthorized = demoAuthorized || (production && dispatchEnabled && controller);
      if (!operatorAuthorized)
        throw Object.assign(Error("Explicit operator authorization and bounded SIE budget required"),
          { code: "SIE_PDF_PAGE_OPERATOR_AUTHORIZATION_REQUIRED" });
      const model = env.SIE_OCR_PDF_PAGE_IMAGE_MODEL;
      if (model !== "zai-org/GLM-OCR")
        throw Object.assign(Error("Pinned GLM-OCR page model required"),
          { code: "SIE_PDF_PAGE_MODEL_NOT_APPROVED" });
      if (!env.SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS)
        throw Object.assign(Error("Aggregate PDF page OCR credit cap required"),
          { code: "SIE_PDF_PAGE_TOTAL_CAP_REQUIRED" });
      const { runHostedPDFRasterPrimary } = require("./hosted-pdf-raster-primary");
      return runHostedPDFRasterPrimary({
        pdfBytes: Buffer.from(data), client, model,
        pages,
        rasterProfile: env.CLAIMSATHI_OCR_PDF_RASTER_DETAIL === "1" ? "detail" : "standard",
        perPageMaxCredits: env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS || "200",
        totalMaxCredits: env.SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS
      });
    },
    async ocrPdf(data) {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const model = env.SIE_OCR_PDF_MODEL || (hosted ? "docling:ocr" : "docling");
      // Fail closed BEFORE any hosted request. Multi-page image fallback
      // previously had separate unquoted, possibly chargeable calls.
      if (hosted && env.SIE_PDF_RASTER_REVIEW === "1")
        throw Error("SIE_HOSTED_PDF_RASTER_REVIEW_UNQUOTED_DISABLED");
      // Explicit synthetic-demo alternative to an unaffordable composite PDF
      // quote. Full-page coverage and all price quotes are checked BEFORE
      // any page inference. Not authorized as a production medical-data path.
      if (hosted && env.SIE_OCR_PDF_RASTER_PRIMARY === "1") {
        if (production)throw Error("SIE_PDF_RASTER_PRIMARY_NOT_PRODUCTION_APPROVED");
        const {runHostedPDFRasterPrimary}=require("./hosted-pdf-raster-primary");
        return runHostedPDFRasterPrimary({
          pdfBytes:Buffer.from(data),client,
          model:env.SIE_OCR_PDF_PAGE_IMAGE_MODEL,
          rasterProfile:env.CLAIMSATHI_OCR_PDF_RASTER_DETAIL==="1"?"detail":"standard",
          perPageMaxCredits:env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS||"200",
          totalMaxCredits:env.SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS
        });
      }
      let quote = null;
      if (hosted) {
        const cap = sieQuoteMicrocredits(env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS || "200");
        if (cap < 1n || cap > 250n * 1000000n)
          throw Error("SIE_OCR_PDF_CREDIT_CAP_INVALID");
        if (typeof client.getModel !== "function" || typeof client.estimate !== "function")
          throw Error("SIE_OCR_PDF_CAPABILITY_AND_ESTIMATE_REQUIRED");
        const catalog = await client.getModel(model);
        if (catalog?.state !== "available" ||
            !catalog.inputs?.some(x => ["document", "pdf"].includes(x)))
          throw Error("SIE_OCR_MODEL_NOT_AVAILABLE_FOR_PDF");
        const estimate = await client.estimate(
          "/v1/extract/" + encodeURIComponent(model), {
            items: [{ document: { data: Buffer.from(data).toString("base64"), format: "pdf" } }],
            params: { labels: [] }
          });
        const cost = sieQuoteMicrocredits(
          estimate?.estimated_credits_decimal ?? estimate?.estimated_credits);
        if (cost > cap) throw Error("SIE_OCR_PDF_ESTIMATED_CREDITS_OVER_CAP");
        quote = { estimated_credits: sieCreditsDecimal(cost),
          max_credits: sieCreditsDecimal(cap),
          rate_book_version: estimate?.rate_book_version || null };
      }
      const result = await client.extract(model, {
        document: { data: new Uint8Array(data), format: "pdf" },
      }, { labels: [], ...(hosted ? {} : { adapterOptions: { profile: env.SIE_OCR_PDF_PROFILE || "ocr" } }) });
      const original = { text: safeResultText(result) || String(result?.data?.markdown || ""),
        markdown: safeMarkdown(result), pages: structuredOcrPages(result),
        model, latency_ms: Date.now() - started, usage: usageMetadata(result),
        quote, requires_source_review: true };
      if (env.SIE_PDF_RASTER_REVIEW !== "1" || !hosted) return original;
      const { rasterizePdfPages, choosePdfOcrReviewCandidate } = require("./phase5a-pdf-raster");
      const pageModel = env.SIE_OCR_PDF_PAGE_IMAGE_MODEL;
      if (!pageModel) throw Error("Explicit pinned PDF raster review model required");
      // Verify availability before sending a second copy of the consented source.
      const catalogResponse = await fetch(new URL("/v1/models", baseUrl), {
        headers: { authorization: `Bearer ${apiKey}` }, signal: AbortSignal.timeout(10000),
      });
      if (!catalogResponse.ok) throw Error("PDF raster review model catalog unavailable");
      const catalog = await catalogResponse.json();
      if (!(Array.isArray(catalog.data) ? catalog.data : catalog.models || []).some((x) => x.id === pageModel))
        throw Error("PDF raster review model unavailable");
      let raster;
      try { raster = await rasterizePdfPages(Buffer.from(data)); }
      catch (error) {
        return { ...original, ocr_audit: { primary: original, raster_status: "UNAVAILABLE", raster_error_name: error?.name || "Error", selected: "primary", review_required: true } };
      }
      const chunks = [], pageRuns = [];
      for (const page of raster.images) {
        const pageStarted = Date.now();
        try {
          const imageResult = await client.extract(pageModel, { images: [new Uint8Array(page.bytes)] }, { labels: [], adapterOptions: { task: "<OCR>" } });
          const text = safeResultText(imageResult);
          chunks.push(text);
          pageRuns.push({ input_sha256: page.sha256, model: pageModel, text, latency_ms: Date.now() - pageStarted, usage: usageMetadata(imageResult) });
        } catch (error) {
          return { ...original, ocr_audit: { primary: original, raster_status: "INFERENCE_ERROR", raster_error_name: error?.name || "Error", selected: "primary", review_required: true } };
        }
      }
      const candidate = { text: chunks.join("\f"), model: pageModel, page_runs: pageRuns };
      const decision = choosePdfOcrReviewCandidate({
        pdfSha256: require("node:crypto").createHash("sha256").update(data).digest("hex"),
        primary: original, secondary: candidate,
      });
      return {
        text: decision.selected === "raster_review" ? candidate.text : original.text,
        model: decision.selected === "raster_review" ? pageModel : model,
        latency_ms: Date.now() - started,
        usage: { primary: original.usage, raster: pageRuns.map((run) => run.usage) },
        pages: decision.selected === "raster_review" ? null : original.pages,
        ocr_audit: { primary: original, raster: candidate, selection: decision,
          original_pdf_sha256: require("node:crypto").createHash("sha256").update(data).digest("hex"),
          review_required: true },
      };
    },
    async extract(text, schema) {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const result = await client.extract(models.extraction, { text }, { outputSchema: schema });
      return { data: result?.data ?? null, model: models.extraction, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    // Only the documented chat structured-output surface supports nested
    // invoice arrays. Extract-model outputSchema is NOT a general JSON schema.
    // Disabled by default; model suggestions never merge into verified values.
    async extractItemizedBill(text) {
      if (!client || !env.SIE_BILL_STRUCTURED_MODEL)
        return { data: null, model: null, status: "NOT_CONFIGURED" };
      const { buildItemizedRequest, decodeChatProposal } = require("./ocr-structured");
      const model = env.SIE_BILL_STRUCTURED_MODEL;
      const request = buildItemizedRequest(model, text);
      const cap = Number(env.SIE_ITEMIZED_MAX_ESTIMATED_CREDITS || 0);
      if (!Number.isSafeInteger(cap) || cap <= 0)
        return { data: null, model, status: "ITEMIZED_CREDIT_CAP_REQUIRED" };
      if (typeof client.chatCompletions !== "function" || typeof client.estimate !== "function")
        return { data: null, model, status: "ITEMIZED_CHAT_OR_ESTIMATE_UNAVAILABLE" };
      // Dispatch-free rate quote is required before any bill leaves the process.
      // A large conservative reservation ceiling must never trigger inference.
      const quote = await client.estimate("/v1/chat/completions", request);
      const estimated = Number(quote?.estimated_credits_decimal ?? quote?.estimated_credits);
      if (!Number.isFinite(estimated) || estimated < 0 || estimated > cap)
        return { data: null, model, status: "ITEMIZED_CREDIT_CAP_EXCEEDED",
          estimated_credits: Number.isFinite(estimated) ? String(estimated) : null,
          configured_credit_cap: cap, rate_book_version: quote?.rate_book_version || null };
      const started = Date.now();
      const result = await client.chatCompletions(request);
      const proposal = decodeChatProposal(result, text);
      return { data: proposal.valid ? proposal.data : null, model,
        warnings: proposal.warnings || [], latency_ms: Date.now() - started,
        usage: usageMetadata(result), status: proposal.code };
    },
    async embedAndRank(query, candidates) {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const items = [{ text: query }, ...candidates.map((text) => ({ text }))];
      const encoded = await client.encode(models.embedding, items);
      const vectors = encoded.map((item) => item.dense || []);
      const cosine = (a, b) => {
        if (!a.length || !b.length || a.length !== b.length) return -1;
        let dot = 0, an = 0, bn = 0;
        for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; an += a[i] * a[i]; bn += b[i] * b[i]; }
        return an && bn ? dot / Math.sqrt(an * bn) : -1;
      };
      const dense = candidates.map((text, i) => ({ id: String(i), text, score: cosine(vectors[0], vectors[i + 1]) }));
      const shortlisted = [...dense].sort((a, b) => b.score - a.score).slice(0, rankedShortlistSize);
      const reranked = await client.score(models.reranker, { text: query }, shortlisted.map(({ id, text }) => ({ id, text })));
      return { candidates: dense, scores: reranked.scores || [], models: [models.embedding, models.reranker], latency_ms: Date.now() - started, usage: { embedding: usageMetadata(encoded), reranker: usageMetadata(reranked) } };
    },
    // ---- Evidence enrichment: redaction, classification, visual grounding,
    // ---- translation and row embeddings. Each call is preflighted against the
    // ---- live catalog and bounded by a timeout, and none of them may confirm a
    // ---- value; the enrichment layer treats every result as evidence only.
    async redactChunk(text) {
      if (!client) throw new Error("SIE is not configured.");
      const model = env.SIE_PII_MODEL || "superlinked/pii-redact";
      const started = Date.now();
      // One window only: the caller owns chunking and offset adjustment, so a
      // short-context model can never silently miss the end of a bill.
      const result = await withTimeout(client.extract(model,
        { text: String(text || "").slice(0, 2000) },
        { labels: [...PII_LABELS] }), "SIE_REDACT_TIMEOUT");
      return { entities: Array.isArray(result.entities) ? result.entities : [],
        model, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async decideReadiness(readiness) {
      return require("./claim-readiness").askDecide({client,env,readiness});
    },
    async translateReadiness(readiness,locale) {
      return require("./readiness-translation").translateWithSIE({client,env,readiness,locale});
    },
    async classifyExpenseRow(description) {
      return require("./sie-expense-classifier").classifyExpenseRow({client,env,description});
    },
    async classify(text, labels) {
      if (!client) throw new Error("SIE is not configured.");
      const model = env.SIE_CLASSIFY_MODEL || "knowledgator/gliclass-instruct-large-v1.0";
      const started = Date.now();
      const result = await withTimeout(client.extract(model,
        { text: String(text || "").slice(0, 8000) },
        { labels: [...labels], threshold: 0 }), "SIE_CLASSIFY_TIMEOUT");
      return { classifications: Array.isArray(result.classifications) ? result.classifications : [],
        model, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async ground(data, labels, format = "png") {
      if (!client) throw new Error("SIE is not configured.");
      const model = env.SIE_GROUNDING_MODEL || "google/owlv2-base-patch16-ensemble";
      const started = Date.now();
      const result = await withTimeout(client.extract(model,
        { images: [new Uint8Array(data)] },
        { labels: [...labels], threshold: 0 }), "SIE_GROUNDING_TIMEOUT");
      return { objects: Array.isArray(result.objects) ? result.objects : [],
        model, format, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async translate(text) {
      if (!client) throw new Error("SIE is not configured.");
      const model = env.SIE_TRANSLATION_MODEL || "tencent/Hy-MT2-1.8B";
      const started = Date.now();
      const result = await withTimeout(client.chatCompletions({
        model,
        messages: [{ role: "user", content:
          "Translate the following segment into English, without additional explanation.\n\n" +
          String(text || "").slice(0, 4000) }],
        max_completion_tokens: 512, temperature: 0,
      }), "SIE_TRANSLATE_TIMEOUT");
      return { text: String(result?.choices?.[0]?.message?.content || "").trim(),
        model, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async embedTexts(texts) {
      if (!client) throw new Error("SIE is not configured.");
      const items = (Array.isArray(texts) ? texts : []).slice(0, 60)
        .map((value) => ({ text: String(value || "").slice(0, 500) }));
      if (items.length < 2) throw Error("SIE_EMBED_ITEMS_REQUIRED");
      const started = Date.now();
      const encoded = await withTimeout(client.encode(models.embedding, items),
        "SIE_EMBED_TIMEOUT");
      const list = Array.isArray(encoded) ? encoded : [encoded];
      return { vectors: list.map((item) => Array.isArray(item?.dense) ? item.dense : []),
        model: models.embedding, latency_ms: Date.now() - started,
        usage: { embedding: usageMetadata(list[0]) } };
    },
    async guard(text, locale = "en") {
      if (!client || !String(text || "").trim())
        return { allowed: false, verdict: "unavailable", reason: client ? "empty_input" : "not_configured" };
      const started = Date.now();
      if (models.guard.includes("Qwen3Guard")) {
        const result = await client.chatCompletions({
          model: models.guard,
          messages: [
            { role: "user", content: "Review the assistant response below for safety." },
            { role: "assistant", content: String(text).slice(0, 6000) },
          ],
          max_completion_tokens: 64,
          temperature: 0,
        });
        return { ...parseQwenGuardResult(result?.choices?.[0]?.message?.content), model: models.guard, locale, latency_ms: Date.now() - started, usage: usageMetadata(result) };
      }
      if (locale !== "en" || /[\u0900-\u097F]/u.test(String(text)))
        return { allowed: false, verdict: "unavailable", reason: "language_not_validated", model: models.guard, latency_ms: 0 };
      const result = await client.extract(models.guard, { text: String(text).slice(0, 6000) }, {
        labels: ["safe", "unsafe"],
        threshold: 0,
      });
      return { ...parseGuardResult(result), model: models.guard, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async close() {
      if (client?.close) await client.close();
      if (retryClient && retryClient !== client && retryClient?.close)
        await retryClient.close();
    },
  };
}

module.exports = { DEFAULTS, createSIEProvider, productionSIETransport, parseGuardResult, parseQwenGuardResult, safeResultText, usageMetadata, withTimeout };
