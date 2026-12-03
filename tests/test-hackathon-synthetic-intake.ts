// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const net=require("node:net");
const path=require("node:path");
const {spawn}=require("node:child_process");
const {parseSyntheticTranscript,runSyntheticTranscript,benchmark}=
 require("../src/hackathon-synthetic-intake");
const root=PROJECT_ROOT;
const sample=JSON.parse(fs.readFileSync(path.join(root,
 "data/hackathon-fictional/synthetic-ocr-challenges.json"),"utf8"));
test("freshly authored 16-case synthetic set spans 3 layouts and independent holds",()=>{
 const b=benchmark();
 assert.equal(b.sample_count,16);
 assert.equal(b.passed,16);
 assert.equal(b.failed,0);
 assert.equal(b.fresh_paid_sie_calls,0);
 assert.equal(b.model_ocr_accuracy_measured,false);
 assert.ok(b.outcomes.some(x=>x.expected_status==="FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED"));
 assert.ok(b.outcomes.some(x=>x.expected_status==="CLARIFICATION_REQUIRED"));
 assert.ok(b.outcomes.some(x=>x.expected_status==="EXTRACTION_HOLD"));
 assert.equal(new Set(b.outcomes.map(x=>x.name)).size,16);
});
test("parses original unknown sample fields, never invents service quantities or date",()=>{
 for(const name of ["html-standard","pipe-comma","tab-devanagari"]){
  const s=sample.cases.find(x=>x.name===name);
  const parsed=parseSyntheticTranscript(s.ocr_text);
  assert.equal(parsed.synthetic_only,true);
  assert.equal(parsed.invoice_row_count,6);
  assert.equal(parsed.date,null);
  assert.ok(parsed.items.every(x=>x.quantity===1&&x.source_quantity_verified===false));
  assert.ok(parsed.items.every(x=>x.original_ocr_excerpt.length>10));
  assert.equal(parsed.hosted_sie_model_used,false);
 }
});
test("Hindi numerals and INR prefixes parse exact paise without inferring coverage",()=>{
 const r=runSyntheticTranscript({name:"tab-devanagari",locale:"hi"});
 assert.equal(r.invoice.items[0].amount_rupees,"1100.00");
 assert.equal(r.invoice.items[1].amount_rupees,"7800.00");
 assert.equal(r.state,"FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED");
 assert.equal(r.evaluation.insurer_approved_payable_paise,null);
 assert.equal(r.evaluation.illustrative_after_policy_paise,"1827000");
 assert.equal(r.outbound_claimant_message,null);
});
test("newly authored Indian comma amount grouping parses to exact integer amount",()=>{
 const parsed=parseSyntheticTranscript(sample.cases.find(c=>c.name==="pipe-amount-large").ocr_text);
 assert.equal(parsed.items[0].amount_rupees,"1200000.00");
 assert.equal(parsed.bill_total_rupees,"1200500.00");
});
test("unknown Hindi medical term requires human clarification",()=>{
 const r=runSyntheticTranscript({name:"pipe-hindi-unknown"});
 assert.equal(r.state,"CLARIFICATION_REQUIRED");
 assert.equal(r.evaluation.reason,"UNMATCHED_BILL_LINES");
 assert.equal(r.evaluation.illustrative_after_policy_paise,null);
});
test("repeated per-admission fictional category cap cannot be counted twice",()=>{
 const r=runSyntheticTranscript({name:"pipe-repeated-consult"});
 assert.equal(r.state,"CLARIFICATION_REQUIRED");
 assert.equal(r.evaluation.reason,"UNMATCHED_BILL_LINES");
 assert.equal(r.evaluation.rows.at(-2).status,"REQUIRES_CLARIFICATION");
 assert.equal(r.evaluation.illustrative_after_policy_paise,null);
});
test("unreconciled totals are never marked as a successful extraction",()=>{
 const r=runSyntheticTranscript({name:"tab-bad-total"});
 assert.equal(r.state,"EXTRACTION_HOLD");
 assert.equal(r.extraction_hold_reason,"INTAKE_INVOICE_TOTAL_CONFLICT");
 assert.equal(r.invoice,null);
 assert.equal(r.evaluation,null);
});
test("malformed, post-total, duplicate total and missing ref are explicit holds",()=>{
 const cases=[
 ["html-no-total","INTAKE_TOTAL_REQUIRED"],
 ["pipe-duplicate-total","INTAKE_DUPLICATE_GRAND_TOTAL"],
 ["html-post-total","INTAKE_ROWS_AFTER_GRAND_TOTAL"],
 ["html-no-ref","INTAKE_INVOICE_REF_MISSING"],
 ["html-script-injection","INTAKE_UNPARSEABLE_ROW"],
 ["tab-not-numeric","INTAKE_AMOUNT_AMBIGUOUS"],
 ["tab-negative","INTAKE_AMOUNT_AMBIGUOUS"]
 ];
 for(const [name,reason] of cases){
  const r=runSyntheticTranscript({name});
  assert.equal(r.state,"EXTRACTION_HOLD",name);
  assert.equal(r.extraction_hold_reason,reason,name);
  assert.equal(r.local_export_enabled,false);
  assert.equal(r.actual_insurer_payable_paise,null);
  assert.equal(r.new_hosted_sie_calls,0);
 }
});
test("external copied text is rejected unless explicitly fictional and has complete rows",()=>{
 for(const raw of [
  "# Hospital Bill\nBill ref REAL-2026-234\nPatient: REAL PERSON\nROOM 100000",
  "# FICTIONAL HOSPITAL BILL\nBill ref DUMMY-101\nROOM 2000",
  "# SYNTHETIC ITEMIZED BILL\nBill ref DUMMY-101\n<tr><td>ROOM</td><td>1.00</td></tr>",
  "<script>alert('fake source')</script> # SYNTHETIC ITEMIZED BILL",
 ]){
  assert.throws(()=>parseSyntheticTranscript(raw),/^Error: INTAKE_/);
 }
});
test("unknown case IDs cannot retrieve private files or arbitrary OCR data",()=>{
 for(const name of ["../../.env.local","cat","123","<script>","real-person-123"]){
  assert.throws(()=>runSyntheticTranscript({name}),
   /^Error: INTAKE_/);
 }
});
test("all three language modes rerun new inputs and keep outgoing messages null",()=>{
 for(const locale of ["en","hi","hinglish"]){
  for(const s of sample.cases){
   const result=runSyntheticTranscript({name:s.name,locale});
   assert.equal(result.outbound_claimant_message,null);
   assert.equal(result.outbound_insurer_message,null);
   assert.equal(result.financial_commitment,false);
   assert.equal(result.new_hosted_sie_calls,0);
  }
 }
});
async function port(){
 const s=net.createServer();
 await new Promise(ok=>s.listen(0,"127.0.0.1",ok));
 const v=s.address().port;
 await new Promise(ok=>s.close(ok));
 return v;
}
test("real HTTP lab lists the new 16 fictional cases and runs a hold without SIE",
 {timeout:30000},async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-stress-http-"));
 const p=await port();
 const env={...process.env,PORT:String(p),DATA_DIR:tmp,
  AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo"};
 for(const k of ["SIE_API_KEY","SIE_API_KEY_FILE","SIE_BASE_URL"])
  delete env[k];
 const child=spawn(process.execPath,["server.js"],{cwd:root,env,stdio:"ignore"});
 try{
  let ready=false;
  for(let i=0;i<90;i++){
   try{if((await fetch("http://127.0.0.1:"+p+"/api/health",
    {signal:AbortSignal.timeout(550)})).ok){ready=true;break;}}catch{}
   await new Promise(ok=>setTimeout(ok,90));
  }
  assert.equal(ready,true);
  const get=async url=>{
   const r=await fetch("http://127.0.0.1:"+p+url);
   return {status:r.status,json:await r.json()};
  };
  const overview=await get("/api/demo/intake/challenges");
  assert.equal(overview.status,200);
  assert.equal(overview.json.passed,16);
  assert.equal(overview.json.fresh_paid_sie_calls,0);
  const hindi=await get("/api/demo/intake/challenge?name=tab-devanagari&locale=hi");
  assert.equal(hindi.status,200);
  assert.equal(hindi.json.state,"FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED");
  assert.equal(hindi.json.new_hosted_sie_calls,0);
  const hold=await get("/api/demo/intake/challenge?name=tab-bad-total&locale=en");
  assert.equal(hold.status,200);
  assert.equal(hold.json.state,"EXTRACTION_HOLD");
  assert.equal(hold.json.actual_insurer_payable_paise,null);
  const invalid=await get("/api/demo/intake/challenge?name=..%2F..%2F.env.local");
  assert.equal(invalid.status,400);
 }finally{
  child.kill("SIGTERM");
  await Promise.race([new Promise(ok=>child.once("exit",ok)),
   new Promise(ok=>setTimeout(ok,1500))]);
  fs.rmSync(tmp,{recursive:true,force:true});
 }
});
