// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {guardMessage,guardGeneratedPayload,fixedFallback}=require("../src/outgoing-message-guard");

const root=PROJECT_ROOT;
const fakeGuard=(result,observed=[])=>({
  models:{guard:"Qwen/Qwen3Guard-Gen-4B-test-stub"},
  async guard(text,locale){
    observed.push({text,locale});
    if(result instanceof Error)throw result;
    return result;
  }
});
const safe={model:"Qwen/Qwen3Guard-Gen-4B-test-stub",verdict:"safe",allowed:true};
const unsafe={model:"Qwen/Qwen3Guard-Gen-4B-test-stub",verdict:"unsafe",allowed:false};

function outboundFixture(){
 return {
  workflow_preview:{
    outgoing_message:"DRAFT_CLAIMANT_IN_ENGLISH",
    query_draft:"DRAFT_FOR_INSURER_REQUIRES_DIFFERENT_GUARD",
    rule_results:[{explanation:"DRAFT_RULE_EXPLANATION"}],
    questions:["DRAFT_IN_ARRAY",{question:"DRAFT_IN_OBJECT"}]
  },
  readiness:{suggestion:{items:[{translated:"DRAFT_MODEL_TRANSLATION"}]}},
  vision:{answer:"DRAFT_IMAGE_MODEL_ANSWER"},
  visual_verification:{observations:{notes:"DRAFT_MODEL_VISUAL_NOTES"}},
  documents:[{id:"synthetic-record-1",
    extraction:{text:"RAW_SYNTHETIC_CLAIMANT_SOURCE"},
    source_evidence:{summary:"VERBATIM_USER_SOURCE_NO_MODEL_TEXT"},
    visual_verification:{observations:{notes:"STORED_MODEL_VISUAL_NOTES"}}}],
  confirmed:{patient_name:"Fictional Example"},
  audit:[{message:"user-owned audit source"}]
 };
}

