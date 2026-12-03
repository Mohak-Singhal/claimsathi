// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const net=require("node:net"),{spawn}=require("node:child_process");
async function port(){
 const s=net.createServer();await new Promise((ok,no)=>s.once("error",no).listen(0,"127.0.0.1",ok));
 const p=s.address().port;await new Promise(ok=>s.close(ok));return p;
}
async function ready(base,child){
 for(let i=0;i<100;i++){
  if(child.exitCode!==null)throw Error("SERVER_EXITED");
  try{const r=await fetch(base+"/api/health",{signal:AbortSignal.timeout(500)});if(r.ok)return;}catch{}
  await new Promise(ok=>setTimeout(ok,65));
 }throw Error("SERVER_START_TIMEOUT");
}
async function request(base,method,url,data){
 const response=await fetch(base+url,{method,headers:{"content-type":"application/json"},
  ...(data===undefined?{}:{body:JSON.stringify(data)})});
 return {status:response.status,body:await response.json()};
}
test("live synthetic case exposes local multilingual readiness and privacy; model cannot modify it",{timeout:30000},async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-readiness-live-"));
 const endpoint="http://127.0.0.1:"+await port();
 const counter=path.join(temp,"provider-calls.txt");
 const stub=[
  'const Module=require("node:module"),fs=require("node:fs");',
  'const original=Module._load;',
  'Module._load=function(request,parent,isMain){',
  'if(request==="./src/sie-provider"&&parent?.filename?.endsWith("/server.js"))',
  'return {createSIEProvider:()=>({configured:true,models:{guard:"mock-guard"},',
  'status:async()=>({configured:true,ready:true,mode:"mock-sie"}),',
  'decideReadiness:async report=>{fs.appendFileSync(process.env.READINESS_CALLS,"decide\\n");',
  'if(report.checks.some(x=>!x.code||x.code.includes("Ramesh")))throw Error("BAD_PAYLOAD");',
  'return {status:"ADVISORY_ONLY",suggestion:"needs_manual_review",',
  'model:"mock/Decide",estimated_credits:"0.100000",checklist_status_unchanged:report.status};},',
  'translateReadiness:async(report,locale)=>{fs.appendFileSync(process.env.READINESS_CALLS,"translate\\n");',
  'return {locale,model:"mock/Translate",items:[{code:"bill_missing",original:"Upload bill",translated:"बिल जमा करें",verified:false}],',
  'quality:"UNVERIFIED_MODEL_TRANSLATION",source_state_sha256:report.source_state_sha256};},',
  'close:async()=>{}})};',
  'return original.apply(this,arguments);};require("./server.js");'
 ].join("\n");
 const child=spawn(process.execPath,["-e",stub],{
  cwd:PROJECT_ROOT,env:{...process.env,PORT:endpoint.split(":").at(-1),DATA_DIR:temp,
    CLAIMSATHI_SECURITY_MODE:"local-demo",READINESS_CALLS:counter,
    SIE_READINESS_DECIDE_MODEL:"mock/Decide",SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS:"10",
    SIE_READINESS_TRANSLATION_MODEL:"mock/Translate",SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS:"10"},
  stdio:"ignore"
 });
 try{
  await ready(endpoint,child);
  const create=await request(endpoint,"POST","/api/claims",{locale:"hi"});
  assert.equal(create.status,201,JSON.stringify(create.body));
  const id=create.body.id,route="/api/claims/"+id;
  const initial=await request(endpoint,"GET",route+"/readiness?locale=hi");
  assert.equal(initial.status,200,JSON.stringify(initial.body));
  assert.ok(initial.body.readiness.checks.some(x=>x.code==="bill_missing"));
  assert.equal(initial.body.external_model_used,false);
  assert.equal(initial.body.localization.locale,"hi");
  assert.equal(fs.existsSync(counter),false);
  const notConsented=await request(endpoint,"POST",route+"/readiness-decide",{
    processing_consent:false,expected_source_state_sha256:initial.body.readiness.source_state_sha256});
  assert.equal(notConsented.status,422);
  const stale=await request(endpoint,"POST",route+"/readiness-decide",{
    processing_consent:true,expected_source_state_sha256:"f".repeat(64)});
  assert.equal(stale.status,409);
  assert.equal(fs.existsSync(counter),false);
  const decide=await request(endpoint,"POST",route+"/readiness-decide",{
    processing_consent:true,expected_source_state_sha256:initial.body.readiness.source_state_sha256});
  assert.equal(decide.status,200,JSON.stringify(decide.body));
  assert.equal(decide.body.suggestion.suggestion,"needs_manual_review");
  assert.equal(decide.body.local_readiness_unchanged,true);
  assert.equal(decide.body.insurance_coverage_decision,null);
  const translated=await request(endpoint,"POST",route+"/readiness-translate",{
    processing_consent:true,locale:"hi",expected_source_state_sha256:initial.body.readiness.source_state_sha256});
  assert.equal(translated.status,200,JSON.stringify(translated.body));
  assert.equal(translated.body.suggestion.quality,"UNVERIFIED_MODEL_TRANSLATION");
  assert.equal(fs.readFileSync(counter,"utf8").trim().split("\n").length,2);
  const after=await request(endpoint,"GET",route+"/readiness?locale=hinglish");
  assert.equal(after.body.readiness.status,initial.body.readiness.status);
  assert.equal(after.body.localization.locale,"hinglish");
  const img=Buffer.from("89504e470d0a1a0a0000000049454e44ae426082","hex");
  const uploaded=await request(endpoint,"POST",route+"/documents",{
    name:"fictional-bill.png",kind:"hospital_bill",mime_type:"image/png",data_base64:img.toString("base64")});
  assert.equal(uploaded.status,201);
  const casePath=path.join(temp,"cases",id+".json"),caseBody=JSON.parse(fs.readFileSync(casePath,"utf8"));
  const doc=caseBody.documents.find(x=>x.id===uploaded.body.id);
  doc.extraction={text:"Patient name: Test Citizen\nPhone 9876543210\nRoom rent 2200",model:"fictional"};
  fs.writeFileSync(casePath,JSON.stringify(caseBody));
  const screen=await request(endpoint,"GET",route+"/privacy-screen?document_id="+doc.id);
  assert.equal(screen.status,200,JSON.stringify(screen.body));
  assert.equal(screen.body.performed_locally,true);
  assert.equal(screen.body.no_external_processing,true);
  assert.equal(screen.body.detected,true);
  assert.ok(screen.body.span_count>=2);
  assert.equal(JSON.stringify(screen.body).includes("Test Citizen"),false);
  assert.equal(JSON.stringify(screen.body).includes("9876543210"),false);
  const invalid=await request(endpoint,"POST",route+"/readiness-decide",{
    processing_consent:true,expected_source_state_sha256:initial.body.readiness.source_state_sha256});
  assert.equal(invalid.status,409);
  assert.equal(fs.readFileSync(counter,"utf8").trim().split("\n").length,2);
 }finally{
  child.kill("SIGTERM");
  await new Promise(ok=>{if(child.exitCode!==null)return ok();child.once("exit",ok);setTimeout(ok,1500).unref();});
  fs.rmSync(temp,{recursive:true,force:true});
 }
});
