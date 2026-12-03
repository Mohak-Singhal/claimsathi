// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
// Truly follows the HTTP route through PDF raster page selection and the
// injected fake image OCR adapter. No SIE tokens or network inference.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const net=require("node:net");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const {PDFDocument}=require("pdf-lib");
async function port(){const listener=net.createServer();listener.listen(0,"127.0.0.1");
  await once(listener,"listening");const number=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));return number;}
async function post(base,route,data){const response=await fetch(base+route,{method:"POST",
  headers:{"content-type":"application/json"},body:JSON.stringify(data)});
  return {status:response.status,body:await response.json()};}

test("full four-page retry route sends only the last physical page, preserves primary, and bounds concurrent requests",
 {skip:process.env.CLAIMSATHI_OFFLINE==="1"},async()=>{
  const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"claimsathi-retry-full-route-"));
  const auditPath=path.join(dir,"fake-sie-dispatch.jsonl");
  const base="http://127.0.0.1:"+await port();
  const env={...process.env,AUTH_MODE:"local-demo",DATA_DIR:dir,
    PORT:base.split(":").at(-1),CLAIMSATHI_NATIVE_PDF_TEXT:"0",
    SIE_OCR_RETRY_MODEL:"synthetic-alternative-ocr",
    SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS:"1",
    CLAIMSATHI_PHASE56_FAKE_SIE_LOG:auditPath};
  delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
  const child=spawn(process.execPath,["--require","./tests/test-ocr-phase56-route-provider-stub.js","server.js"],
    {cwd:PROJECT_ROOT,env,stdio:["ignore","ignore","pipe"]});
  let stderr="";
  child.stderr.on("data",b=>{stderr+=String(b).slice(-800);});
  try {
    let ready=false;
    for(let i=0;i<100;i++){
      try{ready=(await fetch(base+"/api/health")).ok;if(ready)break;}catch{}
      await new Promise(resolve=>setTimeout(resolve,60));
    }
    assert.equal(ready,true,"source server starts: "+stderr);
    const claim=await post(base,"/api/claims",{locale:"en"});
    assert.equal(claim.status,201);
    const pdf=await PDFDocument.create();
    for(let i=1;i<=4;i++){
      const page=pdf.addPage([400,600]);
      page.drawText("SYNTHETIC FINANCIAL TEST PAGE "+i,{x:30,y:320,size:18});
    }
    const pdfBytes=Buffer.from(await pdf.save());
    const uploaded=await post(base,`/api/claims/${claim.body.id}/documents`,{
      name:"four-page-synthetic-bill.pdf",kind:"hospital_bill",
      mime_type:"application/pdf",data_base64:pdfBytes.toString("base64")});
    assert.equal(uploaded.status,201);
    const docId=uploaded.body.id;
    const initial=await post(base,`/api/claims/${claim.body.id}/sie-analyze`,{
      processing_consent:true,force_reprocess:true});
    assert.equal(initial.status,200,JSON.stringify(initial.body).slice(0,200));
    const before=await fetch(`${base}/api/claims/${claim.body.id}`).then(r=>r.json());
    const stored=before.documents.find(d=>d.id===docId);
    assert.equal(stored.extraction.model,"synthetic-primary-pdf");
    assert.equal(stored.extraction.ocr_json.document.page_count,4);
    assert.ok(stored.extraction.text.includes("Ward"));
    assert.ok(!stored.extraction.text.includes("GRAND TOTAL"));
    const endpoint=`/api/claims/${claim.body.id}/retry-ocr`;
    const [a,b]=await Promise.all([
      post(base,endpoint,{document_id:docId,processing_consent:true}),
      post(base,endpoint,{document_id:docId,processing_consent:true})
    ]);
    assert.deepEqual([a.status,b.status].sort(),[200,409],"global lease stops second simultaneous request");
    const accepted=[a,b].find(r=>r.status===200);
    assert.equal(accepted.body.retry.attempted,true,JSON.stringify(accepted.body));
    assert.equal(accepted.body.retry.strategy,"ALTERNATIVE_PAGE_OCR");
    assert.equal(accepted.body.primary_preserved,true);
    assert.equal(accepted.body.candidates.length,1);
    assert.equal(accepted.body.candidates[0].page,4);
    assert.equal(accepted.body.candidates[0].model,"synthetic-alternative-ocr");
    const audit=fs.readFileSync(auditPath,"utf8").trim().split("\n").map(JSON.parse);
    assert.equal(audit.length,1,"one potentially paid inference dispatch across concurrent requests");
    assert.equal(audit[0].model,"synthetic-alternative-ocr");
    assert.equal(audit[0].primary_model,"synthetic-primary-pdf");
    assert.equal(audit[0].format,"png");
    const latest=await fetch(`${base}/api/claims/${claim.body.id}`).then(r=>r.json());
    const saved=latest.documents.find(d=>d.id===docId);
    assert.equal(saved.sha256,uploaded.body.sha256);
    assert.equal(saved.extraction.text,stored.extraction.text);
    assert.equal(saved.extraction.model,"synthetic-primary-pdf");
    assert.equal(saved.ocr_retry_runs.length,1);
    assert.equal(saved.ocr_retry_runs[0].attempts.length,1);
    assert.equal(saved.ocr_retry_runs[0].attempts[0].page,4);
    assert.equal(saved.ocr_retry_runs[0].attempts[0].strategy,"ALTERNATIVE_PAGE_OCR");
    assert.equal(saved.retry_candidates[0].verification_status,"EXTRACTED_UNVERIFIED");
    assert.equal(saved.retry_candidates[0].text,"GRAND TOTAL 500.00");
    const again=await post(base,endpoint,{document_id:docId,processing_consent:true});
    assert.equal(again.status,200);
    assert.equal(again.body.retry.attempted,false);
    assert.equal(fs.readFileSync(auditPath,"utf8").trim().split("\n").length,1,
      "retry budget still enforced after concurrent request resolves");
  } catch(e) {
    e.message+="\nserver stderr: "+stderr;
    throw e;
  } finally {
    child.kill("SIGTERM");
    await new Promise(resolve=>setTimeout(resolve,200));
    if(child.exitCode===null)child.kill("SIGKILL");
    fs.rmSync(dir,{force:true,recursive:true});
  }
});