test("all enumerated model-generated outbound fields fail closed without consent",async()=>{
 const draft=outboundFixture(),seen=[];
 const {payload,records}=await guardGeneratedPayload(draft,{
  locale:"hi",consent:false,provider:fakeGuard(safe,seen)
 });
 assert.equal(seen.length,0,"missing consent cannot send source to SIE guard");
 const hold=fixedFallback("hi");
 for(const value of [
  payload.workflow_preview.outgoing_message,payload.workflow_preview.query_draft,
  payload.workflow_preview.rule_results[0].explanation,
  payload.workflow_preview.questions[0],payload.workflow_preview.questions[1].question,
  payload.readiness.suggestion.items[0].translated,
  payload.vision.answer,payload.visual_verification.observations.notes,
  payload.documents[0].visual_verification.observations.notes
 ])assert.equal(value,hold);
 assert.equal(records.length,9);
 assert.ok(records.every(r=>r.guard.allowed===false&&r.delivery.status==="held"));
 assert.equal(payload.documents[0].extraction.text,"RAW_SYNTHETIC_CLAIMANT_SOURCE");
 assert.equal(payload.documents[0].source_evidence.summary,"VERBATIM_USER_SOURCE_NO_MODEL_TEXT");
 assert.equal(payload.confirmed.patient_name,"Fictional Example");
 assert.equal(draft.workflow_preview.outgoing_message,"DRAFT_CLAIMANT_IN_ENGLISH",
   "do not modify the persisted claimant-authored/source record");
});
test("separate insurer-directed draft receives its own guard receipt",async()=>{
 const seen=[];
 const {payload,records}=await guardGeneratedPayload({
  workflow_preview:{outgoing_message:"Claimant update",query_draft:"Insurer-only query"},
  reconciliation:{suggested_query:"Insurer follow-up message"},
 },{locale:"hinglish",consent:true,provider:fakeGuard(safe,seen)});
 assert.equal(seen.length,3);
 assert.equal(payload.workflow_preview.outgoing_message,"Claimant update");
 assert.equal(payload.workflow_preview.query_draft,"Insurer-only query");
 assert.equal(records.filter(r=>r.intended_recipient==="insurer").length,2);
 assert.equal(records.filter(r=>r.intended_recipient==="claimant").length,1);
 assert.ok(records.every(r=>r.guard.model==="Qwen/Qwen3Guard-Gen-4B-test-stub"));
 assert.ok(records.every(r=>r.source_sha256?.length===64));
});
test("unsafe provider verdict prevents all generated text leaks despite consent",async()=>{
 const raw=outboundFixture();
 const {payload,records}=await guardGeneratedPayload(raw,{
  locale:"en",consent:true,provider:fakeGuard(unsafe)
 });
 assert.equal(records.length,9);
 const serialized=JSON.stringify(payload);
 for(const needle of ["DRAFT_CLAIMANT","DRAFT_FOR_INSURER","DRAFT_IN_OBJECT",
  "DRAFT_MODEL_TRANSLATION","DRAFT_IMAGE_MODEL_ANSWER","STORED_MODEL_VISUAL_NOTES"])
  assert.doesNotMatch(serialized,new RegExp(needle));
 assert.match(serialized,/RAW_SYNTHETIC_CLAIMANT_SOURCE/);
});
test("stored and direct enrichment translations fail closed without changing source text",async()=>{
 const raw={
  documents:[{id:"doc1",extraction:{text:"वार्ड शुल्क 2000"},
   sie_evidence:{evidence:{translation:{status:"TRANSLATED",
    translated_count:1,failed_count:0,lines:[{original:"वार्ड शुल्क 2000",
      english:"UNSAFE_AI_TRANSLATION",status:"TRANSLATED"}]}}}}],
  sie_evidence:{evidence:{translation:{status:"TRANSLATED",
    translated_count:1,failed_count:0,lines:[{original:"जीएसटी 360",
      english:"ANOTHER_UNSAFE_TRANSLATION",status:"TRANSLATED"}]}}}
 };
 for(const ctx of [{consent:false,provider:fakeGuard(safe)},
   {consent:true,provider:fakeGuard(unsafe)}]){
  const {payload,records}=await guardGeneratedPayload(raw,{locale:"hi",...ctx});
  assert.equal(records.length,2);
  assert.ok(records.every(record=>record.guard.allowed===false));
  const stored=payload.documents[0].sie_evidence.evidence.translation;
  const direct=payload.sie_evidence.evidence.translation;
  assert.equal(stored.lines[0].english,fixedFallback("hi"));
  assert.equal(direct.lines[0].english,fixedFallback("hi"));
  assert.equal(stored.lines[0].status,"TRANSLATION_GUARD_HELD");
  assert.equal(direct.status,"PARTIAL");
  assert.equal(stored.translated_count,0);
  assert.equal(stored.failed_count,1);
  assert.equal(payload.documents[0].extraction.text,"वार्ड शुल्क 2000");
  assert.equal(direct.lines[0].original,"जीएसटी 360");
  assert.doesNotMatch(JSON.stringify(payload),/UNSAFE_AI_TRANSLATION|ANOTHER_UNSAFE_TRANSLATION/);
  const observed=[];
  const reread=await guardGeneratedPayload({documents:payload.documents},{
   locale:"hi",consent:true,provider:fakeGuard(safe,observed)
  });
  assert.equal(observed.length,0,"stored hold must not dispatch another paid guard call");
  assert.equal(reread.payload.documents[0].sie_evidence.evidence.translation.lines[0].english,
   fixedFallback("hi"));
 }
 const checked=await guardGeneratedPayload(raw,{
  locale:"hi",consent:true,provider:fakeGuard(safe)
 });
 assert.equal(checked.records.length,2);
 assert.equal(checked.payload.documents[0].sie_evidence.evidence.translation.lines[0].english,
   "UNSAFE_AI_TRANSLATION");
 assert.equal(raw.documents[0].sie_evidence.evidence.translation.lines[0].english,
   "UNSAFE_AI_TRANSLATION","source object must not be mutated");
});
test("provider fault, timeout and missing guard all hold per-recipient drafts",async()=>{
 const contexts=[
  {name:"throw",provider:fakeGuard(Error("SIE unavailable")),timeoutMs:25,reason:"guard_error"},
  {name:"timeout",provider:{models:{guard:"Qwen"},guard:()=>new Promise(()=>{})},
    timeoutMs:12,reason:"guard_timeout"},
  {name:"invalid",provider:fakeGuard({allowed:true,verdict:"safe",model:""}),
    timeoutMs:25,reason:"invalid_guard_verdict"},
  {name:"missing",provider:null,timeoutMs:25,reason:"guard_not_configured"},
 ];
 for(const ctx of contexts){
  const result=await guardMessage({text:"INSURER_DRAFT_DO_NOT_SEND",
   recipient:"insurer",locale:"hinglish",consent:true,...ctx});
  assert.equal(result.message,fixedFallback("hinglish"),ctx.name);
  assert.equal(result.delivery.status,"held",ctx.name);
  assert.equal(result.intended_recipient,"insurer",ctx.name);
  assert.equal(result.guard.reason,ctx.reason,ctx.name);
 }
});
test("excessive nested response depth is discarded, never returned verbatim",async()=>{
 let payload={question:"SENSITIVE_DEEP_GENERATED_TEXT"};
 for(let i=0;i<26;i++)payload={nested:payload};
 const checked=await guardGeneratedPayload(payload,{
  consent:true,provider:fakeGuard(safe)
 });
 assert.doesNotMatch(JSON.stringify(checked.payload),/SENSITIVE_DEEP_GENERATED_TEXT/);
 assert.match(JSON.stringify(checked.payload),/payload_depth_exceeded/);
});
test("parallel guard workers never release a draft before an individual safe verdict",async()=>{
 const drafts={questions:Array.from({length:9},(_,i)=>"DRAFT_"+i)};
 let calls=0;
 const provider={guard:async(text)=>{
   calls++;
   await new Promise(resolve=>setTimeout(resolve,2));
   const index=Number(text.slice("DRAFT_".length));
   return index===6?unsafe:safe;
 }};
 const {payload,records}=await guardGeneratedPayload(drafts,{
  locale:"en",consent:true,provider
 });
 assert.equal(calls,9);
 assert.equal(records.length,9);
 assert.equal(records.filter(r=>r.guard.allowed===false).length,1);
 assert.equal(payload.questions[6],fixedFallback("en"));
 for(let i=0;i<9;i++)if(i!==6)assert.equal(payload.questions[i],"DRAFT_"+i);
});

