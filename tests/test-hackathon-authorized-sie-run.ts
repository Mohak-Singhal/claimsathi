// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {runOnce,micro}=require("../src/hackathon-authorized-sie-run");
const {loadRecorded}=require("../src/hackathon-sie-policy-bridge");
const record=loadRecorded().record;
function mockProvider(text=record.ocr_text){
 const seen={ocr:0,guard:0};
 const provider={
  configured:true,
  status:async()=>({mode:"hosted-sie",ready:true}),
  ocrImage:async(bytes,format)=>{
   seen.ocr++;
   assert.equal(format,"png");
   assert.ok(bytes.length>60000);
   return {
    text,model:"lightonai/LightOnOCR-2-1B",
    quote:{estimated_credits:"0.250000",max_credits:"1.000000"},
    usage:{request_id:"MOCK-NOT-ACTUAL-HOSTED-RECEIPT"}
   };
  },
  guard:async()=>{seen.guard++;throw Error("Must never send a draft");}
 };
 return {provider,seen};
}
test("operator cap uses exact microcredits and rejects unsafe notation",()=>{
 assert.equal(micro("1.012345"),1012345n);
 for(const bad of ["-1",".5","1e6","0.0000001","1.0000000","Infinity","abc"]){
  assert.throws(()=>micro(bad),/HACKATHON_SPEND_CAP_INVALID/,bad);
 }
});
test("missing explicit approval and absent provider preflight cap make zero OCR calls",async()=>{
 const {provider,seen}=mockProvider();
 const old=process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
 try{
  delete process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
  await assert.rejects(runOnce({
   provider,capCredits:"1.000000",approval:"maybe"
  }),/HACKATHON_PAID_DISPATCH_NOT_APPROVED/);
  await assert.rejects(runOnce({
   provider,capCredits:"1.000000",approval:"I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL"
  }),/HACKATHON_PROVIDER_PREFLIGHT_CAP_NOT_ENFORCED/);
  process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS="2.0";
  await assert.rejects(runOnce({
   provider,capCredits:"1.000000",approval:"I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL"
  }),/HACKATHON_PROVIDER_PREFLIGHT_CAP_NOT_ENFORCED/);
  assert.equal(seen.ocr,0);
 }finally{
  if(old===undefined)delete process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
  else process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=old;
 }
});
test("mocked host provider exercises exactly one OCR and no Guard, with explicit provenance",async()=>{
 const old=process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
 const {provider,seen}=mockProvider();
 try{
  process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS="1.000000";
  const r=await runOnce({
   provider,capCredits:"1.000000",locale:"en",
   approval:"I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL"
  });
  assert.equal(seen.ocr,1);
  assert.equal(seen.guard,0);
  assert.equal(r.sie_inference_triggered_by_this_request,true);
  assert.equal(r.processing_mode,"AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT");
  assert.equal(r.sie_quote.estimated_credits,"0.250000");
  assert.equal(r.financial_rule_review.illustrative_after_policy_paise,"1971000");
  assert.equal(r.new_hosted_sie_guard_completed,false);
  assert.equal(r.messages.outgoing_claimant,null);
  assert.equal(r.external_submission_performed,false);
 }finally{
  if(old===undefined)delete process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
  else process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=old;
 }
});
test("a malformed OCR after a hosted call is marked possibly billed, never free",async()=>{
 const old=process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
 const {provider,seen}=mockProvider("SYNTHETIC ERROR invalid OCR");
 const observed=[];
 try{
  process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS="1.000000";
  const error=await runOnce({
   provider,capCredits:"1.000000",
   approval:"I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL",
   onOcrResult:async evidence=>{observed.push(evidence);}
  }).catch(e=>e);
  assert.equal(error.hackathon_hosted_ocr_dispatched,true);
  assert.equal(seen.ocr,1);
  assert.equal(error.hackathon_hosted_request_id,
   "MOCK-NOT-ACTUAL-HOSTED-RECEIPT");
  assert.equal(observed.length,1,"preserve exact billed evidence before parser holds");
  assert.equal(observed[0].synthetic_only,true);
  assert.equal(observed[0].source_sha256,record.source_sha256);
  assert.equal(observed[0].text,"SYNTHETIC ERROR invalid OCR");
  assert.equal(observed[0].usage.request_id,"MOCK-NOT-ACTUAL-HOSTED-RECEIPT");
 }finally{
  if(old===undefined)delete process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS;
  else process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=old;
 }
});
test("CLI defaults to dry-run and never reads a key or calls provider",()=>{
 const env={...process.env};
 for(const k of ["SIE_API_KEY","SIE_API_KEY_FILE",
  "CLAIMSATHI_HACKATHON_SIE_CREDITS_APPROVED"])delete env[k];
 const r=spawnSync(process.execPath,
  ["scripts/run-hackathon-hosted-policy-demo.js"],
  {cwd:PROJECT_ROOT,env,encoding:"utf8",timeout:6000});
 assert.equal(r.status,0,r.stderr);
 const data=JSON.parse(r.stdout.trim());
 assert.equal(data.status,"DRY_RUN_NO_SIE_CALLS");
 assert.equal(data.intended_new_calls,0);
});
test("CLI --execute without operator environment approval has zero calls",()=>{
 const env={...process.env};
 delete env.CLAIMSATHI_HACKATHON_SIE_CREDITS_APPROVED;
 const r=spawnSync(process.execPath,[
  "scripts/run-hackathon-hosted-policy-demo.js","--execute","--max-credits=1"
 ],{cwd:PROJECT_ROOT,env,encoding:"utf8",timeout:6000});
 assert.equal(r.status,2);
 const data=JSON.parse(r.stderr.trim());
 assert.equal(data.status,"HOSTED_SIE_CALL_NOT_CONFIRMED");
 assert.equal(data.error,"HACKATHON_PAID_DISPATCH_NOT_APPROVED");
 assert.equal(data.possible_billable_ocr_call,false);
});
