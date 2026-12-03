// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {prepare}=require("../scripts/p0-prepare-blind-annotation");
const {loadEnvironment,checkResult,probe,checks}=require("../scripts/p0-sie-nonbillable-check");
const manifest=require("../work/prospective-expense/unlabeled.json");
test("all 84 prospective fictional cases appear in both primary and adjudicator blank worksheets",()=>{
 const p=prepare(manifest);
 assert.equal(p.case_count,84);
 assert.equal(p.manifest_sha256,"17e1a23b1cd0607e85ba300ee4d49452aedeffc35d9a9642696d7a3968af81f0");
 for(const role of ["reviewer_a","reviewer_b","independent_adjudicator"]){
  const sheet=p.worksheets[role];
  assert.equal(sheet.case_count,84);
  assert.equal(sheet.model_predictions_visible,false);
  assert.equal(sheet.previous_reviewer_labels_visible,false);
  assert.equal(sheet.verified_reviewer_identity,false);
  assert.equal(sheet.approval,false);
  assert.ok(sheet.cases.every(c=>c.proposed_category_id===null&&c.annotated_at===null&&c.evidence_or_reason===null));
 }
});
test("gold labels or missing/duplicate cases cannot silently enter reviewer packets",()=>{
 const bad=structuredClone(manifest);
 bad.cases[0].expected="room_accommodation";
 assert.throws(()=>prepare(bad));
 const truncated=structuredClone(manifest);
 truncated.cases.pop();
 assert.throws(()=>prepare(truncated),/P0_EXPECTED_84_CASES/);
});
test("SIE checks cannot certify paid testing even with valid available model and quote",()=>{
 const result=checkResult({state:"available",inputs:["text"],outputs:["json"]},
  {estimated_credits_decimal:"20.000000",rate_book_version:"test"},checks[0]);
 assert.equal(result.model_available,true);
 assert.equal(result.nonbillable_quote_valid,true);
 assert.equal(result.ready_for_paid_test,false);
 assert.equal(result.paid_inference_performed,false);
 assert.match(result.blocker,/AUTHORIZATION_REQUIRED/);
});
test("mock SIE probe performs metadata and estimate only, no inference",async()=>{
 const operations=[];
 const client={
  getModel:async model=>{operations.push("catalog");return {state:"available",inputs:["text"],outputs:["json"]};},
  estimate:async()=>{operations.push("estimate");return {estimated_credits_decimal:"15.000000"};},
  extract:()=>{throw Error("UNEXPECTED_INFERENCE");},
  chatCompletions:()=>{throw Error("UNEXPECTED_INFERENCE");}
 };
 const result=await probe(client);
 assert.deepEqual(operations,["catalog","estimate","catalog","estimate"]);
 assert.equal(result.paid_inference_calls,0);
 assert.equal(result.authorization_granted,false);
 assert.ok(result.results.every(x=>x.ready_for_paid_test===false));
});
test("bad catalog, missing quotes and insecure private env files fail closed",async()=>{
 const client={getModel:async()=>({state:"unavailable",inputs:[],outputs:[]}),
   estimate:async()=>{throw Error("NEVER_ESTIMATE_UNAVAILABLE");}};
 const result=await probe(client);
 assert.equal(result.results.every(x=>!x.model_available&&!x.ready_for_paid_test),true);
 assert.equal(checkResult({state:"available",inputs:["text"],outputs:["json"]},{estimated_credits_decimal:"NaN"},checks[0]).nonbillable_quote_valid,false);
 assert.throws(()=>loadEnvironment(path.join(PROJECT_ROOT,"node_modules")),/SIE_CONFIG_FILE_INSECURE_OR_NOT_REGULAR/);
});
test("insurance and privacy reviewer packets still have no verified external signoff",()=>{
 const insurance=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,"work/public-phase2-4/phase2-qualified-review-template-v1.json")));
 const privacy=JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,"work/public-phase2-4/phase3-authenticity-review-template-v1.json")));
 assert.equal(insurance.professional_signoff_verified,false);
 assert.equal(insurance.rules.length,9);
 assert.ok(insurance.rules.every(r=>r.signature_evidence_reference===null&&r.identity_check_reference===null));
 assert.equal(privacy.professional_signoff_verified,false);
 assert.equal(privacy.external_professional_attestation_reference,null);
 assert.equal(privacy.consent_and_processing_authority_reference,null);
 assert.ok(privacy.checks.every(r=>r.verified===false));
});
