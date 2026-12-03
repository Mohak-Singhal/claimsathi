// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// ClaimSathi single fail-closed boundary for personalized or generated messages.
// Source evidence and fixed UI labels are deliberately not passed through here.
const crypto = require("node:crypto");
const FALLBACKS = Object.freeze({
  en: "This response needs review before it can be displayed.",
  hi: "यह उत्तर दिखाने से पहले समीक्षा आवश्यक है।",
  hinglish: "Is response ko dikhane se pehle review zaroori hai.",
});
const TARGET_FIELDS = new Set([
  "outgoing_message", "query_draft", "suggested_query", "question",
  "summary", "explanation", "conclusion", "next_action", "response", "reason", "message",
  // Model-generated image QA and optional readiness translations are messages,
  // not trusted evidence. Never emit them through a raw JSON route.
  "answer", "translated", "notes",
]);
const SOURCE_KEYS = new Set([
  "documents", "facts", "audit", "inference_runs", "confirmed", "extraction",
  "extraction_history", "privacy", "source_evidence", "evidence",
  "uploaded_source", "tool_events", "guard",
  "message_guard_records",
]);
function localeOf(locale) {
  return ["en", "hi", "hinglish"].includes(locale) ? locale : "en";
}
function fixedFallback(locale) { return FALLBACKS[localeOf(locale)]; }
// Model metadata can be untrusted too. Never echo provider-supplied free-text
// reasoning or arbitrary model identifiers into a claimant response or audit.
function safeGuardModel(model) {
  return typeof model === "string" && /^[A-Za-z0-9][A-Za-z0-9/_:.-]{0,159}$/.test(model)
    ? model : null;
}
function verdictRecord({ messageId, locale, recipient, model, verdict, reason, at }) {
  return {
    message_id: messageId, locale: localeOf(locale), intended_recipient: recipient,
    guard: { model: safeGuardModel(model), verdict, allowed: verdict === "safe", checked_at: at, reason: reason || null },
    delivery: { status: verdict === "safe" ? "approved_for_display" : "held",
      human_review_required: verdict !== "safe" },
  };
}
async function guardMessage({
  text, locale = "en", recipient = "claimant", consent = false,
  provider, timeoutMs = 15000, now = () => new Date().toISOString(),
} = {}) {
  const messageId = crypto.randomUUID();
  const at = now();
  const source = String(text ?? "");
  const hash = crypto.createHash("sha256").update(source).digest("hex");
  const finish = (verdict, reason, model) => ({
    ...verdictRecord({ messageId, locale, recipient, verdict, reason, model, at }),
    message: verdict === "safe" ? source : fixedFallback(locale),
    source_sha256: hash,
  });
  if (!consent) return finish("unavailable", "processing_consent_missing_or_expired", provider?.models?.guard);
  if (!source.trim() || source.length > 6000)
    return finish("unavailable", "empty_or_oversized_draft", provider?.models?.guard);
  if (!provider || typeof provider.guard !== "function")
    return finish("unavailable", "guard_not_configured", null);
  try {
    let timeout;
    const result = await Promise.race([
      Promise.resolve().then(() => provider.guard(source, locale)),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(Error("guard_timeout")), timeoutMs); }),
    ]).finally(() => clearTimeout(timeout));
    if (result?.allowed !== true || result?.verdict !== "safe" ||
        !safeGuardModel(result?.model)) {
      // A guard model may echo patient text in its human-readable "reason".
      // Use fixed codes only: guard results are stored and sent to the browser.
      const unsafe = result?.verdict === "unsafe";
      return finish(unsafe ? "unsafe" : "unavailable",
        unsafe ? "unsafe" : "invalid_guard_verdict", result?.model);
    }
    const pinned = provider.models?.guard;
    if (typeof pinned === "string" &&
        (!safeGuardModel(pinned) || pinned !== result.model))
      return finish("unavailable", "guard_model_mismatch", pinned);
    return finish("safe", null, result.model);
  } catch (error) {
    return finish("unavailable", error?.message === "guard_timeout" ? "guard_timeout" : "guard_error", provider?.models?.guard);
  }
}

