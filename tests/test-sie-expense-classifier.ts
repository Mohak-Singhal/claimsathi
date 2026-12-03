// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {LABELS,taxonomyHash,cleanRowDescription,parsedCandidate,buildExpenseClassification,
 currentExpenseClassification,classifyExpenseRow}=require("../src/sie-expense-classifier");
const env={SIE_EXPENSE_CLASSIFY_MODEL:"mock/gliclass-instruct",SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS:"25"};
const hash="a".repeat(64),text="Room rent";
const doc={id:"document",sha256:hash,extraction:{text:"room rent 1,200"},
 bill_review:{source_sha256:hash,source_text_sha256:crypto.createHash("sha256").update("room rent 1,200").digest("hex")}};
const row={id:"row-1",source:{document_sha256:hash,page:1,quote:"Room rent"},
 extracted:{description:text,reported_total_paise:"120000"}};
const classifyResult={classifications:[{label:"Room & accommodation",score:0.97},
 {label:"ICU / critical care",score:0.07}]};
function mockClient(patches={}){
 const calls=[];
 return {
  calls,
  getModel:async()=>{calls.push("catalog");return {state:"available",inputs:["text"],outputs:["json"]};},
  estimate:async(_endpoint,body)=>{calls.push("estimate");assert.equal(body.items[0].text,text);return {estimated_credits_decimal:"20.000000"};},
  extract:async(_model,body,opts)=>{calls.push("dispatch");assert.equal(body.text,text);assert.deepEqual(opts.labels,LABELS);return classifyResult;},
  ...patches
 };
}
test("fixed exact 21-category source taxonomy has no insurer-coverage labels",()=>{
 assert.equal(LABELS.length,21);assert.ok(taxonomyHash.length===64);
 assert.ok(LABELS.includes("Room & accommodation"));
 assert.ok(!LABELS.some(x=>/covered|payable|approved|reimburs/i.test(x)));
});
test("PII-like row descriptions are held locally before hosted dispatch",async()=>{
 for(const input of ["","x".repeat(301),"patient name: Test Person",
  "doctor@example.com","9876543210","1234 5678 9012"]){
  assert.throws(()=>cleanRowDescription(input));
  const client=mockClient();
  await assert.rejects(()=>classifyExpenseRow({client,env,description:input}));
  assert.equal(client.calls.length,0);
 }
});
test("model output mapped only to known category IDs, not probabilities",()=>{
 const parsed=parsedCandidate({classifications:[{label:"Fake coverage approved",score:1},
  {label:"Room & accommodation",score:0.9},
  {label:"Room & accommodation",score:0.8},{label:"ICU / critical care",score:0.4}]});
 assert.deepEqual(parsed.candidates.map(x=>x.category_id),["room_accommodation","icu_charges"]);
 assert.equal(parsed.candidates[0].score_kind,"raw_model_score_not_calibrated_probability");
 assert.equal(parsedCandidate({classifications:[{label:"UNSUPPORTED",score:1}]}).candidates.length,0);
 assert.equal(parsedCandidate({unexpected:true}).reason,"MALFORMED_MODEL_OUTPUT");
});
test("source-bound alias agreement remains an unverified human suggestion",()=>{
 const record=buildExpenseClassification({document:doc,item:row,modelResponse:classifyResult,
 model:env.SIE_EXPENSE_CLASSIFY_MODEL,estimatedCredits:"20.000000"});
 assert.equal(record.baseline.category_id,"room_accommodation");
 assert.equal(record.model_candidate_category_id,"room_accommodation");
 assert.equal(record.status,"AGREEMENT_REQUIRES_HUMAN_CONFIRMATION");
 assert.equal(record.insurance_coverage_decision,null);
 assert.equal(record.estimated_payable_paise,null);
 assert.equal(row.extracted.reported_total_paise,"120000");
 assert.deepEqual(currentExpenseClassification({...doc,expense_classifications:{"row-1":record}},row,record.model),record);
});
test("classifier disagreement, tied rank and unrecognized output abstain safely",()=>{
 const different=buildExpenseClassification({document:doc,item:row,
 modelResponse:{classifications:[{label:"ICU / critical care",score:0.8}]},model:"mock"});
 assert.equal(different.status,"MODEL_BASELINE_DISAGREEMENT");
 assert.equal(different.model_candidate_category_id,"icu_charges");
 const tie=buildExpenseClassification({document:doc,item:row,modelResponse:{
  classifications:[{label:"Room & accommodation",score:0.7},{label:"ICU / critical care",score:0.7}]
 },model:"mock"});
 assert.equal(tie.model_candidate_category_id,null);
 assert.equal(tie.status,"ABSTAIN_REQUIRES_HUMAN_REVIEW");
 const invalid=buildExpenseClassification({document:doc,item:row,
  modelResponse:{classifications:[{label:"Claim approved",score:2}]},model:"mock"});
 assert.equal(invalid.model_candidate_category_id,null);
});
test("source, OCR revision, and edited extracted row invalidate cached suggestion",()=>{
 const record=buildExpenseClassification({document:doc,item:row,modelResponse:classifyResult,model:"mock"});
 const withRecord={...doc,expense_classifications:{"row-1":record}};
 assert.equal(currentExpenseClassification({...withRecord,sha256:"b".repeat(64)},row),null);
 assert.equal(currentExpenseClassification({...withRecord,bill_review:{...doc.bill_review,source_text_sha256:"b".repeat(64)}},row),null);
 assert.equal(currentExpenseClassification(withRecord,{...row,extracted:{description:"Changed"}}),null);
 assert.equal(currentExpenseClassification(withRecord,row,"another/model"),null);
 assert.throws(()=>buildExpenseClassification({document:{...doc,sha256:"b".repeat(64)},item:row,modelResponse:classifyResult,model:"mock"}),/SOURCE_MISMATCH/);
});
test("model and quote must pass before the one mock chargeable dispatch",async()=>{
 for(const patches of [
   {getModel:async()=>({state:"unavailable",inputs:["text"],outputs:["json"]})},
   {getModel:async()=>({state:"available",inputs:["text"],outputs:["tokens"]})},
   {estimate:async()=>({estimated_credits_decimal:"26"})},
   {estimate:async()=>({})}
 ]){
  const client=mockClient(patches);
  await assert.rejects(()=>classifyExpenseRow({client,env,description:text}));
  assert.equal(client.calls.includes("dispatch"),false);
 }
 const unset=mockClient();
 await assert.rejects(()=>classifyExpenseRow({client:unset,env:{...env,SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS:""},description:text}));
 assert.equal(unset.calls.includes("dispatch"),false);
});
test("one approved mock quote dispatches once with pinned taxonomy",async()=>{
 const client=mockClient();
 const value=await classifyExpenseRow({client,env,description:text});
 assert.deepEqual(client.calls,["catalog","estimate","dispatch"]);
 assert.equal(value.estimated_credits,"20.000000");
 assert.equal(value.result.classifications[0].label,"Room & accommodation");
});
test("route, case-bound source validation and UI are wired together",()=>{
 const server=fs.readFileSync(path.join(PROJECT_ROOT,"server.ts"),"utf8")+
  // Claim action handlers live in claim-routes.js since the router split.
  fs.readFileSync(path.join(PROJECT_ROOT,"src/claim-routes.ts"),"utf8");
 const app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8");
 assert.match(server,/"POST sie-expense-classify": handleSieExpenseClassify,/);
 assert.match(server,/withCaseMutationLock\(id,\(\)=>/);
 assert.match(server,/uploadedSourceBytesIntact\(c,doc.id\)/);
 assert.match(server,/classifyExpenseRow\(snapshot.item_description\)/);
 assert.match(app,/renderExpenseClassificationCheck/);
 assert.match(app,/data-sie-expense-classify/);
 assert.match(app,/model_candidate_category_id/);
});
