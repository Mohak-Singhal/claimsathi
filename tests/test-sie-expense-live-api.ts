// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const net=require("node:net"),{spawn}=require("node:child_process");
async function freePort(){
 const srv=net.createServer();
 await new Promise((resolve,reject)=>srv.once("error",reject).listen(0,"127.0.0.1",resolve));
 const port=srv.address().port;
 await new Promise(resolve=>srv.close(resolve));return port;
}
async function waitFor(base,child){
 for(let i=0;i<240;i++){
  if(child.exitCode!==null)throw Error("TEST_SERVER_EXITED");
  try{const r=await fetch(base+"/api/health",{signal:AbortSignal.timeout(500)});if(r.ok)return;}catch{}
  await new Promise(resolve=>setTimeout(resolve,75));
 }throw Error("TEST_SERVER_UNAVAILABLE");
}
async function api(base,method,url,payload){
 const r=await fetch(base+url,{method,headers:{"content-type":"application/json"},
  ...(payload===undefined?{}:{body:JSON.stringify(payload)})});
 return {status:r.status,data:await r.json()};
}
test("synthetic OCR row receives a bounded source-linked SIE suggestion with no automatic edits",{
 timeout:90000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-expense-model-"));
 const port=await freePort(),base="http://127.0.0.1:"+port,counter=path.join(dir,"inference-count.txt");
 const stub=[
  'const Module=require("node:module"),fs=require("node:fs");',
  'const original=Module._load;',
  'Module._load=function(request,parent,isMain){',
  'if(request==="./src/sie-provider"&&parent?.filename?.endsWith("/server.js"))',
  'return {createSIEProvider:()=>({',
  'configured:true,models:{guard:"mock-guard"},',
  'status:async()=>({configured:true,ready:true,mode:"synthetic-no-remote-call"}),',
  'classifyExpenseRow:async description=>{',
  'if(description!=="Room rent")throw Error("UNEXPECTED_ROW");',
  'fs.appendFileSync(process.env.EXPENSE_MOCK_COUNTER,"x");',
  'return {model:"mock/glass",estimated_credits:"0.020000",',
  'result:{classifications:[{label:"ICU / critical care",score:0.8},',
  '{label:"Room & accommodation",score:0.5}]}};',
  '},',
  'guard:async()=>({allowed:true,verdict:"safe",model:"mock-guard"}),',
  'close:async()=>{}})};',
  'return original.apply(this,arguments);};',
  'require("./server.js");'
 ].join("\n");
 const child=spawn(process.execPath,["-e",stub],{cwd:PROJECT_ROOT,
  env:{...process.env,PORT:String(port),DATA_DIR:dir,CLAIMSATHI_SECURITY_MODE:"local-demo",
   EXPENSE_MOCK_COUNTER:counter,SIE_EXPENSE_CLASSIFY_MODEL:"mock/glass",
   SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS:"25"},
  stdio:"ignore"});
 try{
  await waitFor(base,child);
  const create=await api(base,"POST","/api/claims",{locale:"en"});
  assert.equal(create.status,201);
  const id=create.data.id,img=Buffer.from("89504e470d0a1a0a0000000049454e44ae426082","hex");
  const upload=await api(base,"POST","/api/claims/"+id+"/documents",{
   name:"fictional-hospital-bill.png",kind:"hospital_bill",
   mime_type:"image/png",data_base64:img.toString("base64")});
  assert.equal(upload.status,201);
  const docId=upload.data.id,casePath=path.join(dir,"cases",id+".json");
  const claim=JSON.parse(fs.readFileSync(casePath,"utf8"));
  const doc=claim.documents.find(d=>d.id===docId);
  doc.extraction={text:"ROOM RENT 1200.00",model:"synthetic-ocr"};
  const hash=crypto.createHash("sha256").update(doc.extraction.text).digest("hex");
  doc.bill_review={source_sha256:doc.sha256,source_text_sha256:hash,review_revision:0,
   items:[{id:"row-1",source:{document_sha256:doc.sha256,page:1,quote:"ROOM RENT 1200.00"},
    extracted:{description:"Room rent",reported_total_paise:"120000"}}],status:"CLAIMANT_REVIEW_REQUIRED"};
  claim.status="READY_FOR_REVIEW";
  fs.writeFileSync(casePath,JSON.stringify(claim));
  const route="/api/claims/"+id+"/sie-expense-classify";
  assert.equal((await api(base,"POST",route,{document_id:docId,item_id:"row-1",processing_consent:false})).status,422);
  assert.equal(fs.existsSync(counter),false);
  const first=await api(base,"POST",route,{document_id:docId,item_id:"row-1",processing_consent:true});
  assert.equal(first.status,200,JSON.stringify(first.data));
  assert.equal(first.data.status,"MODEL_BASELINE_DISAGREEMENT");
  assert.equal(first.data.baseline.category_id,"room_accommodation");
  assert.equal(first.data.model_candidate_category_id,"icu_charges");
  assert.equal(first.data.estimated_payable_paise,null);
  const reused=await api(base,"POST",route,{document_id:docId,item_id:"row-1",processing_consent:true});
  assert.equal(reused.status,200);assert.equal(reused.data.cache_hit,true);
  assert.equal(fs.readFileSync(counter,"utf8"),"x");
  const restored=await api(base,"GET","/api/claims/"+id);
  const row=restored.data.documents.find(x=>x.id===docId);
  assert.equal(row.bill_review.items[0].extracted.description,"Room rent");
  assert.equal(row.bill_review.items[0].extracted.reported_total_paise,"120000");
  assert.equal(row.expense_classifications["row-1"].source_sha256,doc.sha256);
  // Corrupting the underlying source never reuses a classifier cache.
  const sourcePath=path.join(dir,"files",id,docId);
  fs.writeFileSync(sourcePath,Buffer.concat([img,Buffer.from([0])]));
  const tampered=await api(base,"POST",route,{document_id:docId,item_id:"row-1",processing_consent:true});
  assert.equal(tampered.status,409);
  fs.writeFileSync(sourcePath,img);
  const after=JSON.parse(fs.readFileSync(casePath,"utf8"));
  after.documents.find(d=>d.id===docId).extraction.text="REVISED OCR";
  fs.writeFileSync(casePath,JSON.stringify(after));
  const stale=await api(base,"POST",route,{document_id:docId,item_id:"row-1",processing_consent:true});
  assert.equal(stale.status,409);
  assert.equal(stale.data.error.code,"EXPENSE_OCR_REVIEW_STALE");
  assert.equal(fs.readFileSync(counter,"utf8"),"x");
 }finally{
  child.kill("SIGTERM");
  await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once("exit",resolve);setTimeout(resolve,1500).unref();});
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
