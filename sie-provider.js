"use strict";

const { SIEClient } = require("@superlinked/sie-sdk");

const DEFAULTS = {
  baseUrl: "http://127.0.0.1:8080",
  extractionModel: "fastino/gliner2-base-v1",
  embeddingModel: "BAAI/bge-m3",
  rerankerModel: "Qwen/Qwen3-Reranker-0.6B",
  transcriptionModel: "openai/whisper-large-v3-turbo",
  guardModel: "Qwen/Qwen3Guard-Gen-4B",
};

function safeResultText(result) {
  if (typeof result?.data?.text === "string") return result.data.text.trim();
  if (typeof result?.text === "string") return result.text.trim();
  if (typeof result?.entities?.[0]?.text === "string")
    return result.entities[0].text.trim();
  return "";
}

function usageMetadata(result) {
  const request = result?.request || {};
  const usage = request.usage || result?.usage || {};
  const debit = request.creditsDebitedDecimal ?? usage.credits_charged_decimal ??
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

function createSIEProvider(options = {}) {
  const env = options.env || process.env;
  const configured = Boolean(env.SIE_BASE_URL || env.SIE_API_KEY);
  const baseUrl = env.SIE_BASE_URL || (env.SIE_API_KEY ? "https://api.superlinked.com" : DEFAULTS.baseUrl);
  const hosted = new URL(baseUrl).hostname === "api.superlinked.com";
  const client = options.client || (configured
    ? new SIEClient(baseUrl, { apiKey: env.SIE_API_KEY || undefined })
    : null);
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
          headers: env.SIE_API_KEY ? { authorization: `Bearer ${env.SIE_API_KEY}` } : {},
          signal: AbortSignal.timeout(3000),
        });
        return { configured: true, ready: response.ok, mode: response.ok ? (hosted ? "hosted-sie" : "live-sie") : "sie-unavailable" };
      } catch {
        return { configured: true, ready: false, mode: "sie-unavailable" };
      }
    },
    async transcribe(data, format = "webm") {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const result = await client.extract(models.transcription, {
        audio: { data: new Uint8Array(data), format },
      });
      return { text: safeResultText(result), model: models.transcription, latency_ms: Date.now() - started, usage: usageMetadata(result) };
    },
    async ocrImage(data, format = "png") {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const model = env.SIE_OCR_IMAGE_MODEL || (hosted ? "lightonai/LightOnOCR-2-1B" : "microsoft/Florence-2-base");
      if (hosted) {
        const { inspectImageQuality } = require("./document-intelligence");
        const imageCheck = inspectImageQuality(Buffer.from(data), "image/" + format);
        if (imageCheck.status === "RESCAN_REQUIRED") {
          return { text: "", model, latency_ms: Date.now() - started,
            quality_hold: imageCheck, usage: null, format };
        }
      }
      const result = await client.extract(model, {
        images: [new Uint8Array(data)],
      }, { labels: [], adapterOptions: { task: "<OCR>" } });
      return { text: safeResultText(result), model, latency_ms: Date.now() - started, format, usage: usageMetadata(result) };
    },
    async ocrPdf(data) {
      if (!client) throw new Error("SIE is not configured.");
      const started = Date.now();
      const model = env.SIE_OCR_PDF_MODEL || (hosted ? "docling:ocr" : "docling");
      const result = await client.extract(model, {
        document: { data: new Uint8Array(data), format: "pdf" },
      }, { labels: [], ...(hosted ? {} : { adapterOptions: { profile: env.SIE_OCR_PDF_PROFILE || "ocr" } }) });
      const original = { text: safeResultText(result) || String(result?.data?.markdown || ""), model, latency_ms: Date.now() - started, usage: usageMetadata(result) };
      if (env.SIE_PDF_RASTER_REVIEW !== "1" || !hosted) return original;
      const { rasterizePdfPages, choosePdfOcrReviewCandidate } = require("./phase5a-pdf-raster");
      const pageModel = env.SIE_OCR_PDF_PAGE_IMAGE_MODEL;
      if (!pageModel) throw Error("Explicit pinned PDF raster review model required");
      // Verify availability before sending a second copy of the consented source.
      const catalogResponse = await fetch(new URL("/v1/models", baseUrl), {
        headers: { authorization: `Bearer ${env.SIE_API_KEY}` }, signal: AbortSignal.timeout(10000),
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
    },
  };
}

module.exports = { DEFAULTS, createSIEProvider, parseGuardResult, parseQwenGuardResult, safeResultText, usageMetadata };
