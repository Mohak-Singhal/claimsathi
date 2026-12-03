// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// SIE enrichment layer. Everything here is either a pure function over
// model output or an orchestration step that takes injected adapters, so the
// decision logic is testable without network access. The rules the rest of the
// app already relies on still apply: model output is evidence, never a
// confirmed value, and nothing here rewrites or deletes an extracted amount.

const PII_LABELS = Object.freeze(["person", "phone number", "aadhaar",
  "email", "address", "date of birth", "pan", "account number"]);
const DOCUMENT_LABELS = Object.freeze(["hospital bill", "discharge summary",
  "policy schedule", "prescription", "laboratory report", "pharmacy bill"]);
const FIELD_PROMPTS = Object.freeze(["grand total", "patient name",
  "hospital name", "bill date"]);

const {scanPII}=require("./privacy-screen");
const NON_LATIN = /[\u0900-\u097F\u0980-\u09FF\u0A80-\u0AFF\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/u;

// Overlapping PII spans are common (a model often returns both "Aadhaar 1234…"
// and the digits alone). Keep the widest span per region so redaction is
// deterministic and cannot leave a partial identifier behind.
// pii-redact is a short-context model (384 tokens), so a long bill is scanned in
// contiguous windows and every span is shifted back to the original text. A
// window boundary never splits a line unless a single line is itself oversized.
function chunkText(text, maxChars = 1200) {
  const source = String(text || "");
  if (!source) return [];
  const chunks = [];
  let offset = 0;
  while (offset < source.length) {
    let end = Math.min(source.length, offset + maxChars);
    if (end < source.length) {
      const newline = source.lastIndexOf("\n", end);
      if (newline > offset + Math.floor(maxChars / 2)) end = newline + 1;
    }
    chunks.push({ text: source.slice(offset, end), offset });
    offset = end;
    if (chunks.length >= 40) break;
  }
  return chunks;
}

function mergeSpans(entities) {
  const spans = (Array.isArray(entities) ? entities : [])
    .filter((entity) => entity && typeof entity.text === "string" &&
      Number.isInteger(entity.start) && Number.isInteger(entity.end) &&
      entity.start >= 0 && entity.end > entity.start)
    .map((entity) => ({ start: entity.start, end: entity.end,
      label: String(entity.label || "redacted") }))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last && span.start >= last.start && span.end <= last.end) continue;
    if (last && span.start < last.end) { last.end = Math.max(last.end, span.end); continue; }
    merged.push({ ...span });
  }
  return merged;
}

function redactText(text, entities) {
  const source = String(text || "");
  const spans = mergeSpans(entities).filter((span) => span.end <= source.length);
  const counts = {};
  let out = "", cursor = 0;
  for (const span of spans) {
    const label = span.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "redacted";
    const token = "[" + label.toUpperCase() + "]";
    counts[label] = (counts[label] || 0) + 1;
    out += source.slice(cursor, span.start) + token;
    cursor = span.end;
  }
  out += source.slice(cursor);
  return { text: out, span_count: spans.length, counts,
    character_count: source.length };
}

