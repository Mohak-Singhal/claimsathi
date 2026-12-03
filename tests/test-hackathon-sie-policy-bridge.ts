// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const net=require("node:net");
const crypto=require("node:crypto");
const {spawn}=require("node:child_process");
const {
 recordedBridge,approveSyntheticExport,loadRecorded,
 buildFromSIEOutput,parseSIEOcr
}=require("../src/hackathon-sie-policy-bridge");
const digest=b=>crypto.createHash("sha256").update(b).digest("hex");
const samples=loadRecorded();
const policyBytes=fs.readFileSync(path.join(PROJECT_ROOT,
 "data/hackathon-fictional/sie-case2-policy.json"));
const policy=JSON.parse(policyBytes);
function build(text=samples.record.ocr_text,opts={}){
 return buildFromSIEOutput({
  ocrText:text,
  sourceBytes:samples.sourceBytes,
  sourceReference:"bill-photo.png",
  policy,policyBytes,
  receipt:{
   mode:"SYNTHETIC_TEST_PROVIDER_NOT_SIE",
   source_sha256:samples.record.source_sha256,
   ocr_sha256:digest(Buffer.from(text)),
   models:["synthetic-test-ocr-not-hosted"]
  },
  ...opts
 });
}
test("authentic historical hosted-SIE source and OCR bytes match exact pinned fingerprints",()=>{
 assert.equal(samples.record.synthetic_only,true);
 assert.equal(samples.record.evidence_mode,"RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE");
 assert.equal(digest(samples.sourceBytes),"9d5966002bb8ac08a797e26080c4f63dc49c4a5ecfe03c68a8fcc2a9d9f3c475");
 assert.equal(digest(Buffer.from(samples.record.ocr_text)),
  "69c28f07eaabed198937ea508e2311d1af3021494bc2dcd6932b65e5732092d8");
 assert.ok(samples.record.model_names.some(x=>x.includes("LightOnOCR")));
 assert.equal(samples.record.recorded_run_id,"run-2026-11-30T18-02-49-352Z");
});
test("old SIE OCR is freshly parsed to six typed line items without retyping",()=>{
 const parsed=parseSIEOcr(samples.record.ocr_text);
 assert.equal(parsed.items.length,6);
 assert.deepEqual(parsed.items.map(x=>x.description),
  ["RMO VIS CHG","OR / PROC","CONS FEE","LAB","ROOM","MEDS"]);
 assert.deepEqual(parsed.items.map(x=>x.amount_rupees),
  ["1200.00","8500.00","1500.00","3200.00","9600.00","4000.00"]);
 assert.equal(parsed.bill_total_rupees,"28000.00");
 assert.equal(parsed.source_invoice_reference,"AVH/O/26-77");
 assert.equal(parsed.invoice_date,null,"no invented invoice date");
 assert.ok(parsed.items.every(x=>x.source_quantity_verified===false),
  "aggregated SIE OCR rows must not become invented room nights");
});
test("historical hosted OCR -> exact local alias/clauses -> integer paise review",()=>{
 const r=recordedBridge("complete","hi");
 assert.equal(r.processing_mode,"RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE");
 assert.equal(r.sie_inference_triggered_by_this_request,false);
 assert.equal(r.sie_receipts.model_guard_for_new_message,"NOT_RUN");
 assert.equal(r.typed_invoice.bill_total_paise,"2800000");
 assert.equal(r.typed_invoice.invoice_date,null);
 assert.equal(r.typed_invoice.extracted_items.length,6);
 assert.equal(r.financial_rule_review.after_line_caps_and_exclusions_paise,"2290000");
 assert.equal(r.financial_rule_review.deductible_paise,"100000");
 assert.equal(r.financial_rule_review.after_deductible_paise,"2190000");
 assert.equal(r.financial_rule_review.illustrative_copay_paise,"219000");
 assert.equal(r.financial_rule_review.illustrative_after_policy_paise,"1971000");
 assert.deepEqual(r.financial_rule_review.rows.map(row=>row.illustrative_line_allowed_paise),
  ["100000","800000","140000","300000","600000","350000"]);
 assert.equal(r.financial_rule_review.rows[1].terminology.match_status,
  "EXACT_FICTIONAL_POLICY_ALIAS");
 assert.equal(r.financial_rule_review.rows[1].terminology.confidence_kind,
  "exact_policy_defined_alias_not_probability");
 assert.equal(r.financial_rule_review.rows[1].selected_fictional_clause.id,"FS2-PROC-02");
 assert.ok(r.financial_rule_review.rows.every(row=>
  row.ocr_source_excerpt && row.invoice_document_sha256===
   samples.record.source_sha256));
 assert.ok(r.financial_rule_review.rows.every(row=>
  row.selected_fictional_clause?.policy_document_sha256===
   r.evidence_sources[2].sha256));
 assert.equal(r.financial_rule_review.missing_fields.includes("invoice_date"),true);
 assert.equal(r.financial_rule_review.insurer_estimated_payable_paise,null);
 assert.equal(r.financial_rule_review.insurer_approved_payable_paise,null);
 assert.equal(r.ready_for_local_export,true);
 assert.equal(r.human_approval_required,true);
 assert.equal(r.external_submission_performed,false);
 assert.equal(r.financial_commitment_performed,false);
 assert.equal(r.messages.outgoing_claimant,null);
 assert.equal(r.messages.outgoing_insurer,null);
});
test("unknown OR / PROC abbreviation cannot inherit a policy clause by guesswork",()=>{
 const r=recordedBridge("without-alias","en");
 assert.equal(r.state,"CLARIFICATION_REQUIRED");
 assert.equal(r.financial_rule_review.reason,"UNMATCHED_BILL_LINES");
 assert.equal(r.financial_rule_review.rows[1].terminology.match_status,"ABSTAIN");
 assert.equal(r.financial_rule_review.rows[1].selected_fictional_clause,null);
 assert.equal(r.financial_rule_review.illustrative_after_policy_paise,null);
 assert.equal(r.ready_for_local_export,false);
 assert.equal(r.evidence_sources[2].reference,"derived-policy-without-alias.json");
});
test("duplicate settlement holds without declaring patient fraud",()=>{
 const r=recordedBridge("duplicate");
 assert.equal(r.financial_rule_review.reason,"DUPLICATE_SETTLEMENT_POSSIBLE");
 assert.equal(r.financial_rule_review.illustrative_after_policy_paise,null);
 assert.equal(r.evidence_sources.length,4);
 assert.equal(r.evidence_sources[3].kind,"fictional_prior_settlement");
 assert.equal(r.evidence_sources[3].reference,"sie-case2-prior-settlement.json");
 assert.equal(r.evidence_sources[3].sha256,
  digest(fs.readFileSync(path.join(PROJECT_ROOT,
   "data/hackathon-fictional/sie-case2-prior-settlement.json"))));
 assert.equal(r.messages.outgoing_claimant,null);
 assert.equal(r.ready_for_local_export,false);
});
test("missing version or terms blocks without any invented coverage",()=>{
 const r=recordedBridge("unverified-policy");
 assert.equal(r.state,"CLARIFICATION_REQUIRED");
 assert.equal(r.financial_rule_review.reason,"POLICY_VERSION_UNVERIFIED");
 assert.equal(r.financial_rule_review.rows.length,0);
 assert.equal(r.financial_rule_review.insurer_estimated_payable_paise,null);
 assert.equal(r.ready_for_local_export,false);
});
test("only explicit human action can acknowledge local synthetic JSON export",()=>{
 const r=recordedBridge("complete","hi");
 const options={variant:"complete",locale:"hi",
  expected_review_digest_sha256:r.review_digest_sha256,
  confirmed:true,reviewer_alias:"Demo Reviewer"};
 assert.throws(()=>approveSyntheticExport({...options,confirmed:false}),
  /BRIDGE_EXPLICIT_HUMAN_CONFIRMATION_REQUIRED/);
 assert.throws(()=>approveSyntheticExport({...options,reviewer_alias:"<script>"}),
  /BRIDGE_SYNTHETIC_REVIEWER_ALIAS_INVALID/);
 assert.throws(()=>approveSyntheticExport({...options,expected_review_digest_sha256:"0".repeat(64)}),
  /BRIDGE_SOURCE_OR_REVIEW_STATE_STALE/);
 assert.throws(()=>approveSyntheticExport({...options,locale:"en"}),
  /BRIDGE_SOURCE_OR_REVIEW_STATE_STALE/);
 const approved=approveSyntheticExport(options);
 assert.equal(approved.local_package_approval_status,
  "SYNTHETIC_REVIEWER_ACKNOWLEDGED_FOR_LOCAL_EXPORT");
 assert.equal(approved.local_export_only,true);
 assert.equal(approved.local_reviewer_alias,"Demo Reviewer");
 assert.equal(approved.guard.claimant,"NOT_RUN_NO_EXTERNAL_MESSAGE");
 assert.equal(approved.external_submission_performed,false);
 assert.equal(approved.financial_commitment_performed,false);
 assert.equal(approved.messages.outgoing_claimant,null);
 assert.equal(approved.messages.outgoing_insurer,null);
});
test("a human click can never approve an unresolved case",()=>{
 const r=recordedBridge("without-alias");
 assert.throws(()=>approveSyntheticExport({
  variant:"without-alias",locale:"en",confirmed:true,
  reviewer_alias:"Demo Reviewer",expected_review_digest_sha256:r.review_digest_sha256
 }),/BRIDGE_CLARIFICATION_REQUIRED_NO_EXPORT/);
});
test("OCR table corruption and mismatched totals fail closed",()=>{
 assert.throws(()=>parseSIEOcr(samples.record.ocr_text.replace(
  "28,000.00","29,000.00")),/BRIDGE_OCR_BILL_TOTAL_MISMATCH/);
 assert.throws(()=>parseSIEOcr(samples.record.ocr_text.replace(
  "<td>RMO VIS CHG</td>","<td>fake<script>RMO</script></td>")),
  /BRIDGE_OCR_ROW_PARSE_INCOMPLETE/);
 assert.throws(()=>parseSIEOcr("SYNTHETIC BILL: 28000"),
  /BRIDGE_OCR_TEXT_NOT_SYNTHETIC/);
});
test("OCR receipt and original image must match bytes, not labels",()=>{
 assert.throws(()=>build(samples.record.ocr_text,{
  sourceBytes:Buffer.from(samples.sourceBytes.map((byte,i)=>i===100?byte^1:byte))}),
  /BRIDGE_SOURCE_RECEIPT_HASH_MISMATCH/);
 assert.throws(()=>build(samples.record.ocr_text,{
  receipt:{
   mode:"SYNTHETIC_TEST_PROVIDER_NOT_SIE",
   source_sha256:samples.record.source_sha256,
   ocr_sha256:"f".repeat(64)
  }}),/BRIDGE_OCR_RECEIPT_HASH_MISMATCH/);
 assert.throws(()=>build(samples.record.ocr_text,{
  policyBytes:Buffer.from("{}")}),/BRIDGE_POLICY_BYTES_NOT_CANONICAL/);
});
test("fabricated hosted receipt cannot impersonate a paid current SIE run",()=>{
 assert.throws(()=>build(samples.record.ocr_text,{
  receipt:{
   mode:"AUTHORIZED_HOSTED_SIE_WITH_ACTUAL_PROVIDER_RECEIPT",
   source_sha256:samples.record.source_sha256,
   ocr_sha256:samples.record.ocr_text_sha256
  }}),/BRIDGE_ACTUAL_HOSTED_PROVIDER_RECEIPT_REQUIRED/);
 const mock=build();
 assert.equal(mock.sie_inference_triggered_by_this_request,false);
 assert.equal(mock.processing_mode,"SYNTHETIC_TEST_PROVIDER_NOT_SIE");
});
test("none of the four scenarios authorizes a payment or emits a message",()=>{
 for(const v of ["complete","without-alias","duplicate","unverified-policy"]){
  for(const locale of ["en","hi","hinglish"]){
   const r=recordedBridge(v,locale);
   assert.equal(r.financial_commitment_performed,false);
   assert.equal(r.external_submission_performed,false);
   assert.equal(r.messages.outgoing_claimant,null);
   assert.equal(r.messages.outgoing_insurer,null);
   assert.equal(r.insurer_coverage_decision,null);
   assert.equal(r.insurer_payable_paise,null);
  }
 }
});
async function getPort(){
 const server=net.createServer();
 await new Promise((ok,no)=>server.once("error",no).listen(0,"127.0.0.1",ok));
 const port=server.address().port;
 await new Promise(ok=>server.close(ok));
 return port;
}
test("real HTTP routes verify source image, execute all four cases and human-approve only local export",
 {timeout:35000},async()=>{
 const temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),
  "claimsathi-sie-policy-bridge-test-"));
 const p=await getPort(),url="http://127.0.0.1:"+p;
 const env={...process.env,PORT:String(p),DATA_DIR:temp,
  AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo"};
 for(const k of ["SIE_API_KEY","SIE_API_KEY_FILE","SIE_BASE_URL"])delete env[k];
 const child=spawn(process.execPath,["server.js"],{cwd:PROJECT_ROOT,env,stdio:"ignore"});
 const json=async(method,route,data)=>{
  const res=await fetch(url+route,{method,headers:{"content-type":"application/json"},
   ...(data?{body:JSON.stringify(data)}:{})});
  return {status:res.status,body:await res.json()};
 };
 try{
  let ready=false;
  for(let i=0;i<100;i++){
   try{
    const r=await fetch(url+"/api/health",{signal:AbortSignal.timeout(500)});
    if(r.ok){ready=true;break;}
   }catch{}
   await new Promise(ok=>setTimeout(ok,80));
  }
  assert.ok(ready);
  const image=await fetch(url+"/api/demo/sie-policy-bridge/source-image");
  assert.equal(image.status,200);
  assert.equal(image.headers.get("content-type"),"image/png");
  assert.equal(digest(Buffer.from(await image.arrayBuffer())),samples.record.source_sha256);
  for(const [variant,expect] of [
   ["complete","FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED"],
   ["without-alias","CLARIFICATION_REQUIRED"],
   ["duplicate","CLARIFICATION_REQUIRED"],
   ["unverified-policy","CLARIFICATION_REQUIRED"]]){
    const response=await json("GET","/api/demo/sie-policy-bridge?variant="+variant+"&locale=hi");
    assert.equal(response.status,200);
    assert.equal(response.body.state,expect);
    assert.equal(response.body.sie_inference_triggered_by_this_request,false);
    assert.equal(response.body.messages.outgoing_claimant,null);
  }
  const prepared=(await json("GET","/api/demo/sie-policy-bridge?variant=complete&locale=en")).body;
  const approvePath="/api/demo/sie-policy-bridge/approve";
  const base={variant:"complete",locale:"en",
   expected_review_digest_sha256:prepared.review_digest_sha256,
   reviewer_alias:"Synthetic Judge"};
  assert.equal((await json("POST",approvePath,{...base,confirmed:false})).status,409);
  assert.equal((await json("POST",approvePath,{...base,confirmed:true,
   expected_review_digest_sha256:"1".repeat(64)})).status,409);
  const hold=(await json("GET","/api/demo/sie-policy-bridge?variant=without-alias&locale=en")).body;
  assert.equal((await json("POST",approvePath,{
   variant:"without-alias",locale:"en",
   expected_review_digest_sha256:hold.review_digest_sha256,
   reviewer_alias:"Synthetic Judge",confirmed:true})).status,409);
  const final=await json("POST",approvePath,{...base,confirmed:true});
  assert.equal(final.status,200);
  assert.equal(final.body.local_package_approval_status,
   "SYNTHETIC_REVIEWER_ACKNOWLEDGED_FOR_LOCAL_EXPORT");
  assert.equal(final.body.messages.outgoing_claimant,null);
  assert.equal(final.body.external_submission_performed,false);
  assert.equal((await json("GET","/api/demo/sie-policy-bridge?variant=bad")).status,400);
  assert.equal((await json("GET","/api/demo/sie-policy-bridge?locale=es")).status,400);
 }finally{
  child.kill("SIGTERM");
  await new Promise(ok=>{
   if(child.exitCode!==null)return ok();
   child.once("exit",ok);
   setTimeout(ok,1000).unref();
  });
  fs.rmSync(temp,{recursive:true,force:true});
 }
});
