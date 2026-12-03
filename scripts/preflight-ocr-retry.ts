"use strict";
// Nonbillable, offline operator preflight for the existing selective OCR retry
// flow. It deliberately never contacts a model, reads a patient file or emits
// API keys. A green result is only configuration readiness, NOT live capacity.
function inspect(env = process.env) {
  const issues = [], cautions = [];
  const base = String(env.SIE_BASE_URL || (env.SIE_API_KEY ? "https://api.superlinked.com" : "")).trim();
  let hosted = false;
  if (!base) issues.push("SIE_ENDPOINT_NOT_CONFIGURED");
  else {
    try {
      const url = new URL(base);
      hosted = url.hostname === "api.superlinked.com";
      const loopback = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname);
      if (!(["https:", "http:"].includes(url.protocol)) ||
          (url.protocol !== "https:" && !loopback)) issues.push("SIE_ENDPOINT_TRANSPORT_UNTRUSTED");
      if (url.username || url.password) issues.push("SIE_ENDPOINT_URL_CONTAINS_CREDENTIALS");
      if (hosted && !env.SIE_API_KEY) issues.push("SIE_HOSTED_API_KEY_MISSING");
    } catch { issues.push("SIE_ENDPOINT_INVALID"); }
  }
  const model = String(env.SIE_OCR_RETRY_MODEL || "").trim();
  if (!model) issues.push("SIE_OCR_RETRY_MODEL_NOT_PINNED");
  if (model && [env.SIE_OCR_IMAGE_MODEL || "docling:ocr",
    env.SIE_OCR_PDF_MODEL || "docling:ocr"].includes(model))
    issues.push("SIE_OCR_RETRY_MODEL_NOT_DISTINCT_FROM_PRIMARY");
  const cap = String(env.SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS || "").trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(cap) || Number(cap) <= 0 || Number(cap) > 250)
    issues.push("SIE_OCR_RETRY_CREDIT_CAP_MISSING_OR_INVALID");
  const timeout = Number(env.CLAIMSATHI_OCR_RETRY_MODEL_TIMEOUT_MS || 25000);
  if (!Number.isSafeInteger(timeout) || timeout < 1000 || timeout > 120000)
    issues.push("SIE_OCR_RETRY_TIMEOUT_INVALID");
  if (env.SIE_OCR_RETRY_RELAY_ALLOWED === "1")
    cautions.push("RELAY_APPROVED_BY_CONFIG_ONLY_VERIFY_PRIVACY_AGREEMENT_AND_DATA_RESIDENCY");
  if (env.AUTH_MODE !== "oidc")
    cautions.push("AUTHENTICATED_PRODUCTION_MODE_NOT_CONFIGURED_USE_SYNTHETIC_DATA_ONLY");
  cautions.push("HOSTED_MODEL_CAPABILITY_AND_CREDITS_NOT_CHECKED_NO_NETWORK_CALLS");
  cautions.push("PATIENT_PROCESSING_RIGHTS_AND_INDEPENDENT_GOLD_LABELS_NOT_VERIFIED");
  return {
    status: issues.length ? "NOT_READY" : "CONFIGURATION_ONLY_READY_NOT_HOSTED_VALIDATED",
    hosted_endpoint: hosted,
    configured_model: Boolean(model),
    quoted_credit_cap_configured: Boolean(cap),
    errors: issues,
    cautions,
    network_requests: 0,
    credits_spent: "0",
  };
}
if (require.main === module) {
  const result = inspect();
  process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  if (result.errors.length) process.exitCode = 2;
}
module.exports = { inspect };
