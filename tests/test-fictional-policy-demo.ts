// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const net=require("node:net");
const {evaluateFictionalPolicy,localDemo}=require("../src/fictional-policy-demo");
const {normalizeExpensePhrase}=require("../src/workflow-evaluator");
const {selectExpenseTerm}=require("../src/expense-selection");

const root=PROJECT_ROOT;
const policy=JSON.parse(fs.readFileSync(path.join(root,"data/hackathon-fictional/policy.json")));
const invoice=JSON.parse(fs.readFileSync(path.join(root,"data/hackathon-fictional/invoice.json")));
function evaluate(p=policy,i=invoice,prior=[]){
 return evaluateFictionalPolicy({policy:p,invoice:i,
  policySource:{reference:"policy.json",sha256:"a".repeat(64)},
  invoiceSource:{reference:"invoice.json",sha256:"b".repeat(64)},
  priorSettlements:prior,locale:"hi"});
}
test("fictional policy does complete line-by-line exact-paise arithmetic with 7 clauses",()=>{
 const out=localDemo("complete","hi");
 assert.equal(out.status,"FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED");
 assert.equal(out.rows.length,5);
 assert.equal(out.billed_total_paise,"2460000");
 assert.equal(out.after_line_caps_and_exclusions_paise,"1960000");
 assert.equal(out.deductible_paise,"100000");
 assert.equal(out.after_deductible_paise,"1860000");
 assert.equal(out.illustrative_copay_paise,"186000");
 assert.equal(out.illustrative_after_policy_paise,"1674000");
 assert.deepEqual(out.rows.map(r=>r.illustrative_line_allowed_paise),
  ["600000","350000","420000","590000","0"]);
 assert.deepEqual(out.rows.map(r=>r.selected_fictional_clause.id),
  ["FS-ROOM-01","FS-DOCTOR-02","FS-LAB-03","FS-MED-04","FS-FOOD-05"]);
 assert.ok(out.rows.every(r=>r.terminology.confidence_kind===
  "verified_catalogue_alias_not_probability"));
 assert.ok(out.rows.every(r=>r.selected_fictional_clause.policy_document_sha256.length===64));
 assert.equal(out.insurer_estimated_payable_paise,null);
 assert.equal(out.insurer_approved_payable_paise,null);
 assert.equal(out.external_submission_performed,false);
 assert.equal(out.outgoing_guard_status,"NOT_RUN_NO_EXTERNAL_MESSAGE");
 assert.equal(out.outgoing_message,null);
 assert.match(out.claimant_message_draft_for_review_only,/काल्पनिक/);
});
test("missing exact schedule abstains; it does NOT select any version",()=>{
 const out=localDemo("unclear");
 assert.equal(out.status,"CLARIFICATION_REQUIRED");
 assert.equal(out.reason,"POLICY_VERSION_UNVERIFIED");
 assert.equal(out.illustrative_after_policy_paise,null);
});
test("duplicate evidence pauses all illustrative financial recommendations",()=>{
 const out=localDemo("duplicate");
 assert.equal(out.reason,"DUPLICATE_SETTLEMENT_POSSIBLE");
 assert.equal(out.illustrative_after_policy_paise,null);
 assert.equal(out.external_submission_performed,false);
});
test("unknown bill item abstains despite a different exact policy clause existing",()=>{
 const out=localDemo("unmatched");
 assert.equal(out.reason,"UNMATCHED_BILL_LINES");
 assert.equal(out.rows[2].terminology.match_status,"ABSTAIN");
 assert.equal(out.rows[2].selected_fictional_clause,null);
 assert.equal(out.rows[2].illustrative_line_allowed_paise,null);
 assert.equal(out.illustrative_after_policy_paise,null);
 assert.notEqual(out.sources[1].sha256,localDemo("complete").sources[1].sha256,
  "Derived hypothetical bill has its own digest; never masquerades as unchanged input");
});
test("invoice grand total conflicts cannot be overridden by apparent caps",()=>{
 const c=structuredClone(invoice);c.bill_total_rupees="24599.99";
 assert.throws(()=>evaluate(policy,c),/FICTIONAL_INVOICE_GRAND_TOTAL_MISMATCH/);
});
test("line item quantity and unit total must reconcile exactly",()=>{
 const c=structuredClone(invoice);c.items[0].quantity=3;
 assert.throws(()=>evaluate(policy,c),/FICTIONAL_LINE_TOTAL_MISMATCH/);
});
test("duplicate line IDs and ambiguous clauses are prohibited",()=>{
 const c=structuredClone(invoice);
 c.items[1].line_id=c.items[0].line_id;
 assert.throws(()=>evaluate(policy,c),/FICTIONAL_LINE_INVALID/);
 const p=structuredClone(policy);p.clauses.push({...p.clauses[0],id:"SECOND-ROOM"});
 assert.throws(()=>evaluate(p),/FICTIONAL_CLAUSE_CATEGORY_AMBIGUOUS/);
});
test("repeated per-admission category caps cannot be applied independently twice",()=>{
 const c=structuredClone(invoice);
 c.items.push({line_id:"L6",description:"CONS FEE",quantity:1,
  unit_amount_rupees:"2000.00",amount_rupees:"2000.00"});
 c.bill_total_rupees="26600.00";
 const out=evaluate(policy,c);
 assert.equal(out.reason,"UNMATCHED_BILL_LINES");
 assert.equal(out.illustrative_after_policy_paise,null);
 assert.equal(out.rows.at(-1).illustrative_line_allowed_paise,null);
});
test("unknown policy versions and forged non-fictional flags are rejected",()=>{
 const p=structuredClone(policy);p.policy_version="v2";
 assert.throws(()=>evaluate(p),/FICTIONAL_EXACT_POLICY_MISMATCH/);
 const c=structuredClone(invoice);c.synthetic_only=false;
 assert.throws(()=>evaluate(policy,c),/FICTIONAL_EXACT_POLICY_MISMATCH/);
});
test("malformed financial rule or percentage cannot create invalid payouts",()=>{
 const p=structuredClone(policy);p.copay.percent="101.00";
 assert.throws(()=>evaluate(p),/FICTIONAL_PERCENT_INVALID|FICTIONAL_PERCENT_OUT_OF_RANGE/);
 const q=structuredClone(policy);q.clauses[0].cap_rupees="-500.00";
 assert.throws(()=>evaluate(q),/INR amount must be a non-negative/);
});
test("conflicting model ranks abstain, never label raw SIE score as confidence",()=>{
 const a=selectExpenseTerm("<td>RMO VIS CHG</td>",{
  rankedDense:[{category:"resident_medical_officer_visits",score:0.72}],
  rankedRerank:[{category:"medical_practitioner_fees",score:0.81}],
  sourceRef:"fictional-bill-sha"
 });
 assert.equal(a.selected_catalogue_id,null);
 assert.equal(a.match_status,"MODEL_DISAGREEMENT");
 assert.equal(a.human_confirmation_required,true);
 assert.equal(a.confidence_interpretation,"insufficient_evidence_abstained");
 const b=normalizeExpensePhrase("unrecognized device 123");
 assert.equal(b.normalized_category,null);
 assert.ok(["unknown","candidate_only"].includes(b.confidence_label));
 assert.equal(b.review_status,"unresolved");
});
test("language variants are explicit and no messages are sent",()=>{
 for(const locale of ["en","hi","hinglish"]){
  const out=localDemo("complete",locale);
  assert.equal(out.locale,locale);
  assert.equal(out.outgoing_message,null);
  assert.equal(out.external_submission_performed,false);
 }
 assert.throws(()=>localDemo("complete","pt"),/FICTIONAL_LOCALE_UNSUPPORTED/);
 assert.throws(()=>localDemo("fictional-real-world"),/FICTIONAL_DEMO_VARIANT_UNSUPPORTED/);
});

