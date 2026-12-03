// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const ROOT = PROJECT_ROOT;
const FIXTURES = path.join(ROOT, "data/evals/m2");
const nap = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const server = net.createServer(); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
async function ready(base, child) {
  for (let i=0;i<100;i++) {
    if (child.exitCode !== null) throw Error("OFFLINE_APP_EXITED");
    try { const r=await fetch(base+"/api/health"); if(r.ok)return; } catch {}
    await nap(50);
  }
  throw Error("OFFLINE_APP_NOT_READY");
}
async function post(base, route, body) {
  const r=await fetch(base+route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  const data=await r.json(); if(!r.ok)throw Error("OFFLINE_ROUTE_FAILED:"+route+":"+(data.error?.code||r.status)); return data;
}
test("offline app extracts fictional Case 4/5 PDFs and holds recipient drafts without any SIE", async t => {
  const port=await freePort(), dataDir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-native-pdf-offline-"));
  const childEnv={...process.env, CLAIMSATHI_OFFLINE:"1", PORT:String(port), DATA_DIR:dataDir};
  delete childEnv.SIE_API_KEY; delete childEnv.SIE_API_KEY_FILE; delete childEnv.SIE_BASE_URL;
  const child=spawn(process.execPath,["server.js"],{cwd:ROOT,env:childEnv,stdio:"ignore"});
  t.after(async()=>{if(child.exitCode===null){child.kill("SIGTERM");await Promise.race([once(child,"exit"),nap(1500)]);}fs.rmSync(dataDir,{recursive:true,force:true});});
  const base=`http://127.0.0.1:${port}`; await ready(base,child);
  async function runCase(caseId, docs) {
    const claim=await post(base,"/api/claims",{locale:"en",intake_text:"Synthetic offline source recovery"});
    await post(base,"/api/privacy/consent",{claim_id:claim.id,purpose:"third_party_document_processing",consented:true,copy_version:"local-demo"});
    for(const [name,kind]of docs){const bytes=fs.readFileSync(path.join(FIXTURES,caseId,name));
      await post(base,`/api/claims/${claim.id}/documents`,{name,mime_type:"application/pdf",kind,data_base64:bytes.toString("base64")});}
    return post(base,`/api/claims/${claim.id}/sie-analyze`,{processing_consent:true,force_reprocess:true});
  }
  const duplicate=await runCase("case-04-duplicate-settlement",[["current-bill.pdf","hospital_bill"],["previous-settlement.pdf","prior_settlement"]]);
  assert.equal(duplicate.workflow_preview.rule_results.find(x=>x.rule_id==="DUPLICATE-HISTORY-EXACT-01")?.status,"hold");
  assert.ok(["duplicate_possible_hold","ON_HOLD"].includes(duplicate.workflow_preview.status));
  assert.equal(duplicate.workflow_preview.submission_allowed,false);
  assert.equal(duplicate.workflow_preview.submission_allowed,false);
  assert.ok(duplicate.documents.every(d=>d.models?.[0]==="native-pdftotext"));
  const partial=await runCase("case-05-partial-settlement",[["bill.pdf","hospital_bill"],["policy-schedule.pdf","policy_schedule"],["settlement-statement.pdf","settlement_statement"]]);
  assert.equal(partial.workflow_preview.extracted_record.total_bill_paise,"6400000");
  assert.equal(partial.workflow_preview.rule_results.find(x=>x.rule_id==="SETTLEMENT-RECONCILE-01")?.unexplained_paise,"600000");
  assert.equal(partial.workflow_preview.policy_decision,null);
  assert.equal(partial.workflow_preview.estimated_payable_paise,undefined);
  assert.equal(partial.workflow_preview.query_guard?.allowed,false);
  assert.ok(partial.documents.every(d=>d.models?.[0]==="native-pdftotext"));
  assert.equal(duplicate.inference_runs.some(r=>r.models?.some(m=>/docling|GLM-OCR|Qwen/i.test(m))),false);
  assert.equal(partial.inference_runs.some(r=>r.models?.some(m=>/docling|GLM-OCR|Qwen/i.test(m))),false);
});
