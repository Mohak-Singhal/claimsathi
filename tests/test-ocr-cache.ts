"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { ocrCacheKey, reusableOcr } = require("../src/ocr-cache");
const doc = { sha256: "b".repeat(64), kind: "hospital_bill",
  mime_type: "application/pdf" };
const provider = { endpointOrigin: "https://api.superlinked.com",
  models: { extraction: "fastino/gliner2-base-v1", transcription: "openai/whisper-large-v3-turbo" } };
const env = { SIE_OCR_PDF_MODEL: "docling:ocr", SIE_ITEMIZED_EXTRACTION: "0" };
test("cache is source, provider, model, pipeline and option bound", () => {
  const key = ocrCacheKey(doc, provider, env);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.notEqual(key, ocrCacheKey({ ...doc, sha256: "c".repeat(64) }, provider, env));
  assert.notEqual(key, ocrCacheKey(doc, provider,
    { ...env, SIE_OCR_PDF_MODEL: "zai-org/GLM-OCR" }));
  assert.notEqual(key, ocrCacheKey(doc, provider,
    { ...env, SIE_ITEMIZED_EXTRACTION: "1" }));
  assert.notEqual(key, ocrCacheKey(doc, {
    ...provider, endpointOrigin: "http://127.0.0.1:8080" }, env));
  assert.throws(() => ocrCacheKey({ ...doc, sha256: "invalid" }, provider, env),
    /CACHE_SOURCE_IDENTITY_INVALID/);
});
test("cached OCR is reused only with encrypted-case record and intact source", () => {
  const key = ocrCacheKey(doc, provider, env);
  const recorded = { ...doc, extraction: { ocr_config_sha256: key, text: "synthetic",
    ocr_json: { schema_version: "2.0" } } };
  assert.equal(reusableOcr(recorded, provider, env, true), true);
  assert.equal(reusableOcr(recorded, provider, env, false), false);
  assert.equal(reusableOcr({ ...recorded, extraction: {
    ...recorded.extraction, ocr_json: null } }, provider, env, true), false);
  assert.equal(reusableOcr({ ...recorded, sha256: "c".repeat(64) }, provider, env, true), false);
});