async function port(){
 const server=net.createServer();
 await new Promise((resolve,reject)=>server.once("error",reject)
  .listen(0,"127.0.0.1",resolve));
 const p=server.address().port;
 await new Promise(resolve=>server.close(resolve));
 return p;
}
test("real HTTP demo executes four fictional paths without SIE or patient uploads",
 {timeout:35000},async()=>{
 const rootDir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"claimsathi-fictional-http-"));
 const p=await port();
 const env={...process.env,AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo",
  DATA_DIR:rootDir,PORT:String(p)};
 for(const key of ["SIE_API_KEY","SIE_API_KEY_FILE","SIE_BASE_URL"])
  delete env[key];
 const child=spawn(process.execPath,["server.js"],{cwd:root,env,stdio:"ignore"});
 try {
  let ready=false;
  for(let i=0;i<70;i++){
   try{const res=await fetch("http://127.0.0.1:"+p+"/api/health",
    {signal:AbortSignal.timeout(600)});
    if(res.ok){ready=true;break;}}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(ready,true,"actual HTTP server must start");
  for(const expected of [
   ["complete","FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED"],
   ["unclear","CLARIFICATION_REQUIRED"],
   ["duplicate","CLARIFICATION_REQUIRED"],
   ["unmatched","CLARIFICATION_REQUIRED"]]){
   const res=await fetch("http://127.0.0.1:"+p+
    "/api/demo/fictional-policy?variant="+expected[0]+"&locale=hi");
   assert.equal(res.status,200);
   const j=await res.json();
   assert.equal(j.status,expected[1]);
   assert.equal(j.synthetic_only,true);
   assert.equal(j.sie_inference_calls,0);
   assert.equal(j.external_messages_sent,0);
   assert.equal(j.insurer_estimated_payable_paise,null);
  }
  const bad=await fetch("http://127.0.0.1:"+p+
   "/api/demo/fictional-policy?variant=REAL_PATIENT");
  assert.equal(bad.status,400);
 }finally{
  child.kill("SIGTERM");
  await new Promise(resolve=>{
   if(child.exitCode!==null)return resolve();
   child.once("exit",resolve);setTimeout(resolve,1500).unref();
  });
  fs.rmSync(rootDir,{recursive:true,force:true});
 }
});
