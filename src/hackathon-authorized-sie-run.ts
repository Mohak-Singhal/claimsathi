// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * Optional one-chargeable-call hosted OCR integration.
 * This has intentionally NOT been executed by the assistant.
 * Existing SIE provider checks getModel()+estimate() before extract().
 *
 * A single explicit approval permits only one synthetic image OCR request;
 * newly drafted messages remain held (no unquoted Guard call, no filing).
 */
const crypto=require("node:crypto");
const {buildFromSIEOutput,loadRecorded}=require("./hackathon-sie-policy-bridge");
const fs=require("node:fs");
const path=require("node:path");
const capRe=/^(?:[0-9]{1,3})(?:\.[0-9]{1,6})?$/;
function micro(s){
 if(!capRe.test(String(s)))throw Error("HACKATHON_SPEND_CAP_INVALID");
 const [a,b=""]=String(s).split(".");
 return BigInt(a)*1000000n+BigInt(b.padEnd(6,"0"));
}
async function runOnce({
 provider,approval,capCredits,locale="en",onOcrResult=null,
 // This is deliberately the same hash-verified fictional bill previously
 // processed by hosted SIE; no user file paths or real-patient files.
}){
 if(approval!=="I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL")
  throw Error("HACKATHON_PAID_DISPATCH_NOT_APPROVED");
 const cap=micro(capCredits);
 if(cap<1n||cap>250000000n)
  throw Error("HACKATHON_SPEND_CAP_INVALID");
 // The actual SIE provider checks its configured image cap *before* dispatch,
 // based on the official getModel+estimate response. Do not rely on a check
 // performed after inference; that would be too late to limit spending.
 const providerCap=process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
 if(!providerCap||micro(providerCap)>cap)
  throw Error("HACKATHON_PROVIDER_PREFLIGHT_CAP_NOT_ENFORCED");
 if(!provider?.configured||typeof provider.ocrImage!=="function")
  throw Error("HACKATHON_PROVIDER_NOT_CONFIGURED");
 const status=await provider.status();
 if(status?.ready!==true||status.mode!=="hosted-sie")
  throw Error("HACKATHON_HOSTED_PROVIDER_NOT_READY");
 const {record,sourceBytes}=loadRecorded();
 const result=await provider.ocrImage(sourceBytes,"png");
 const billedFailure=(code)=>{
  const error=Error(code);
  error.hackathon_hosted_ocr_dispatched=true;
  error.hackathon_hosted_request_id=result?.usage?.request_id||null;
  return error;
 };
 // Do not discard a chargeable OCR receipt just because the downstream
 // fictional-policy parser cannot accept the current provider's OCR format.
 // The caller writes source-hash-bound evidence to ignored, private work/
 // BEFORE evaluation. Never publish raw hosted OCR by default.
 if(onOcrResult!==null){
  if(typeof onOcrResult!=="function")throw billedFailure("HACKATHON_OCR_EVIDENCE_WRITER_INVALID");
  try{
   await onOcrResult({
    schema:"claimsathi-live-synthetic-ocr-observation-v1",synthetic_only:true,
    source_sha256:record.source_sha256,
    text:String(result?.text||""),
    text_sha256:crypto.createHash("sha256").update(String(result?.text||"")).digest("hex"),
    model:result?.model||null,quote:result?.quote||null,
    usage:result?.usage||null,quality_hold:result?.quality_hold||null,
    observed_at:new Date().toISOString()
   });
  }catch{
   throw billedFailure("HACKATHON_OCR_EVIDENCE_PERSISTENCE_FAILED");
  }
 }
 if(!result?.quote?.estimated_credits||!result.model||
   !result.usage?.request_id||!String(result.text||"").trim())
  throw billedFailure("HACKATHON_LIVE_SIE_RECEIPT_MISSING_NO_FALSE_SUCCESS");
 if(micro(result.quote.estimated_credits)>cap)
  throw billedFailure("HACKATHON_QUOTE_OVER_OPERATOR_CAP");
 const policyBytes=fs.readFileSync(path.join(PROJECT_ROOT,
  "data/hackathon-fictional/sie-case2-policy.json"));
 const policy=JSON.parse(policyBytes);
 const text=String(result.text);
 let output;
 try{
  output=buildFromSIEOutput({
  ocrText:text,sourceBytes,sourceReference:"bill-photo.png",
  policy,policyBytes,
  receipt:{
   mode:"AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT",
   source_sha256:record.source_sha256,
   ocr_sha256:crypto.createHash("sha256").update(text).digest("hex"),
   models:[result.model],request_ids:[result.usage.request_id]
  },
  locale
  });
 }catch(error){
  // A valid provider receipt means the single OCR request MAY HAVE BILLED;
  // downstream parsing failure must never be reported as a free dry run.
  error.hackathon_hosted_ocr_dispatched=true;
  error.hackathon_hosted_request_id=result.usage.request_id;
  throw error;
 }
 return {
  ...output,
  operator_approved_single_synthetic_ocr_call:true,
  sie_quote:result.quote,
  sie_usage:result.usage,
  new_hosted_sie_guard_completed:false,
  messages:{...output.messages,
   outgoing_claimant:null,outgoing_insurer:null}
 };
}
module.exports={runOnce,micro};
