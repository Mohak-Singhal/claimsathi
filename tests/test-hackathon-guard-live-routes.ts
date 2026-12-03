// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const net=require("node:net"),{spawn}=require("node:child_process");
const {fixedFallback}=require("../src/outgoing-message-guard");
async function freePort(){
 const server=net.createServer();
 await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
 const port=server.address().port;
 await new Promise(ok=>server.close(ok));
 return port;
}
async function waitForServer(base,child){
 for(let i=0;i<240;i++){
  if(child.exitCode!==null)throw Error("synthetic app exited unexpectedly");
  try{if((await fetch(base+"/api/health",{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
  await new Promise(ok=>setTimeout(ok,75));
 }
 throw Error("synthetic app not reachable");
}
async function request(base,method,url,payload){
 const res=await fetch(base+url,{method,headers:{"content-type":"application/json"},
  ...(payload!==undefined?{body:JSON.stringify(payload)}:{})});
 return {code:res.status,body:await res.json()};
}
test("all sensitive secondary message routes fail closed during injected SIE guard failure",
 {timeout:90000},async()=>{
 const tmp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"claimsathi-hack-guard-live-"));
 const port=await freePort(),base="http://127.0.0.1:"+port;
 const script=[
  'const Module=require("node:module");',
  'const original=Module._load;',
  'const fs=require("node:fs");',
  'const model={',
  ' configured:true,models:{guard:"synthetic-QwenGuard"},',
  ' status:async()=>({ready:true,configured:true,mode:"synthetic-guard-failure"}),',
  ' redactChunk:async()=>({entities:[],model:"synthetic-redact"}),',
  ' classify:async()=>({classifications:[{label:"hospital bill",score:1}],model:"synthetic-classify"}),',
  ' translate:async()=>({text:"UNSAFE_ENRICHMENT_TRANSLATION"}),',
  ' askImage:async(_bytes,_mime,question)=>{',
  ' fs.appendFileSync(process.env.GUARD_TEST_IMAGE_COUNTER,"call\\n");',
  ' return {answer:question==="verification"?',
  ' JSON.stringify({page_edges:"cropped",text_unreadable:"yes",table_cutoff:"yes",',
  ' visible_final_total:"1300.00",notes:"SENSITIVE_MODEL_VISUAL_NOTE"}):',
  ' "SENSITIVE_MODEL_IMAGE_ANSWER",model:"synthetic/image-qa",estimated_credits:"0.000000"};',
  ' },',
  ' translateReadiness:async()=>({locale:"hi",items:[{translated:"SENSITIVE_MODEL_TRANSLATION"}],',
  ' model:"synthetic/translation",quality:"UNVERIFIED_MODEL_TRANSLATION"}),',
  ' decideReadiness:async()=>({reason:"SENSITIVE_MODEL_REASON",review_only:true}),',
  ' guard:async()=>({allowed:false,verdict:"unsafe",model:"synthetic-QwenGuard",',
  ' reason:"UNTRUSTED_SENSITIVE_PROVIDER_REASON"}),',
  ' close:async()=>{}',
  '};',
  'Module._load=function(name,parent,isMain){',
  ' if(name==="./src/sie-provider"&&parent?.filename?.endsWith("/server.js"))',
  ' return {createSIEProvider:()=>model};',
  ' return original.apply(this,arguments);',
  '};',
  'require("./server.js");'
 ].join("\n");
 const counter=path.join(tmp,"visual-counter");
 const env={...process.env,AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo",
   DATA_DIR:tmp,PORT:String(port),
   GUARD_TEST_IMAGE_COUNTER:counter,
   SIE_IMAGE_QA_MODEL:"synthetic/vision",SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS:"0.5",
   SIE_READINESS_TRANSLATION_MODEL:"synthetic/translation",
   SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS:"0.5",
   SIE_READINESS_DECIDE_MODEL:"synthetic/decide",
   SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS:"0.5"};
 delete env.SIE_API_KEY;
 delete env.SIE_API_KEY_FILE;
 delete env.SIE_BASE_URL;
 const child=spawn(process.execPath,["-e",script],{cwd:PROJECT_ROOT,env,stdio:"ignore"});
 try{
  await waitForServer(base,child);
  const created=await request(base,"POST","/api/claims",{locale:"hi",intake_text:"Fictional family request"});
  assert.equal(created.code,201);
  const claimId=created.body.id;
  const route="/api/claims/"+claimId;
  const image=Buffer.from("89504e470d0a1a0a0000000049454e44ae426082","hex");
  const uploaded=await request(base,"POST",route+"/documents",{
   name:"fictional-bill.png",kind:"hospital_bill",mime_type:"image/png",
   data_base64:image.toString("base64")
  });
  assert.equal(uploaded.code,201);
  const documentId=uploaded.body.id;
  const badConsent=await request(base,"POST",route+"/sie-image-qa",
   {document_id:documentId,question_key:"layout",processing_consent:false});
  assert.equal(badConsent.code,422);
  assert.equal(fs.existsSync(counter),false);
  const imgAnswer=await request(base,"POST",route+"/sie-image-qa",
   {document_id:documentId,question_key:"layout",processing_consent:true});
  assert.equal(imgAnswer.code,200,JSON.stringify(imgAnswer.body));
  assert.equal(imgAnswer.body.answer,fixedFallback("hi"));
  assert.ok(!JSON.stringify(imgAnswer.body).includes("SENSITIVE_MODEL_IMAGE_ANSWER"));
  const qa=await request(base,"POST",route+"/qa",
   {question:"Can you explain this fictional claim?",processing_consent:true});
  assert.equal(qa.code,200);
  assert.equal(qa.body.answer,fixedFallback("hi"));
  assert.equal(qa.body.delivery.status,"held");
  const explicitGuard=await request(base,"POST",route+"/sie-guard",
   {text:"SENSITIVE_MODEL_OUTGOING_TEXT",processing_consent:true});
  assert.equal(explicitGuard.code,200);
  assert.equal(explicitGuard.body.message,fixedFallback("hi"));
  assert.equal(explicitGuard.body.guard.allowed,false);
  const readiness=await request(base,"GET",route+"/readiness");
  assert.equal(readiness.code,200);
  const translated=await request(base,"POST",route+"/readiness-translate",{
   processing_consent:true,expected_source_state_sha256:readiness.body.readiness.source_state_sha256,
   locale:"hi"
  });
  assert.equal(translated.code,200,JSON.stringify(translated.body));
  assert.equal(translated.body.suggestion.items[0].translated,fixedFallback("hi"));
  assert.ok(!JSON.stringify(translated.body).includes("SENSITIVE_MODEL_TRANSLATION"));
  const claimFile=path.join(tmp,"cases",claimId+".json");
  const old=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  const doc=old.documents.find(d=>d.id===documentId);
  doc.extraction={text:"SYNTHETIC GRAND TOTAL 1200.00",model:"synthetic-ocr"};
  const crypto=require("node:crypto");
  doc.bill_review={source_sha256:doc.sha256,
   source_text_sha256:crypto.createHash("sha256").update(doc.extraction.text).digest("hex"),
   totals_paise:{grand_total:"120000"},items:[],status:"CLAIMANT_REVIEW_REQUIRED"};
  fs.writeFileSync(claimFile,JSON.stringify(old));
  const visual=await request(base,"POST",route+"/sie-visual-bill",
   {document_id:documentId,processing_consent:true});
  assert.equal(visual.code,200,JSON.stringify(visual.body));
  assert.equal(visual.body.observations.notes,fixedFallback("hi"));
  assert.ok(!JSON.stringify(visual.body).includes("SENSITIVE_MODEL_VISUAL_NOTE"));
  const stored=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  assert.equal(stored.documents.find(d=>d.id===documentId).visual_verification.observations.notes,
   fixedFallback("hi"),"unguarded model note must not be persisted");
  const read=await request(base,"GET",route);
  assert.equal(read.code,200);
  assert.ok(!JSON.stringify(read.body).includes("SENSITIVE_MODEL_VISUAL_NOTE"));
  assert.ok(!JSON.stringify(read.body).includes("SENSITIVE_MODEL_IMAGE_ANSWER"));
  const cached=await request(base,"POST",route+"/sie-visual-bill",
   {document_id:documentId,processing_consent:true});
  assert.equal(cached.code,200);
  assert.equal(cached.body.observations.notes,fixedFallback("hi"));
  assert.equal(fs.readFileSync(counter,"utf8").trim().split("\n").length,2,
   "one answer and one visual verification; cached route must not rerun inference");

  // The optional async enrichment translation must be guarded before it can
  // enter persisted documents, the direct API response, or later claim reads.
  const savedBeforeEnrichment=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  const beforeDoc=savedBeforeEnrichment.documents.find(d=>d.id===documentId);
  beforeDoc.extraction.text="वार्ड शुल्क 2000";
  fs.writeFileSync(claimFile,JSON.stringify(savedBeforeEnrichment));
  const enriched=await request(base,"POST",route+"/sie-enrich",
   {document_id:documentId,processing_consent:true,include_translation:true});
  assert.equal(enriched.code,200,JSON.stringify(enriched.body));
  const translation=enriched.body.sie_evidence.evidence.translation;
  assert.equal(translation.lines[0].original,"वार्ड शुल्क 2000");
  assert.equal(translation.lines[0].english,fixedFallback("hi"));
  assert.equal(translation.lines[0].status,"TRANSLATION_GUARD_HELD");
  assert.equal(translation.translated_count,0);
  assert.doesNotMatch(JSON.stringify(enriched.body),/UNSAFE_ENRICHMENT_TRANSLATION/);
  const afterEnrich=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  assert.doesNotMatch(JSON.stringify(afterEnrich),/UNSAFE_ENRICHMENT_TRANSLATION/,
    "unsafe translation must be held before persistence");
  const laterRead=await request(base,"GET",route);
  assert.equal(laterRead.code,200);
  assert.doesNotMatch(JSON.stringify(laterRead.body),/UNSAFE_ENRICHMENT_TRANSLATION/);

  // Backward compatibility: even a legacy stored record with unguarded
  // translation must be sanitized at the claim-read boundary.
  const legacy=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  const oldLine=legacy.documents.find(d=>d.id===documentId)
   .sie_evidence.evidence.translation.lines[0];
  oldLine.english="LEGACY_UNGUARDED_TRANSLATION";
  oldLine.status="TRANSLATED";
  fs.writeFileSync(claimFile,JSON.stringify(legacy));
  const sanitized=await request(base,"GET",route);
  assert.equal(sanitized.code,200);
  assert.doesNotMatch(JSON.stringify(sanitized.body),/LEGACY_UNGUARDED_TRANSLATION/);
  assert.equal(sanitized.body.documents.find(d=>d.id===documentId)
   .sie_evidence.evidence.translation.lines[0].english,fixedFallback("hi"));
  const privacyExport=await request(base,"GET",
    "/api/privacy/export?claim_id="+claimId);
  assert.equal(privacyExport.code,200,JSON.stringify(privacyExport.body).slice(0,300));
  assert.equal(privacyExport.body.claim.id,claimId);
  assert.equal(privacyExport.body.documents.length,1);
  assert.doesNotMatch(JSON.stringify(privacyExport.body),
    /LEGACY_UNGUARDED_TRANSLATION|UNTRUSTED_SENSITIVE_PROVIDER_REASON/,
    "legacy model drafts and unsafe provider metadata cannot escape through privacy export");
  const receipts=JSON.stringify(privacyExport.body.claim.message_guard_records);
  assert.doesNotMatch(receipts,/UNTRUSTED_SENSITIVE_PROVIDER_REASON/);
 }finally{
  child.kill("SIGTERM");
  await new Promise(ok=>{if(child.exitCode!==null)return ok();
   child.once("exit",ok);setTimeout(ok,1500).unref();});
  fs.rmSync(tmp,{recursive:true,force:true});
 }
});
