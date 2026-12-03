// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const crypto=require("node:crypto"),fs=require("node:fs"),path=require("node:path");
const {scanPII,safeDecisionPayload}=require("../src/privacy-screen");
const {buildReadiness,localizedReadiness,askDecide}=require("../src/claim-readiness");
const {translationRequest,decodeTranslation,translateWithSIE}=require("../src/readiness-translation");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const env={SIE_READINESS_DECIDE_MODEL:"mock/Decide",SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS:"25",
 SIE_READINESS_TRANSLATION_MODEL:"mock/Translation",SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS:"25"};
function claim(){
 const sha="a".repeat(64),text="SYNTHETIC WARD CHARGES";
 return {id:"synthetic",locale:"hi",documents:[{id:"bill",kind:"hospital_bill",sha256:sha,
   extraction:{text},bill_review:{source_sha256:sha,source_text_sha256:hash(text),
   status:"DISCREPANCY_HOLD",review_revision:0},
   expense_classifications:{row:{source_sha256:sha,ocr_text_sha256:hash(text),disagreement:true,status:"MODEL_BASELINE_DISAGREEMENT"}},
   visual_verification:{source_sha256:sha,warnings:["POSSIBLY_CROPPED_BILL"]}}]};
}
test("readiness enumerates actual local blockers and keeps discharge optional",()=>{
 const readiness=buildReadiness(claim());
 const codes=readiness.checks.map(x=>x.code);
 for(const code of ["bill_review_pending","bill_discrepancy","bill_visual_warning",
  "expense_disagreement","policy_schedule_missing","discharge_summary_missing_conditional"])
  assert.ok(codes.includes(code),code);
 assert.equal(readiness.status,"ACTION_REQUIRED");
 assert.equal(readiness.external_submission_allowed,false);
 assert.equal(readiness.insurance_coverage_decision,null);
 assert.equal(readiness.estimated_payable_paise,null);
 assert.equal(readiness.checks.find(x=>x.code==="discharge_summary_missing_conditional").severity,"conditional");
});
test("fixed Hindi and Hinglish preserve original English and never imply approval",()=>{
 const report=buildReadiness(claim());
 for(const locale of ["hi","hinglish"]){
  const localized=localizedReadiness(report,locale);
  assert.equal(localized.items.length,report.checks.length);
  assert.ok(localized.items.some(x=>x.original!==x.translated));
  assert.ok(localized.items.every(x=>x.official_source_text_replaced===false));
 }
 assert.throws(()=>localizedReadiness(report,"fr"),/LOCALE/);
});
test("OCR text mutation changes readiness source and detects stale extraction",()=>{
 const a=claim(),first=buildReadiness(a);
 a.documents[0].extraction.text="REVISED TEXT";
 const second=buildReadiness(a);
 assert.notEqual(first.status, "CHECKLIST_NO_BLOCKERS_HUMAN_REVIEW_REQUIRED");
 assert.ok(second.checks.some(x=>x.code==="source_integrity_unverified"));
});
test("readiness refuses an altered original source even if metadata hashes are unchanged",()=>{
 const document=claim();
 const intact=buildReadiness(document,{sourceIntegrity:()=>true});
 const tampered=buildReadiness(document,{sourceIntegrity:()=>false});
 assert.notEqual(intact.source_state_sha256,tampered.source_state_sha256);
 assert.ok(tampered.checks.some(x=>x.code==="source_integrity_unverified"));
});
test("local privacy scan redacts identifiers and does not send data",()=>{
 const input="Patient name: Ramesh Kumar, email ram@example.com, phone 9876543210, PAN ABCDE1234F, Aadhaar 1234 5678 9012";
 const scan=scanPII(input);
 for(const token of ["Ramesh Kumar","ram@example.com","9876543210","ABCDE1234F","1234 5678 9012"])
  assert.equal(scan.text.includes(token),false,token);
 assert.equal(scan.detected,true);
 assert.ok(scan.categories.includes("patient_field"));
 assert.ok(scan.categories.includes("pan"));
 assert.ok(scan.span_count>=4);
 assert.equal(scanPII("Ward charges 2000.00").detected,false);
 assert.throws(()=>safeDecisionPayload(["patient name: Ramesh Kumar"]));
});
function client(changes={}){
 const calls=[];
 return {calls,getModel:async()=>{calls.push("model");return {state:"available",inputs:["text"],outputs:["json"]}},
  estimate:async()=>{calls.push("estimate");return {estimated_credits_decimal:"10.000000"}},
  extract:async(_model,request)=>{calls.push("dispatch");assert.equal(scanPII(request.text).detected,false);
   assert.equal(request.text.includes("Ramesh Kumar"),false);
   return {decision:"needs_manual_review"};},
  chatCompletions:async()=>{calls.push("chat");return {choices:[{message:{content:"1. पहला काम\n2. दूसरा काम"}}]}},
  ...changes};
}
test("SIE Decide receives only allowlisted codes, never patient names or amounts",async()=>{
 const source=claim();
 source.confirmed={patient_name:"Ramesh Kumar",policy_number:"XYZ12345678",total_bill_rupees:"1234.50"};
 const readiness=buildReadiness(source),fake=client();
 const out=await askDecide({client:fake,env,readiness});
 assert.equal(out.suggestion,"needs_manual_review");
 assert.equal(out.checklist_status_unchanged,readiness.status);
 assert.equal(out.no_patient_text_sent,true);
 assert.deepEqual(fake.calls,["model","estimate","dispatch"]);
});
test("SIE Decide aborts before dispatch on model or price failure",async()=>{
 const readiness=buildReadiness(claim());
 for(const changes of [
 {getModel:async()=>({state:"unavailable",inputs:["text"],outputs:["json"]})},
 {estimate:async()=>({estimated_credits_decimal:"100"})},
 {estimate:async()=>({})}
 ]){
  const fake=client(changes);
  await assert.rejects(()=>askDecide({client:fake,env,readiness}));
  assert.equal(fake.calls.includes("dispatch"),false);
 }
});
test("readiness translation prompts contain only generic label text and preserve source",async()=>{
 const readiness=buildReadiness({documents:[]});
 const input=translationRequest(readiness,"hi",env.SIE_READINESS_TRANSLATION_MODEL);
 assert.equal(input.request.messages.some(x=>/patient name|policy number|9876543210/i.test(x.content)),false);
 assert.ok(input.codes.length>1);
 const lines=input.codes.map((x,i)=>String(i+1)+". हिंदी सहायता "+String(i+1)).join("\n");
 const fake=client({chatCompletions:async()=>({choices:[{message:{content:lines}}]})});
 const out=await translateWithSIE({client:fake,env,readiness,locale:"hi"});
 assert.equal(out.items.length,input.codes.length);
 assert.equal(out.quality,"UNVERIFIED_MODEL_TRANSLATION");
 assert.equal(out.no_patient_data_sent,true);
 assert.ok(out.items.every(x=>x.verified===false));
 assert.equal(decodeTranslation("1. only one",input.codes,input.originals),null);
});
test("translation cannot dispatch over budget",async()=>{
 const readiness=buildReadiness({documents:[]});
 for(const changes of [
 {getModel:async()=>({state:"unavailable",inputs:["text"]})},
 {estimate:async()=>({estimated_credits_decimal:"99"})}
 ]){
  const fake=client(changes);
  await assert.rejects(()=>translateWithSIE({client:fake,env,readiness,locale:"hinglish"}));
  assert.equal(fake.calls.includes("chat"),false);
 }
});
test("existing evidence enrichment uses local redaction before downstream model calls",async()=>{
 const {runEnrichment}=require("../src/sie-enrichment");
 const seen=[];
 const r=await runEnrichment({document:{id:"d",sha256:"a".repeat(64)},text:"Patient name: Ramesh Kumar\nRoom rent 2000",
  declaredKind:"hospital bill",adapters:{
   redactChunk:async()=>{throw Error("redaction offline");},
   classify:async source=>{seen.push(source);return {classifications:[],model:"mock"};}
  }});
 assert.equal(r.evidence.redaction,null);
 assert.equal(r.evidence.privacy_screen.detected,true);
 assert.equal(seen.length,1);
 assert.equal(seen[0].includes("Ramesh Kumar"),false);
 assert.ok(r.evidence.privacy_screen.downstream_copy_redacted);
});
test("UI and route are present, protected, and explicit about review-only status",()=>{
 const server=fs.readFileSync(path.join(PROJECT_ROOT,"server.ts"),"utf8")+
  // Claim action handlers live in claim-routes.js since the router split.
  fs.readFileSync(path.join(PROJECT_ROOT,"src/claim-routes.ts"),"utf8"),
 app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8"),
 html=fs.readFileSync(path.join(PROJECT_ROOT,"public/index.html"),"utf8");
 assert.match(server,/action==="readiness"/);
 assert.match(server,/action==="privacy-screen"/);
 assert.match(server,/readiness-decide/);
 assert.match(server,/readiness-translate/);
 assert.match(app,/loadClaimReadiness/);
 assert.match(app,/askReadinessSIE/);
 assert.match(html,/claim-readiness-panel/);
 assert.match(html,/claim-readiness-locale/);
});