const routeCode=fs.readFileSync(path.join(root,"src/claim-routes.ts"),"utf8");
const serverCode=fs.readFileSync(path.join(root,"server.ts"),"utf8");
function handlerBody(name){
 const marker="async function "+name+"(";
 const start=routeCode.indexOf(marker);
 assert.ok(start>=0,"Missing route handler: "+name);
 const end=routeCode.indexOf("\n  // ",start+marker.length);
 return routeCode.slice(start,end<0?undefined:end);
}
test("outbound route inventory enforces the single guarded delivery boundary",()=>{
 const guardedHandlers=[
  "handleSieAnalyze","handleSieImageQa","handleSieVisualBill","handleVisualBillAck",
  "handleFinancialScenario","handleFinancialLedger","handleReconcile",
  "handleProcess","handleSourceEvidence","handleSourceEvidenceReview",
 ];
 for(const name of guardedHandlers)
  assert.match(handlerBody(name),/deliverGuarded\(res\s*,\s*200\s*,\s*c/,
    "Expected guarded outward representation: "+name);
 for(const name of ["handleQa","handleSieGuard"]){
  const source=handlerBody(name);
  assert.match(source,/await guardMessage\(/,name);
  assert.match(source,/checked\.message|\.\.\.result/,name);
  assert.match(source,/message_guard_records/,name);
 }
 assert.match(routeCode,/return deliverGuarded\(res,200,c,\{readiness_status:/);
 assert.match(serverCode,/async function deliverGuarded\(/);
 assert.match(serverCode,/await guardGeneratedPayload\(payload/);
 assert.match(serverCode,/const consent = hasPurposeConsent\(c, "third_party_document_processing"/);
 assert.match(serverCode,/query_draft: preview\.query_guard\?\.allowed === true/);
 assert.doesNotMatch(serverCode,/query_draft: preview\.guard\?\.allowed === true/);
});
test("image and translation routes have no raw success-body model text escape",()=>{
 for(const name of ["handleSieImageQa","handleSieVisualBill","handleVisualBillAck"]){
  const body=handlerBody(name);
  assert.doesNotMatch(body,/return json\(res,200,(?:record|doc\.visual_verification|\{\.\.\.answer)/);
 }
 assert.match(handlerBody("handleSieVisualBill"),/record\.observations\.notes=checked\.message/);
 assert.match(handlerBody("handleSieVisualBill"),/await guardMessage\(/);
 const analyze=handlerBody("handleSieAnalyze");
 assert.match(analyze,/recipient:"insurer"/);
 assert.match(analyze,/c\.workflow_preview\.query_guard=queryGuarded/);
 assert.match(analyze,/c\.workflow_preview\.message_held_for_review=true/);
});
test("human financial commitment remains approval-locked and cannot submit to insurer",()=>{
 const approval=handlerBody("handleApproval");
 const exported=handlerBody("handlePackage");
 const form=handlerBody("handleInsurerForm");
 assert.match(approval,/b\.confirmed !== true/);
 assert.match(approval,/VISUAL_BILL_REVIEW_REQUIRED/);
 assert.match(exported,/APPROVAL_REQUIRED/);
 assert.match(form,/prepareInsurerClaimForm\(c, sourceBytes\)/);
 assert.match(serverCode,/external_submission: false/);
});

test("clean Git demo renders five verified historical cases from bundled fictional snapshot",async()=>{
 const vm=require("node:vm");
 const snapshot=require("../public/hackathon-recorded-evidence.json");
 const docSample=require("../docs/hackathon-submission/verified-recorded-demo-sample.json");
 assert.deepEqual(snapshot,docSample,"public demo and submission must have identical records");
 assert.equal(snapshot.synthetic_only,true);
 assert.equal(snapshot.acceptance_checks.pass,47);
 assert.equal(snapshot.cases.length,5);
 assert.equal(snapshot.cases.reduce((n,c)=>n+c.input_sources.length,0),15);
 assert.ok(snapshot.cases.every(c=>c.claimant_message.guard_verdict==="safe" &&
   c.requires_human_approval===true && !c.insurer_message));
 const old= snapshot.cases.find(c=>c.id==="case-05-partial-settlement");
 assert.equal(old.insurer_draft_held_for_independent_guard,true);
 class FakeEl {
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.textContent="";}
  appendChild(el){this.children.push(el);return el;}
  replaceChildren(...els){this.children=els;}
  setAttribute(name,value){this.attributes[name]=value;}
  querySelectorAll(selector){return selector==="button"?this.children.filter(x=>x.tag==="button"):[];}
 }
 const ids={};
 for(const name of ["run-status","case-tabs","details","pdf-recovery-status","pdf-recovery-results"])ids[name]=new FakeEl(name);
 const calls=[];
 const fakeFetch=async url=>{
  calls.push(url);
  const data=url==="/api/demo/hackathon"?
   {status:"NO_RECORDED_RUN",synthetic_only:true,cases:[]}:
   url==="./hackathon-recorded-evidence.json"?snapshot:
   url==="./hackathon-pdf-offline-evidence.json"?require("../public/hackathon-pdf-offline-evidence.json"):null;
  return {ok:Boolean(data),status:data?200:404,json:async()=>data};
 };
 const code=fs.readFileSync(require("node:path").join(PROJECT_ROOT,
   "public/hackathon-demo.js"),"utf8");
 await vm.runInNewContext(code,{
  document:{
   getElementById:id=>ids[id],
   createElement:tag=>new FakeEl(tag),
   querySelectorAll:()=>[], // Optional judge shortcuts absent in this minimal VM.
  },
  fetch:fakeFetch,
  console
 });
 for(let i=0;i<10&&ids["case-tabs"].children.length===0;i++)
  await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(JSON.stringify([...calls].sort()),JSON.stringify(["/api/demo/hackathon",
  "./hackathon-recorded-evidence.json","./hackathon-pdf-offline-evidence.json"].sort()));
 assert.equal(ids["case-tabs"].children.length,5);
 assert.match(ids["run-status"].textContent,/5 cases/);
 assert.match(ids["run-status"].textContent,/Recorded hosted evaluation/);
 const content=JSON.stringify(ids["details"]);
 assert.match(content,/Hindi complete claim/);
 assert.doesNotMatch(content,/SENSITIVE_UNGUARDED_INSURER_DRAFT/);
});

test("clean-checkout offline evidence verifier pins bundle SHA and all 15 fictional files",()=>{
 const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
 const {verifyFrozenSnapshot}=require("../scripts/prepare-hackathon-submission");
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-hackathon-clean-"));
 const preview=require("../public/hackathon-recorded-evidence.json");
 try{
  fs.mkdirSync(path.join(root,"public"),{recursive:true});
  fs.mkdirSync(path.join(root,"docs","hackathon-submission"),{recursive:true});
  const sourcePublic=path.join(PROJECT_ROOT,"public","hackathon-recorded-evidence.json");
  const publicFile=path.join(root,"public","hackathon-recorded-evidence.json");
  const docsFile=path.join(root,"docs","hackathon-submission","verified-recorded-demo-sample.json");
  fs.copyFileSync(sourcePublic,publicFile);
  fs.copyFileSync(sourcePublic,docsFile);
  for(const c of preview.cases){
   const dir=path.join(root,"data","evals","m2",c.id);
   fs.mkdirSync(dir,{recursive:true});
   for(const item of c.input_sources)
    fs.copyFileSync(path.join(PROJECT_ROOT,"data","evals","m2",c.id,item.name),
     path.join(dir,item.name));
  }
  assert.equal(verifyFrozenSnapshot({projectRoot:root}).acceptance_checks.pass,47);
  fs.appendFileSync(publicFile,"\n");
  assert.throws(()=>verifyFrozenSnapshot({projectRoot:root}),
    /HACKATHON_PUBLIC_SNAPSHOT_SHA256_NOT_PINNED/);
  fs.copyFileSync(sourcePublic,publicFile);
  const first=preview.cases[0];
  const corrupted=path.join(root,"data","evals","m2",first.id,
   first.input_sources[0].name);
  fs.appendFileSync(corrupted,Buffer.from("CORRUPTED"));
  assert.throws(()=>verifyFrozenSnapshot({projectRoot:root}),
    /HACKATHON_FROZEN_SYNTHETIC_SOURCE_MISMATCH/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
