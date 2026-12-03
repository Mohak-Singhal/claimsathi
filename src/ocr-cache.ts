"use strict";
const crypto = require("node:crypto");
const { VERSION } = require("./ocr-pipeline");

type CacheDocument = {
  sha256?: string;
  mime_type?: string;
  kind?: string;
  extraction?: {
    ocr_config_sha256?: string;
    text?: string;
    ocr_json?: { schema_version?: string };
  };
};
type CacheProvider = {
  endpointOrigin?: string;
  models?: { extraction?: string; transcription?: string };
} | null;

function ocrCacheKey(document: CacheDocument, provider: CacheProvider, env: typeof process.env = process.env): string {
  if (!/^[a-f0-9]{64}$/.test(document?.sha256 || "") ||
      typeof document.mime_type !== "string") throw Error("CACHE_SOURCE_IDENTITY_INVALID");
  const config = {
    version: VERSION,
    source_sha256: document.sha256,
    mime_type: document.mime_type, kind: document.kind,
    endpoint: provider?.endpointOrigin || null,
    extraction_model: provider?.models?.extraction || null,
    transcription_model: provider?.models?.transcription || null,
    ocr_pdf_model: env.SIE_OCR_PDF_MODEL || "provider-default",
    ocr_pdf_profile: env.SIE_OCR_PDF_PROFILE || "provider-default",
    ocr_image_model: env.SIE_OCR_IMAGE_MODEL || "provider-default",
    native_pdf_text: env.CLAIMSATHI_NATIVE_PDF_TEXT !== "0",
    pdf_raster_review: env.SIE_PDF_RASTER_REVIEW === "1",
    pdf_page_image_model: env.SIE_OCR_PDF_PAGE_IMAGE_MODEL || null,
    itemized: env.SIE_ITEMIZED_EXTRACTION === "1",
    itemized_model: env.SIE_BILL_STRUCTURED_MODEL || null,
    itemized_credit_cap: env.SIE_ITEMIZED_MAX_ESTIMATED_CREDITS || null
  };
  return crypto.createHash("sha256").update(JSON.stringify(config)).digest("hex");
}
function reusableOcr(document: CacheDocument, provider: CacheProvider, env: typeof process.env | undefined, sourceIntact: boolean): boolean {
  if (sourceIntact !== true || !document?.extraction || !document.extraction.ocr_config_sha256)
    return false;
  return document.extraction.ocr_config_sha256 === ocrCacheKey(document, provider, env) &&
    typeof document.extraction.text === "string" &&
    document.extraction.ocr_json?.schema_version === "2.0" &&
    document.kind === "hospital_bill";
}
module.exports = { ocrCacheKey, reusableOcr };