// Protect recognized generated explanation fields, without modifying source
// documents, model extraction outputs, evidence excerpts, or submitted facts.
// Objects are copied; no unguarded draft is returned by this function.
async function guardGeneratedPayload(value, options = {}) {
  // First replace every generated field with a fixed safe hold placeholder.
  // No generated draft can escape while model calls are pending.
  const tasks = [], records = [], translations = [];
  // The enrichment API stores optional model-authored English translations
  // next to original OCR evidence. Originals are trusted source data, but the
  // translated working copy is an outgoing AI message and must be guarded.
  const visitEnrichment = (entry) => {
    const translation = entry?.evidence?.translation;
    if (!Array.isArray(translation?.lines)) return entry;
    const lines = translation.lines.map((line) => {
      if (!line || typeof line !== "object") return line;
      // Never re-send an already held placeholder to a paid model, and never
      // trust its stored English text even if an older file was corrupted.
      if (line.status === "TRANSLATION_GUARD_HELD")
        return { ...line, english: fixedFallback(options.locale) };
      if (typeof line.english !== "string" || !line.english.trim()) return line;
      const safeLine = { ...line, english: fixedFallback(options.locale) };
      tasks.push({ target: safeLine, key: "english", draft: line.english,
        recipient: "claimant",
        onHeld: () => { safeLine.status = "TRANSLATION_GUARD_HELD"; } });
      return safeLine;
    });
    const safeTranslation = { ...translation, lines };
    translations.push(safeTranslation);
    return { ...entry, evidence: { ...entry.evidence, translation: safeTranslation } };
  };
  const visit = (node, parentKey = "", depth = 0) => {
    // Never return the raw subtree if callers submit an unusually nested
    // generated response; otherwise depth can bypass message guarding.
    if (depth > 20) return { guard_hold: "payload_depth_exceeded" };
    if (node == null || typeof node !== "object") return node;
    if (Array.isArray(node)) {
      const list = [];
      node.forEach((part, key) => {
        if (typeof part === "string" && ["questions", "next_actions"].includes(parentKey)) {
          list[key] = fixedFallback(options.locale);
          tasks.push({ target: list, key, draft: part });
        } else list[key] = visit(part, parentKey, depth + 1);
      });
      return list;
    }
    const result = {};
    for (const [key, part] of Object.entries(node)) {
      if (key === "documents" && Array.isArray(part)) {
        // Preserve claimant originals and extraction, while guarding the
        // generated visual notes and optional enrichment translations.
        result[key] = part.map((doc) => doc && typeof doc === "object" &&
          (doc.visual_verification || doc.sie_evidence) ? {
            ...doc,
            ...(doc.visual_verification ? { visual_verification:
              visit(doc.visual_verification, "visual_verification", depth + 2) } : {}),
            ...(doc.sie_evidence ? { sie_evidence: visitEnrichment(doc.sie_evidence) } : {}),
          } : doc);
        continue;
      }
      if (key === "sie_evidence") { result[key] = visitEnrichment(part); continue; }
      if (SOURCE_KEYS.has(key)) { result[key] = part; continue; }
      if (TARGET_FIELDS.has(key) && typeof part === "string" && part.trim()) {
        result[key] = fixedFallback(options.locale);
        tasks.push({ target: result, key, draft: part,
          recipient: ["query_draft", "suggested_query"].includes(key) ? "insurer" :
            (options.recipient || "claimant") });
      } else result[key] = visit(part, key, depth + 1);
    }
    return result;
  };
  const payload = visit(value);
  let next = 0;
  // Bound concurrency: dozens of expense explanations would otherwise take
  // minutes sequentially, but unbounded parallel SIE requests risk saturation.
  async function worker() {
    while (next < tasks.length) {
      const task = tasks[next++];
      const checked = await guardMessage({ ...options, recipient: task.recipient || options.recipient,
        text: task.draft });
      task.target[task.key] = checked.message;
      if (!checked.guard.allowed) task.onHeld?.();
      records.push({ ...checked, message: undefined });
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, tasks.length) }, () => worker()));
  for (const translation of translations) {
    translation.translated_count = translation.lines.filter((line) => line?.status === "TRANSLATED").length;
    translation.failed_count = translation.lines.filter((line) => line?.status !== "TRANSLATED").length;
    if (translation.failed_count && translation.status === "TRANSLATED") translation.status = "PARTIAL";
  }
  return { payload, records };
}
module.exports = { guardMessage, guardGeneratedPayload, fixedFallback, TARGET_FIELDS };
