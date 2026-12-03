"use strict";
const { test }=require("node:test");
const assert=require("node:assert/strict");
const {inspect}=require("../scripts/preflight-ocr-retry");
test("offline preflight refuses unpinned or unbudgeted SIE retry",()=>{
  const s=inspect({});
  assert.equal(s.status,"NOT_READY");
  assert.ok(s.errors.includes("SIE_ENDPOINT_NOT_CONFIGURED"));
  assert.ok(s.errors.includes("SIE_OCR_RETRY_MODEL_NOT_PINNED"));
  assert.ok(s.errors.includes("SIE_OCR_RETRY_CREDIT_CAP_MISSING_OR_INVALID"));
  assert.equal(s.network_requests,0);
});
test("offline preflight never emits API key or fabricates hosted availability",()=>{
  const s=inspect({SIE_API_KEY:"SYNTHETIC_SECRET_NEVER_PRINT",
    SIE_OCR_RETRY_MODEL:"fictional-independent-model",
    SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS:"0.250000",AUTH_MODE:"oidc"});
  assert.equal(s.status,"CONFIGURATION_ONLY_READY_NOT_HOSTED_VALIDATED");
  assert.equal(s.hosted_endpoint,true);
  assert.equal(s.credits_spent,"0");
  assert.equal(JSON.stringify(s).includes("SYNTHETIC_SECRET_NEVER_PRINT"),false);
});
test("same primary model, unencrypted remote endpoint and excessive cap fail closed",()=>{
  const s=inspect({SIE_BASE_URL:"http://example.net:9999",
    SIE_OCR_RETRY_MODEL:"docling:ocr",SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS:"999"});
  assert.ok(s.errors.includes("SIE_ENDPOINT_TRANSPORT_UNTRUSTED"));
  assert.ok(s.errors.includes("SIE_OCR_RETRY_MODEL_NOT_DISTINCT_FROM_PRIMARY"));
  assert.ok(s.errors.includes("SIE_OCR_RETRY_CREDIT_CAP_MISSING_OR_INVALID"));
});
