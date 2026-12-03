// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const net=require("node:net"),{spawn}=require("node:child_process");
async function freePort(){
 const server=net.createServer();
 await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
 const port=server.address().port;
 await new Promise(ok=>server.close(ok));
 return port;
}
async function waitForServer(base,child){
 for(let i=0;i<240;i++){
  if(child.exitCode!==null)throw Error("server exited during startup");
  try{const res=await fetch(base+"/api/health",{signal:AbortSignal.timeout(500)});
    if(res.ok)return;}catch{}
  await new Promise(ok=>setTimeout(ok,75));
 }
 throw Error("test server not reachable");
}
async function call(base,method,route,body){
 const res=await fetch(base+route,{method,headers:{"content-type":"application/json"},
   ...(body!==undefined?{body:JSON.stringify(body)}:{})});
 return {code:res.status,data:await res.json()};
}
test("live synthetic case API preserves original OCR and blocks unreviewed visual warnings", {timeout:90000},async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-visual-api-"));
 const port=await freePort(),base="http://127.0.0.1:"+port;
 const counter=path.join(temp,"mock-inference-calls");
 const stub=[
 'const Module=require("node:module"),fs=require("node:fs");',
 'const load=Module._load;',
 'Module._load=function(request,parent,isMain){',
 ' if(request==="./src/sie-provider"&&parent?.filename?.endsWith("/server.js"))',
 '   return {createSIEProvider:()=>({',
 '     configured:true,models:{guard:"mock-guard"},',
 '     status:async()=>({configured:true,ready:true,mode:"mock-vision-only"}),',
 '     askImage:async(_bytes,mime,key)=>{',
 '       fs.appendFileSync(process.env.VISION_MOCK_COUNTER,"called\\n");',
 '       if(mime!=="image/png"||key!=="verification")throw Error("invalid visual question");',
 '       return {answer:JSON.stringify({page_edges:"cropped",text_unreadable:"yes",',
 '         table_cutoff:"yes",visible_final_total:"1300.00",notes:"Right bill edge cut off"}),',
 '         model:"mock/vision",estimated_credits:"0.010000"};',
 '     },',
 '     guard:async()=>({allowed:true,verdict:"safe",model:"mock-guard"}),',
 '     close:async()=>{}',
 '   })};',
 ' return load.apply(this,arguments);',
 '};',
 'require("./server.js");'
 ].join("\n");
 const child=spawn(process.execPath,["-e",stub],{
  cwd:PROJECT_ROOT,env:{...process.env,PORT:String(port),DATA_DIR:temp,
    SIE_IMAGE_QA_MODEL:"mock/vision",SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS:"0.5",
    VISION_MOCK_COUNTER:counter,CLAIMSATHI_SECURITY_MODE:"local-demo"},
  stdio:"ignore"
 });
 try{
  await waitForServer(base,child);
  const created=await call(base,"POST","/api/claims",{locale:"en"});
  assert.equal(created.code,201);
  const id=created.data.id;
  const img=Buffer.from("89504e470d0a1a0a0000000049454e44ae426082","hex");
  const uploaded=await call(base,"POST","/api/claims/"+id+"/documents",{
   name:"fictional-bill.png",kind:"hospital_bill",mime_type:"image/png",data_base64:img.toString("base64")});
  assert.equal(uploaded.code,201);
  const docId=uploaded.data.id;
  const claimFile=path.join(temp,"cases",id+".json");
  const claim=JSON.parse(fs.readFileSync(claimFile));
  const doc=claim.documents.find(d=>d.id===docId);
  doc.extraction={text:"SYNTHETIC FINAL TOTAL 1200.00",model:"mock-ocr"};
  doc.bill_review={source_sha256:doc.sha256,source_text_sha256:crypto.createHash("sha256").update(doc.extraction.text).digest("hex"),
    totals_paise:{grand_total:"120000"},items:[],status:"CLAIMANT_REVIEW_REQUIRED"};
  claim.status="READY_FOR_REVIEW";
  fs.writeFileSync(claimFile,JSON.stringify(claim));
  const route="/api/claims/"+id+"/sie-visual-bill";
  assert.equal((await call(base,"POST",route,{document_id:docId,processing_consent:false})).code,422);
  assert.equal(fs.existsSync(counter),false);
  const first=await call(base,"POST",route,{document_id:docId,processing_consent:true});
  assert.equal(first.code,200,JSON.stringify(first.data));
  assert.equal(first.data.comparison.status,"DISAGREEMENT_NEEDS_SOURCE_CHECK");
  assert.ok(first.data.warnings.includes("POSSIBLY_CROPPED_BILL"));
  assert.equal(first.data.coverage_decision,null);
  const cached=await call(base,"POST",route,{document_id:docId,processing_consent:true});
  assert.equal(cached.code,200);
  assert.equal(cached.data.cache_hit,true);
  assert.equal(fs.readFileSync(counter,"utf8").trim().split("\n").length,1);
  const read=await call(base,"GET","/api/claims/"+id);
  assert.equal(read.data.documents.find(d=>d.id===docId).visual_verification.source_sha256,doc.sha256);
  const approve="/api/claims/"+id+"/approval";
  const blocked=await call(base,"POST",approve,{confirmed:true});
  assert.equal(blocked.code,409);
  assert.equal(blocked.data.error.code,"VISUAL_BILL_REVIEW_REQUIRED");
  // A tampered source or changed OCR text cannot be acknowledged or resent.
  const originalFile=path.join(temp,"files",id,docId);
  fs.writeFileSync(originalFile,Buffer.concat([img,Buffer.from([0])]));
  assert.equal((await call(base,"POST",route,{document_id:docId,processing_consent:true,
    force_reprocess:true})).code,409);
  fs.writeFileSync(originalFile,img);
  const stale=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  stale.documents.find(d=>d.id===docId).extraction.text="CHANGED OCR TEXT";
  fs.writeFileSync(claimFile,JSON.stringify(stale));
  const ack="/api/claims/"+id+"/visual-bill-ack";
  assert.equal((await call(base,"POST",ack,{document_id:docId,acknowledged:true,
    source_sha256:doc.sha256,ocr_text_sha256:doc.bill_review.source_text_sha256})).code,409);
  const restored=JSON.parse(fs.readFileSync(claimFile,"utf8"));
  restored.documents.find(d=>d.id===docId).extraction.text="SYNTHETIC FINAL TOTAL 1200.00";
  fs.writeFileSync(claimFile,JSON.stringify(restored));
  assert.equal((await call(base,"POST",ack,{document_id:docId,acknowledged:false})).code,422);
  const reviewed=await call(base,"POST",ack,{document_id:docId,acknowledged:true,
    source_sha256:doc.sha256,ocr_text_sha256:doc.bill_review.source_text_sha256});
  assert.equal(reviewed.code,200);
  assert.equal(reviewed.data.human_review.status,"CLAIMANT_ACKNOWLEDGED_NOT_VERIFIED");
  const approved=await call(base,"POST",approve,{confirmed:true});
  assert.equal(approved.code,200);
  const after=await call(base,"GET","/api/claims/"+id);
  const verified=after.data.documents.find(d=>d.id===docId);
  assert.equal(verified.extraction.text,"SYNTHETIC FINAL TOTAL 1200.00");
  assert.equal(verified.bill_review.totals_paise.grand_total,"120000");
  assert.equal(verified.visual_verification.comparison.visual_suggested_total_paise,"130000");
 }finally{
  child.kill("SIGTERM");
  await new Promise(ok=>{if(child.exitCode!==null)return ok();child.once("exit",ok);setTimeout(ok,1000).unref();});
  fs.rmSync(temp,{recursive:true,force:true});
 }
});