// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const crypto=require("node:crypto");
const fs=require("node:fs");
const net=require("node:net");
const os=require("node:os");
const path=require("node:path");
const {prepareReview,approveReview}=require("../src/hackathon-review-workflow");
const {recordedBridge,loadRecorded}=require("../src/hackathon-sie-policy-bridge");
const {evaluateFictionalPolicy}=require("../src/fictional-policy-demo");
const root=PROJECT_ROOT;
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const correction=(extra={})=>({
 kind:"category",line_id:"OCR-2",category:"fictional_operating_procedures",
 clause_id:"FS2-PROC-02",reviewer_alias:"Synthetic Reviewer",
 evidence_note:"The reviewer confirmed this solely under the fictional sample policy.",
 ...extra
});
test("human review resolves an ambiguous abbreviation without rewriting historical SIE OCR",()=>{
 const before=loadRecorded();
 const r=prepareReview({variant:"without-alias",locale:"hi",
  corrections:[correction()]});
 assert.equal(r.synthetic_only,true);
 assert.equal(r.original_invoice_image_sha256,before.record.source_sha256);
 assert.equal(r.original_recorded_ocr_sha256,before.record.ocr_text_sha256);
 assert.equal(r.original_package_review_digest_sha256,
  recordedBridge("without-alias","hi").review_digest_sha256);
 assert.equal(r.evaluated_fictional_policy.illustrative_after_policy_paise,"1971000");
 assert.equal(r.evaluated_fictional_policy.rows[1].terminology.match_status,
  "REVIEWER_CONFIRMED_FICTIONAL_ALIAS");
 assert.equal(r.evaluated_fictional_policy.rows[1].terminology.confidence_kind,
  "human_attested_fictional_mapping_not_model_probability");
 assert.equal(r.evaluated_fictional_policy.rows[1].terminology
  .reviewer_attestation.status,"HUMAN_ATTESTATION_NOT_SOURCE_PROOF");
 assert.equal(r.evaluated_fictional_policy.rows[1].selected_fictional_clause.id,"FS2-PROC-02");
 assert.equal(r.ready_for_local_export,true);
 assert.equal(r.new_hosted_sie_calls,0);
 assert.equal(r.new_sie_guards,0);
 assert.equal(r.outgoing_messages.claimant,null);
 assert.equal(r.insurer_payable_paise,null);
 assert.equal(loadRecorded().record.ocr_text,before.record.ocr_text);
});
test("no corrections means ambiguous alias stays held",()=>{
 const r=prepareReview({variant:"without-alias",corrections:[]});
 assert.equal(r.ready_for_local_export,false);
 assert.equal(r.evaluated_fictional_policy.reason,"UNMATCHED_BILL_LINES");
 assert.equal(r.evaluated_fictional_policy.illustrative_after_policy_paise,null);
});
test("human revision requires another explicit independent digest acknowledgement",()=>{
 const options={variant:"without-alias",locale:"en",corrections:[correction()]};
 const r=prepareReview(options);
 assert.throws(()=>approveReview({...options,
  confirmed:false,reviewer_alias:"Approval Reviewer",
  expected_revision_digest_sha256:r.revision_digest_sha256}),
  /REVIEW_EXPLICIT_CONFIRMATION_REQUIRED/);
 assert.throws(()=>approveReview({...options,
  confirmed:true,reviewer_alias:"Approval Reviewer",
  expected_revision_digest_sha256:"f".repeat(64)}),
  /REVIEW_STALE_OR_MISMATCHED_REVISION/);
 const exported=approveReview({...options,
  confirmed:true,reviewer_alias:"Approval Reviewer",
  expected_revision_digest_sha256:r.revision_digest_sha256});
 assert.equal(exported.local_export_only,true);
 assert.equal(exported.local_package_approval_status,
  "SYNTHETIC_CORRECTED_REVIEW_ACKNOWLEDGED_FOR_LOCAL_EXPORT");
 assert.equal(exported.external_submission_performed,false);
 assert.equal(exported.financial_commitment_performed,false);
 assert.deepEqual(exported.outgoing_messages,{claimant:null,insurer:null});
});
test("changing a note, reviewer, variant or language invalidates the review digest",()=>{
 const original={variant:"without-alias",locale:"en",corrections:[correction()]};
 const d=prepareReview(original).revision_digest_sha256;
 for(const options of [
  {...original,locale:"hi"},
  {...original,corrections:[correction({reviewer_alias:"Another Reviewer"})]},
  {...original,corrections:[correction({evidence_note:"Second human checked only fictional sample source wording and clause."})]},
  {...original,corrections:[]}
 ])assert.notEqual(prepareReview(options).revision_digest_sha256,d);
});
test("a forged category must map to an existing exact fictional clause",()=>{
 for(const c of [
  correction({category:"nonexistent_medical_coverage"}),
  correction({clause_id:"FS2-MED-06"}),
  correction({clause_id:"INSURER_APPROVED_COVERAGE"}),
  correction({reviewer_alias:"<script>alert(1)</script>"}),
  correction({evidence_note:"trust me"}),
  correction({line_id:"OCR-22"}),
  correction({line_id:"../../.env.local"}),
  correction({kind:"allow"}),
  {...correction(),extra:"ignore"}]){
  assert.throws(()=>prepareReview({variant:"without-alias",corrections:[c]}),
   /^Error: REVIEW_/);
 }
});
test("existing exact fictional policy alias cannot be overwritten with reviewer fiction",()=>{
 assert.throws(()=>prepareReview({variant:"complete",
  corrections:[correction()]}),/REVIEW_CANNOT_OVERRIDE_VERIFIED_POLICY_ALIAS/);
});
test("changed OCR amount can be previewed, but cannot be financially approved",()=>{
 const edits=[{kind:"amount",line_id:"OCR-2",amount_rupees:"8400.00",
  reviewer_alias:"Synthetic Reviewer",
  evidence_note:"This is a proposed correction and has no second source document yet."}];
 const options={variant:"complete",locale:"en",corrections:edits};
 const r=prepareReview(options);
 assert.equal(r.original_ocr_amount_total_paise,"2800000");
 assert.equal(r.evaluated_fictional_policy.illustrative_after_policy_paise,null);
 assert.equal(r.evaluated_fictional_policy.reason,
  "REVIEWED_AMOUNT_REQUIRES_INDEPENDENT_SOURCE_EVIDENCE");
 assert.equal(r.ready_for_local_export,false);
 assert.equal(r.independently_verified_amount_correction,false);
 assert.throws(()=>approveReview({...options,confirmed:true,
  reviewer_alias:"Synthetic Reviewer",
  expected_revision_digest_sha256:r.revision_digest_sha256}),
  /REVIEW_UNRESOLVED_CORRECTIONS_CANNOT_EXPORT/);
});
test("duplicate, missing policy version and unverified amount cannot be bypassed with attestation",()=>{
 for(const v of ["duplicate","unverified-policy"]){
  const options={variant:v,corrections:[]};
  const r=prepareReview(options);
  assert.equal(r.ready_for_local_export,false);
  assert.equal(r.evaluated_fictional_policy.illustrative_after_policy_paise,null);
  assert.throws(()=>approveReview({...options,confirmed:true,
   reviewer_alias:"Synthetic Reviewer",
   expected_revision_digest_sha256:r.revision_digest_sha256}),
   /REVIEW_UNRESOLVED_CORRECTIONS_CANNOT_EXPORT/);
 }
});
test("duplicate line correction, unsupported amounts and unbounded correction count fail closed",()=>{
 const c=correction();
 assert.throws(()=>prepareReview({corrections:[c,c]}),
  /REVIEW_CORRECTION_INVALID_LINE/);
 assert.throws(()=>prepareReview({corrections:[c,...Array(7).fill(c)]}),
  /REVIEW_CORRECTIONS_TOO_MANY/);
 for(const amount of ["-1.00","1e5","1.2","280000000000000.00","8500.00",
  "<script>","Infinity","8400,00"]){
  const edit={kind:"amount",line_id:"OCR-2",amount_rupees:amount,
   reviewer_alias:"Synthetic Reviewer",
   evidence_note:"A proposal only, not independently verified source evidence."};
  assert.throws(()=>prepareReview({corrections:[edit]}),/REVIEW_AMOUNT_CORRECTION_INVALID/);
 }
});
test("per-unit fictional cap holds when OCR aggregation lacks verified unit count",()=>{
 const policy=JSON.parse(fs.readFileSync(path.join(root,
  "data/hackathon-fictional/sie-case2-policy.json"),"utf8"));
 const invoice=JSON.parse(fs.readFileSync(path.join(root,
  "data/hackathon-fictional/invoice.json"),"utf8"));
 const room=policy.clauses.find(c=>c.category==="room_accommodation");
 room.rule="cap_per_unit";room.cap_rupees="3000.00";
 const item=invoice.items[0];item.description="ROOM";
 item.source_quantity_verified=false;
 invoice.items=invoice.items.slice(0,1);
 invoice.bill_total_rupees=item.amount_rupees;
 invoice.invoice_id="FS-INV-2026-ROOMTEST";
 const result=evaluateFictionalPolicy({
  policy,invoice,
  policySource:{reference:"fictional-policy.json",sha256:"1".repeat(64)},
  invoiceSource:{reference:"fictional-invoice.json",sha256:"2".repeat(64)}
 });
 assert.equal(result.status,"CLARIFICATION_REQUIRED");
 assert.equal(result.reason,"UNMATCHED_BILL_LINES");
 assert.equal(result.rows[0].selected_fictional_clause,null);
});
async function unusedPort(){
 const s=net.createServer();await new Promise(resolve=>s.listen(0,"127.0.0.1",resolve));
 const port=s.address().port;await new Promise(resolve=>s.close(resolve));return port;
}
test("review API runs on a real local server and only allows corrected synthetic export",
 {timeout:30000},async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-review-http-"));
 const port=await unusedPort();
 const env={...process.env,PORT:String(port),DATA_DIR:dir,
  AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo"};
 for(const k of ["SIE_API_KEY","SIE_API_KEY_FILE","SIE_BASE_URL"])
  delete env[k];
 const server=spawn(process.execPath,["server.js"],{
  cwd:root,env,stdio:"ignore"
 });
 try{
  let ready=false;
  for(let i=0;i<90;i++){
   try{
    if((await fetch("http://127.0.0.1:"+port+"/api/health",
     {signal:AbortSignal.timeout(600)})).ok){ready=true;break;}
   }catch{}
   await new Promise(r=>setTimeout(r,90));
  }
  assert.equal(ready,true);
  const post=async(endpoint,body)=>{
   const res=await fetch("http://127.0.0.1:"+port+endpoint,{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify(body)
   });return {status:res.status,data:await res.json()};
  };
  const review={variant:"without-alias",locale:"en",corrections:[correction()]};
  const preview=await post("/api/demo/reviewer/preview",review);
  assert.equal(preview.status,200);
  assert.equal(preview.data.ready_for_local_export,true);
  assert.equal(preview.data.evaluated_fictional_policy.illustrative_after_policy_paise,
   "1971000");
  const denied=await post("/api/demo/reviewer/approve",{
   ...review,confirmed:false,
   reviewer_alias:"Synthetic Judge",
   expected_revision_digest_sha256:preview.data.revision_digest_sha256
  });
  assert.equal(denied.status,409);
  const approved=await post("/api/demo/reviewer/approve",{
   ...review,confirmed:true,
   reviewer_alias:"Synthetic Judge",
   expected_revision_digest_sha256:preview.data.revision_digest_sha256
  });
  assert.equal(approved.status,200);
  assert.equal(approved.data.local_export_only,true);
  assert.equal(approved.data.outgoing_messages.claimant,null);
  const bad=await post("/api/demo/reviewer/preview",{
   ...review,corrections:[correction({clause_id:"BAD"})]});
  assert.equal(bad.status,422);
  const money=await post("/api/demo/reviewer/preview",{
   variant:"complete",corrections:[{
    kind:"amount",line_id:"OCR-2",amount_rupees:"8400.00",
    reviewer_alias:"Synthetic Judge",
    evidence_note:"No second source has yet been independently verified for this amount."
   }]});
  assert.equal(money.status,200);
  assert.equal(money.data.ready_for_local_export,false);
  const blocked=await post("/api/demo/reviewer/approve",{
   variant:"complete",corrections:[{
    kind:"amount",line_id:"OCR-2",amount_rupees:"8400.00",
    reviewer_alias:"Synthetic Judge",
    evidence_note:"No second source has yet been independently verified for this amount."
   }],
   confirmed:true,reviewer_alias:"Synthetic Judge",
   expected_revision_digest_sha256:money.data.revision_digest_sha256
  });
  assert.equal(blocked.status,409);
 }finally{
  server.kill("SIGTERM");
  await Promise.race([new Promise(resolve=>server.once("exit",resolve)),
   new Promise(resolve=>setTimeout(resolve,1400))]);
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
