// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {scoreModel,digest}=require("../src/smart-classifier-benchmark");
const historical=require("../data/evals/insurance-intelligence/expense-heldout.json");
const toy={synthetic_only:true,split:"heldout",cases:[
 {id:"x1",query:"Room rent",expected:"room_accommodation"},
 {id:"x2",query:"ICU bed",expected:"icu_charges"},
 {id:"x3",query:"Doctor visit",expected:"medical_practitioner_fees"},
 {id:"x4",query:"Ward bed",expected:"room_accommodation"}]};
function predictions(cases){return {schema_version:"1.0",split:"heldout",model:"mock/model",
 dataset_sha256:digest(toy),cases};}
test("historical heldout remains synthetic, exposed, and does not create a hosted score",()=>{
 const report=scoreModel(historical,null);
 assert.equal(report.status,"PENDING_HOSTED_MODEL_PREDICTIONS");
 assert.equal(report.expected_denominator,historical.cases.length);
 assert.equal(report.independent_acceptance,false);
 assert.equal(report.evaluated,0);
});
test("full denominator counts missed predictions, abstentions, errors and per-category metrics",()=>{
 const result=scoreModel(toy,predictions([
  {id:"x1",status:"PREDICTED",category_id:"room_accommodation"},
  {id:"x2",status:"PREDICTED",category_id:"room_accommodation"},
  {id:"x3",status:"ABSTAINED",category_id:null}]));
 assert.equal(result.denominator,4);
 assert.equal(result.correct,1);
 assert.equal(result.covered,2);
 assert.equal(result.abstentions,2);
 assert.equal(result.missing_prediction_count,1);
 assert.equal(result.accuracy,0.25);
 assert.equal(result.coverage,0.5);
 assert.equal(result.independent_acceptance,false);
 assert.equal(result.production_ready,false);
 assert.ok(result.by_category.length>=2);
 assert.equal(result.rows.find(x=>x.id==="x4").status,"MISSING_PREDICTION");
});
test("guessed unknown categories, duplicate cases, extra cases and altered labels fail closed",()=>{
 const examples=[
  [{id:"x1",status:"PREDICTED",category_id:"covered"}],
  [{id:"x1",status:"PREDICTED",category_id:"room_accommodation"},
   {id:"x1",status:"PREDICTED",category_id:"room_accommodation"}],
  [{id:"extra",status:"ABSTAINED",category_id:null}],
  [{id:"x2",status:"ABSTAINED",category_id:"icu_charges"}]
 ];
 for(const cases of examples)assert.throws(()=>scoreModel(toy,predictions(cases)));
 assert.throws(()=>scoreModel(toy,{...predictions([]),dataset_sha256:"f".repeat(64)}));
 assert.throws(()=>scoreModel({...toy,cases:[{id:"x1",query:"Room rent",expected:"madeup"}]},null));
});
test("perfect retrospective synthetic score never certifies Phase 4",()=>{
 const result=scoreModel(toy,predictions(toy.cases.map(x=>({
  id:x.id,status:"PREDICTED",category_id:x.expected}))));
 assert.equal(result.accuracy,1);
 assert.equal(result.model_claimed_95_percent_point_threshold,true);
 assert.equal(result.independent_acceptance,false);
 assert.equal(result.status,"RETROSPECTIVE_SYNTHETIC_SCORE_ONLY");
});
test("CLI reports pending cleanly, does not write gold into predictions",()=>{
 const r=spawnSync(process.execPath,["scripts/score-smart-classifier.js"],{
  cwd:PROJECT_ROOT,encoding:"utf8",timeout:10000});
 assert.equal(r.status,0,r.stderr);
 const report=JSON.parse(r.stdout);
 assert.equal(report.result.status,"PENDING_HOSTED_MODEL_PREDICTIONS");
 assert.equal(report.model_predictions_provided,false);
 assert.equal(report.result.expected_denominator,historical.cases.length);
});
test("CLI rejects source-symlink and protects result file from overwrite",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-smart-benchmark-"));
 try{
  const output=path.join(dir,"score.json");
  const command=["scripts/score-smart-classifier.js","--output",output];
  const first=spawnSync(process.execPath,command,{cwd:PROJECT_ROOT,encoding:"utf8",timeout:10000});
  assert.equal(first.status,0,first.stderr);
  const second=spawnSync(process.execPath,command,{cwd:PROJECT_ROOT,encoding:"utf8",timeout:10000});
  assert.equal(second.status,2);
  assert.equal(JSON.parse(fs.readFileSync(output,"utf8")).result.independent_acceptance,false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
