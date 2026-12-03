// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {derive,STAGES}=require("../public/claim-journey");
const ROOT=PROJECT_ROOT;
test("five genuinely distinct stages guide first intake through approved package",()=>{
 const start=derive({status:"INTAKE",confirmed:{},documents:[]});
 assert.equal(STAGES.length,5);
 assert.equal(start.action,"story");
 assert.equal(start.progress,0);
 assert.equal(start.stages.filter(s=>s.state==="current").length,1);
 const story=derive({status:"INTAKE",intake_text:"Fictional hospital visit",documents:[]});
 assert.equal(story.action,"documents");
 const docs=derive({status:"COLLECTING_DOCUMENTS",intake_text:"Fictional",documents:[{kind:"hospital_bill"}]});
 assert.equal(docs.action,"analysis");
 assert.equal(docs.transcript.some(x=>x.title.includes("source file")),true);
 assert.equal(docs.transcript.some(x=>x.title.includes("model step")),false);
 const review=derive({status:"READY_FOR_REVIEW",intake_text:"Fictional",
  documents:[{kind:"hospital_bill"}]});
 assert.equal(review.action,"review");
 assert.equal(review.progress,75);
 const ready=derive({status:"PACKAGE_EXPORTED",documents:[{kind:"hospital_bill"}]});
 assert.equal(ready.action,"export");
 assert.equal(ready.progress,100);
 assert.equal(ready.can_submit_to_insurer,false);
 assert.equal(ready.output_is_coverage_decision,false);
});
test("AI timeline labels only actual inference records, not simulated or local activity",()=>{
 const c={status:"READY_FOR_REVIEW",documents:[{kind:"hospital_bill"}]};
 const noModel=derive(c);
 assert.equal(noModel.transcript.some(x=>x.type==="ai"),false);
 const withModel=derive({...c,inference_runs:[
  {operation:"document_ocr_and_extraction",status:"success",models:["zai-org/GLM-OCR"]},
  {operation:"transcription_and_extraction",status:"unavailable"},
  {operation:"fake_claim_approval",status:"success"}
 ]});
 assert.equal(withModel.transcript.some(x=>x.title==="1 recorded model step"),true);
 assert.equal(withModel.transcript.some(x=>x.title.includes("model action")),true);
 assert.equal(withModel.transcript.some(x=>x.title.includes("approval")),false);
});
test("no OCR source text, patient detail or arbitrary provider reason is copied to activity timeline",()=>{
 const secret="SYNTHETIC_PATIENT_NAME_UNTRUSTED_OCR";
 const c={status:"ON_HOLD",intake_text:secret,documents:[{name:secret,
  extraction:{text:secret,status:"failed",quality_hold:{status:"RESCAN_REQUIRED"}}}],
  inference_runs:[{operation:"document_ocr_and_extraction",status:"failed",reason:secret}],
  workflow_preview:{status:secret,guard:{allowed:false,reason:secret}}};
 const snapshot=JSON.stringify(derive(c));
 assert.doesNotMatch(snapshot,/SYNTHETIC_PATIENT_NAME_UNTRUSTED_OCR/);
 assert.match(snapshot,/A message is on hold/);
 assert.match(snapshot,/never send an unguarded draft/);
});
test("missing policy, duplicates, settlement differences, provider failures and poor scans have distinct actionable recovery",()=>{
 const situations=[
  [{status:"ON_HOLD",documents:[{extraction:{quality_hold:{status:"RESCAN_REQUIRED"}}}]},"scan"],
  [{status:"ON_HOLD",workflow_preview:{status:"duplicate_possible_hold"}},"duplicate"],
  [{status:"ON_HOLD",workflow_preview:{status:"review_query_draft"}},"settlement"],
  [{status:"NEEDS_CLARIFICATION",questions:[{question:"Which policy?"}]},"missing"],
  [{status:"COLLECTING_DOCUMENTS",intake_text:"Fictional",documents:[{kind:"hospital_bill"}],
    inference_runs:[{status:"unavailable",operation:"document_ocr_and_extraction"}]},"provider"]
 ];
 for(const [claim,kind] of situations){
  const model=derive(claim);
  assert.equal(model.recovery.kind,kind,kind);
  assert.equal(model.recovery.steps.length,2);
  assert.equal(model.can_submit_to_insurer,false);
 }
});
test("claimant and insurer guard receipts are independently described and held safely",()=>{
 const c=derive({status:"ON_HOLD",workflow_preview:{
  status:"review_query_draft",
  guard:{verdict:"safe",allowed:true},
  query_guard:{verdict:"unsafe",allowed:false}
 }});
 assert.equal(c.recovery.kind,"guard");
 assert.equal(c.transcript.some(x=>x.title==="Claimant-message safety check passed"),true);
 assert.equal(c.transcript.some(x=>x.title==="Insurer draft withheld"),true);
 assert.equal(c.transcript.some(x=>x.type==="hold"),true);
});
test("main UI wires accessible five-stage journey, language selection and judge timeline",()=>{
 const html=fs.readFileSync(path.join(ROOT,"public/index.html"),"utf8");
 const app=fs.readFileSync(path.join(ROOT,"public/app.js"),"utf8");
 const css=fs.readFileSync(path.join(ROOT,"public/styles.css"),"utf8");
 const judge=fs.readFileSync(path.join(ROOT,"public/hackathon-demo.html"),"utf8");
 for(const id of ["journey-progress","journey-steps","journey-next","agent-activity","recovery-guidance"])
  assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/src="\/claim-journey\.js" defer/);
 assert.match(app,/ClaimSathiJourney\?\.render\(c\)/);
 assert.match(app,/data-start-locale/);
 assert.match(css,/\.journey-stage\.current/);
 assert.match(css,/\.agent-event\.hold/);
 for(const id of ["judge-route","judge-agent-trace","judge-failures"])
  assert.match(judge,new RegExp('id="'+id+'"'));
 assert.match(judge,/RECORDED HISTORICAL EVIDENCE/);
});