// A declared kind is a user statement; a model suggestion can only ever flag a
// disagreement for confirmation, never silently reclassify the document.
function classifyDocument({ classifications, declared = null } = {}) {
  const ranked = (Array.isArray(classifications) ? classifications : [])
    .filter((item) => item && typeof item.label === "string" &&
      Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((item) => ({ label: item.label, score: Math.round(item.score * 1000) / 1000 }));
  const top = ranked[0] || null;
  const outOfScope = top ? !DOCUMENT_LABELS.includes(top.label) : false;
  const declaredMatches = top && declared ? top.label === declared : null;
  return {
    suggested_kind: top ? top.label : null,
    confidence: top ? top.score : null,
    ranked,
    declared_kind: declared,
    declared_matches_suggestion: declaredMatches,
    requires_claimant_confirmation: top ? declaredMatches !== true : false,
    note: outOfScope
      ? "The classifier's best label is outside the supported document kinds; treat it as a hint only."
      : "A label is a suggestion. The claimant's declared document kind is what the review uses.",
  };
}

// owlv2 returns pixel [x, y, w, h] against the image it was given. Convert to
// fractions once, clamp, drop unusable boxes and never invent geometry.
function groundFields({ objects, width, height } = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return { boxes: [], usable: false,
      note: "Image dimensions are unknown, so no overlay can be positioned." };
  const boxes = [];
  for (const object of Array.isArray(objects) ? objects : []) {
    const bbox = object?.bbox;
    if (!Array.isArray(bbox) || bbox.length !== 4) continue;
    if (!bbox.every((n) => typeof n === "number" && Number.isFinite(n))) continue;
    const [x, y, w, h] = bbox;
    if (w <= 0 || h <= 0) continue;
    const clamp = (value) => Math.round(Math.max(0, Math.min(1, value)) * 1e6) / 1e6;
    const left = clamp(x / width);
    const top = clamp(y / height);
    const right = clamp((x + w) / width);
    const bottom = clamp((y + h) / height);
    if (right - left < 0.005 || bottom - top < 0.002) continue;
    boxes.push({ label: String(object.label || "field"),
      score: Number.isFinite(object.score) ? Math.round(object.score * 1000) / 1000 : null,
      bbox_fraction: [left, top, right, bottom] });
  }
  boxes.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return { boxes, usable: boxes.length > 0,
    note: boxes.length
      ? "Candidate areas only. Low-confidence boxes are not evidence that the field is correct; check the document."
      : "No candidate areas were detected; nothing is drawn on the document." };
}

function needsTranslation(text) {
  const value = String(text || "");
  return NON_LATIN.test(value);
}

// Translation produces a working copy. Each line keeps its original text and
// line index, and a failed or empty translation is recorded, never backfilled.
function translationPlan({ lines, limit = 40 } = {}) {
  const source = (Array.isArray(lines) ? lines : [])
    .map((value, index) => ({ index, text: String(value ?? "") }))
    .filter((line) => needsTranslation(line.text));
  return {
    required: source.length > 0,
    line_count: source.length,
    selected: source.slice(0, limit),
    skipped: Math.max(0, source.length - limit),
  };
}

// Hosted translation has a slow cold start (measured: ~100 s on the first
// call), so one batched request is sent instead of one per line. Lines are
// paired only when the model returns the same number of lines: a merged or
// reshaped answer is reported as unverified rather than guessed at.
function applyTranslation({ plan, translateBatch } = {}) {
  const selected = Array.isArray(plan?.selected) ? plan.selected : [];
  if (!selected.length) return { lines: [], translated_count: 0, failed_count: 0,
    original_preserved: true, status: "NOT_REQUIRED",
    note: "No line needed translation." };
  let block = null, error = null;
  try {
    block = translateBatch ? translateBatch(selected.map((line) => line.text).join("\n")) : null;
    if (typeof block !== "string" || !block.trim()) error = "TRANSLATION_UNUSABLE";
  } catch (cause) {
    error = cause?.code || "TRANSLATION_FAILED";
  }
  const parts = typeof block === "string" ? block.split(/\r?\n/).map((part) => part.trim()) : [];
  // A trailing empty line from the model is tolerated; any other count change
  // means the line mapping cannot be trusted.
  while (parts.length && !parts.at(-1)) parts.pop();
  const aligned = !error && parts.length === selected.length;
  const lines = selected.map((line, index) => {
    const english = aligned && parts[index] && !needsTranslation(parts[index])
      ? parts[index].slice(0, 4000) : null;
    return { line_index: line.index, original: line.text.slice(0, 4000), english,
      status: english ? "TRANSLATED" : (error ||
        (aligned ? "TRANSLATION_UNUSABLE" : "TRANSLATION_LINE_ALIGNMENT_UNVERIFIED")) };
  });
  return {
    lines,
    status: lines.every((line) => line.status === "TRANSLATED") ? "TRANSLATED" : "PARTIAL",
    translated_count: lines.filter((line) => line.status === "TRANSLATED").length,
    failed_count: lines.filter((line) => line.status !== "TRANSLATED").length,
    original_preserved: true,
    note: "The English line is a working copy for review. The original bill text stays the source of record.",
  };
}

function cosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return -1;
  let dot = 0, an = 0, bn = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; an += a[i] * a[i]; bn += b[i] * b[i]; }
  return an && bn ? dot / Math.sqrt(an * bn) : -1;
}

// Semantically similar rows are a review signal, never a removal: two different
// procedures can share wording, and a real duplicate must still be rejected by
// the claimant.
function duplicateChargeCandidates({ rows, vectors, threshold = 0.93 } = {}) {
  const items = Array.isArray(rows) ? rows : [];
  const list = Array.isArray(vectors) ? vectors : [];
  if (items.length !== list.length || items.length < 2) return { pairs: [], usable: false };
  const pairs = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const similarity = cosine(list[i], list[j]);
      if (similarity < threshold) continue;
      const a = items[i], b = items[j];
      const sameAmount = a.reported_total_paise != null &&
        a.reported_total_paise === b.reported_total_paise;
      pairs.push({ first_item_id: a.id ?? null, second_item_id: b.id ?? null,
        similarity: Math.round(similarity * 1000) / 1000,
        same_reported_total: sameAmount,
        review_only: true });
    }
  }
  pairs.sort((a, b) => b.similarity - a.similarity);
  return { pairs: pairs.slice(0, 20), usable: true,
    note: "Possible repeats are listed for the claimant. Nothing is merged, removed or marked payable." };
}

