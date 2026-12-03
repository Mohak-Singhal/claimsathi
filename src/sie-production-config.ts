// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/**
 * Offline, non-authorizing production SIE configuration review.
 * No provider network access and no raw secrets or patient data in outputs.
 * A green configuration never substitutes for consent or provider billing proof.
 */
const { parseCredits }=require("./sie-budget-controller");
const { sieCredentialReady }=require("./sie-credential");
const { DEFAULTS }=require("./sie-provider");

const MODEL_CONFIG=Object.freeze({
  SIE_OCR_IMAGE_MODEL:"docling:ocr",
  SIE_OCR_PDF_MODEL:"docling:ocr",
  SIE_EXTRACTION_MODEL:DEFAULTS.extractionModel,
  SIE_EMBEDDING_MODEL:DEFAULTS.embeddingModel,
  SIE_RERANKER_MODEL:DEFAULTS.rerankerModel,
  SIE_TRANSCRIPTION_MODEL:DEFAULTS.transcriptionModel,
  SIE_GUARD_MODEL:DEFAULTS.guardModel
});
const CAP_KEYS=Object.freeze([
  "CLAIMSATHI_SIE_CALL_MAX_CREDITS",
  "CLAIMSATHI_SIE_USER_MAX_CREDITS",
  "CLAIMSATHI_SIE_TENANT_MAX_CREDITS",
  "CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS"
]);
const OPTIONAL_MODEL_KEYS=Object.freeze([
  "SIE_OCR_RETRY_MODEL",
  "SIE_IMAGE_QA_MODEL",
  "SIE_EXPENSE_CLASSIFY_MODEL",
  "SIE_READINESS_DECIDE_MODEL",
  "SIE_READINESS_TRANSLATION_MODEL"
]);
function creditCap(value) {
  const n=parseCredits(value);
  if(n<=0n)throw Error("SIE_PRODUCTION_CREDIT_CAP_MUST_BE_POSITIVE");
  return n;
}
function reviewSIEProductionEnv(env={}, {checkCredential=sieCredentialReady}={}) {
  // Never retain or return input environment/secret values.
  const checks={
    production_mode:env.NODE_ENV==="production",
    authenticated_oidc:env.AUTH_MODE==="oidc",
    exact_official_sie_endpoint:env.SIE_BASE_URL==="https://api.superlinked.com",
    no_inline_sie_key:!env.SIE_API_KEY,
    protected_sie_key_file:checkCredential(env)===true,
    forbid_relay_explicit:env.SIE_OCR_RETRY_RELAY_ALLOWED==="0",
    no_unpriced_pdf_raster:env.SIE_PDF_RASTER_REVIEW==="0",
    operator_live_dispatch_enabled:env.CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED==="true",
    optional_paid_features_disabled:OPTIONAL_MODEL_KEYS.every(k=>!env[k]),
    app_serving_models_explicitly_pinned:Object.entries(MODEL_CONFIG)
      .every(([k,v])=>env[k]===v)
  };
  let caps=[];
  try{caps=CAP_KEYS.map(k=>creditCap(env[k]));}catch{ /* blocked, no values reported */ }
  checks.cumulative_credit_caps_supplied=caps.length===4;
  checks.credit_caps_ordered=checks.cumulative_credit_caps_supplied &&
    caps.every((n,i)=>i===0 || caps[i-1]<=n);
  let ocrImage,ocrPdf;
  try{
    ocrImage=creditCap(env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS);
    ocrPdf=creditCap(env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS);
  }catch{ /* blocked */ }
  checks.ocr_image_and_pdf_caps_fit_dispatch=
    Boolean(caps.length===4&&ocrImage&&ocrPdf&&ocrImage<=caps[0]&&ocrPdf<=caps[0]);
  checks.no_historical_pilot_budget_reuse_claim=env.CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE?
    /^[A-Za-z0-9][A-Za-z0-9._/-]{7,160}$/.test(
      env.CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE) &&
    !/pilot|two.crop|1000.credit/i.test(env.CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE):
    false;
  return {
    kind:"CLAIMSATHI_PRODUCTION_SIE_ENV_CHECK_V1",
    status:Object.values(checks).every(Boolean)?"CONFIG_PRECHECK_PASS_NOT_RELEASE_APPROVAL":
      "PRODUCTION_SIE_CONFIGURATION_BLOCKED",
    checks,
    blocked_checks:Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>key),
    has_budget_approval_reference:checks.no_historical_pilot_budget_reuse_claim,
    patient_data_sent:false,
    paid_sie_calls:0,
    deployment_performed:false,
    production_release_approved:false
  };
}
module.exports={MODEL_CONFIG,CAP_KEYS,OPTIONAL_MODEL_KEYS,reviewSIEProductionEnv};