async function runEnrichment({ document, text, image, declaredKind, adapters } = {}) {
  const notes = [];
  const evidence = {
    models: {}, redaction: null, classification: null, grounding: null,
    translation: null, duplicates: null, notes,
  };
  const call = async (name, fn) => {
    try { return await fn(); }
    catch (error) {
      // Provider error messages can echo patient text, model completions or
      // private request details. Persist only a bounded machine-readable code.
      const code = typeof error?.code === "string" &&
        /^[A-Z][A-Z0-9_]{0,63}$/.test(error.code) ? error.code : "FAILED";
      notes.push(name + ": " + code);
      return null;
    }
  };
  const source = String(text || "").slice(0, 30000);
  const localScreen=scanPII(source);
  evidence.privacy_screen={performed_locally:true,detected:localScreen.detected,
    span_count:localScreen.span_count,categories:localScreen.categories,
    downstream_copy_redacted:true,source_document_unchanged:true,
    limitations:localScreen.warning};

  const redaction = await call("redaction", async () => {
    const chunks = chunkText(source);
    const entities = [], usages = [];
    let model = null;
    for (const chunk of chunks) {
      const result = await adapters.redactChunk(chunk.text);
      model = result?.model || model;
      usages.push(result?.usage || null);
      for (const entity of Array.isArray(result?.entities) ? result.entities : [])
        entities.push({ ...entity, start: entity.start + chunk.offset,
          end: entity.end + chunk.offset });
    }
    return { entities, model, usage: { chunks: usages.length, results: usages } };
  });
  if (redaction) {
    evidence.redaction = { ...redactText(source, redaction.entities),
      model: redaction.model, usage: redaction.usage || null };
    evidence.models.redaction = redaction.model;
  }

  // Secondary AI models see a redacted working copy, not raw OCR text.
  // The first PII detection model itself still receives consented document text.
  const downstream=scanPII(evidence.redaction?.text||localScreen.text).text;
  const classification = await call("classification",
    () => adapters.classify(downstream, DOCUMENT_LABELS));
  if (classification) {
    evidence.classification = { ...classifyDocument({ classifications: classification.classifications,
      declared: declaredKind }), model: classification.model,
      usage: classification.usage || null };
    evidence.models.classification = classification.model;
  }

  if (image && image.bytes && typeof adapters.ground === "function") {
    const grounding = await call("grounding",
      () => adapters.ground(image.bytes, FIELD_PROMPTS, image.format));
    if (grounding) {
      evidence.grounding = { ...groundFields({ objects: grounding.objects,
        width: image.width, height: image.height }), model: grounding.model,
        usage: grounding.usage || null, prompts: [...FIELD_PROMPTS] };
      evidence.models.grounding = grounding.model;
    }
  }

  const plan = translationPlan({ lines: downstream.split(/\r?\n/) });
  const translationEnabled = typeof adapters.translateBatch === "function";
  if (plan.required && translationEnabled) {
    // Hosted translation adapters return promises. Resolve the request before
    // validating line alignment; passing a Promise into applyTranslation()
    // previously marked every valid async response unusable.
    let translated;
    try {
      const batch = await adapters.translateBatch(plan.selected.map(line => line.text).join("\n"));
      translated = applyTranslation({ plan, translateBatch: () => batch });
    } catch (cause) {
      const errorCode = typeof cause?.code === "string" &&
        /^SIE_[A-Z0-9_]{1,60}$/.test(cause.code) ? cause.code : "TRANSLATION_FAILED";
      translated = applyTranslation({ plan, translateBatch: () => {
        throw Object.assign(new Error(errorCode), { code: errorCode });
      } });
    }
    evidence.translation = { ...translated, model: adapters.translationModel || null,
      requested_line_count: plan.line_count, skipped_line_count: plan.skipped };
    evidence.models.translation = adapters.translationModel || null;
  } else if (plan.required && !translationEnabled) {
    evidence.translation = { ...applyTranslation({ plan: { selected: [] } }),
      required: true, pending_line_count: plan.line_count,
      status: "NOT_REQUESTED",
      note: "Non-Latin text was found. Translation is opt-in because a hosted cold start can take about 100 seconds." };
  } else if (!plan.required) {
    evidence.translation = { required: false, lines: [], translated_count: 0,
      failed_count: 0, original_preserved: true,
      note: "Every line is already Latin script; no translation was requested." };
  }

  const rows = Array.isArray(document?.bill_review?.items) ? document.bill_review.items : [];
  if (rows.length > 1 && adapters.embed) {
    const descriptions = rows.map((row) => scanPII(String(row?.extracted?.description || "").slice(0, 300)).text);
    if (descriptions.every((value) => value.trim())) {
      const embedded = await call("duplicates", () => adapters.embed(descriptions));
      if (embedded) {
        evidence.duplicates = { ...duplicateChargeCandidates({
          rows: rows.map((row) => ({ id: row.id,
            reported_total_paise: row?.extracted?.reported_total_paise ?? null })),
          vectors: embedded.vectors }), model: embedded.model, usage: embedded.usage || null };
        evidence.models.duplicates = embedded.model;
      }
    }
  }

  return {
    generated_at: new Date().toISOString(),
    document_id: document?.id ?? null,
    source_sha256: document?.sha256 ?? null,
    evidence,
    human_review_required: true,
    resolves_automatically: false,
    note: "SIE enrichment is evidence for a human. No amount, kind or duplicate decision is adopted automatically.",
  };
}

module.exports = { PII_LABELS, DOCUMENT_LABELS, FIELD_PROMPTS, NON_LATIN,
  chunkText, mergeSpans, redactText, classifyDocument, groundFields, needsTranslation,
  translationPlan, applyTranslation, duplicateChargeCandidates, cosine,
  runEnrichment };
