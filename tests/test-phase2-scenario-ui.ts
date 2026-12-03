// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const {simulate}=require("../src/financial-scenario");
const {PROFILE}=require("../src/policy-rules");
const app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8");
const marker="function renderInsuranceIntelligence(c) {";
const finish="async function reconcileSettlement() {";
const start=app.indexOf(marker),end=app.indexOf(finish,start);
assert.ok(start>=0&&end>start,"PHASE2_UI_FUNCTION_SOURCE_MISSING");
const renderBody=app.slice(start,end);
function fixture({finance=true,locked=false}={}){
 const c={
  id:"11111111-1111-4111-8111-111111111111",
  documents:[
   {id:"bill-example",kind:"hospital_bill",sha256:"b".repeat(64),name:"Test bill"},
   {id:"schedule-example",kind:"policy_schedule",sha256:"a".repeat(64),name:"Test schedule"},
   {id:"misc-example",kind:"other",sha256:"c".repeat(64),name:"Not a policy source"}
  ],
  confirmed:{uin:PROFILE.uin,total_bill_rupees:"99999.99"},
  approved_at:locked?"2026-12-01T00:00:00.000Z":null,
  financial_rule_readiness:finance?{
   status:"REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED",rules:[],
   explanation:"Source-linked review contracts only."
  }:{status:"POLICY_IDENTITY_HOLD",rules:[]}
 };
 const form={data:{
  bill_id:"bill-example",schedule_id:"schedule-example",
  base_rupees:"1000.00",cap_rupees:"800.00",
  deductible_rupees:"100.00",copay_percent:"10.00",
  order:"cap-deductible-copay",acknowledge:"on"
 },callbacks:{},addEventListener(event,fn){this.callbacks[event]=fn;}};
 const result={html:"",calls:[],refreshes:0,toasts:[],
  submitButton:{disabled:false},status:{textContent:""}};
 const root={innerHTML:"",insertAdjacentHTML(_position,html){
  this.innerHTML+=html;
 }};
 const $=(query)=> {
  if(query==="#insurance-intelligence")return root;
  if(query==="#phase2-scenario-form")
   return root.innerHTML.includes('id="phase2-scenario-form"')?form:null;
  if(query==="#phase2-scenario-status")return result.status;
  if(query==='button[type="submit"]')return result.submitButton;
  return null;
 };
 const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;")
    .replaceAll(">","&gt;").replaceAll('"',"&quot;")
    .replaceAll("'","&#39;");
 const context={
  $,esc,paiseText:v=>(Number(v)/100).toFixed(2),state:{claim:c},FormData:class {
   constructor(element){this.values=element.data;}
   get(key){return this.values[key]??null;}
  },async api(uri,opts){
   result.calls.push({uri,opts});
   if(uri==="/claims/"+c.id)return c;
   if(opts?.method==="POST")return {status:"ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW"};
   throw Error("UNEXPECTED_API_CALL");
  },toast:(message,isError)=>result.toasts.push({message,isError}),
  renderCase:()=>result.refreshes++
 };
 const renderer=vm.runInNewContext(renderBody+"\nrenderInsuranceIntelligence;",context);
 renderer(c);
 result.html=root.innerHTML;
 result.form=form;
 result.context=context;
 result.case=c;
 result.run=async()=>{
  assert.equal(typeof form.callbacks.submit,"function","expected attached submit handler");
  await form.callbacks.submit({preventDefault(){}});
 };
 return result;
}
test("Phase 2 UI is present for supported legacy UIN with uploaded bill/schedule",()=>{
 const ui=fixture();
 assert.match(ui.html,/phase2-scenario-form/);
 assert.match(ui.html,/NOT a claim estimate/);
 assert.match(ui.html,/name="base_rupees"/);
 assert.match(ui.html,/name="cap_rupees"/);
 assert.match(ui.html,/name="deductible_rupees"/);
 assert.match(ui.html,/name="copay_percent"/);
 assert.match(ui.html,/name="acknowledge" required/);
 assert.match(ui.html,/name="order"/);
 assert.doesNotMatch(ui.html,/value="99999.99"/);
 assert.doesNotMatch(ui.html,/name="base_rupees"[^>]*value=/);
});
test("user-entered values—not OCR or saved bill estimates—become the hypothetical API request",async()=>{
 const ui=fixture();
 await ui.run();
 const payload=JSON.parse(ui.calls[0].opts.body);
 assert.equal(ui.calls[0].uri,"/claims/"+ui.case.id+"/financial-scenario");
 assert.equal(payload.acknowledge_hypothetical_only,true);
 assert.equal(payload.base_rupees,"1000.00");
 assert.deepEqual(JSON.parse(JSON.stringify(payload.base_source)),{
   document_id:"bill-example",source_sha256:"b".repeat(64)
 });
 assert.deepEqual(payload.stages.map(x=>x.operation),["CAP","DEDUCTIBLE","COPAY"]);
 assert.deepEqual(payload.stages.map(x=>x.rule_id),[
  "HDFC-OS-FIN-ROOM-01","HDFC-OS-FIN-AGG-DED-01","HDFC-OS-FIN-COPAY-01"
 ]);
 assert.equal(payload.stages[0].source.source_sha256,"a".repeat(64));
 assert.equal(payload.stages[0].amount_rupees,"800.00");
 assert.equal(payload.stages[1].amount_rupees,"100.00");
 assert.equal(payload.stages[2].rate_percent,"10.00");
 assert.equal(ui.refreshes,1);
 assert.match(ui.toasts[0].message,/NOT a claim estimate/);
 const sourceClaim={confirmed:{uin:PROFILE.uin},
  documents:[
   {id:"bill-example",kind:"hospital_bill",sha256:"b".repeat(64),text_content:"invented"},
   {id:"schedule-example",kind:"policy_schedule",sha256:"a".repeat(64),text_content:"UIN "+PROFILE.uin}
  ]};
 const result=simulate(sourceClaim,payload);
 assert.equal(result.status,"ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW");
 assert.equal(result.illustrative_remaining_paise,"63000");
 assert.equal(result.estimated_payable_paise,null);
});
test("alternative stage ordering is explicitly an assumption and changes math",async()=>{
 const ui=fixture();
 ui.form.data.order="deductible-cap-copay";
 await ui.run();
 const payload=JSON.parse(ui.calls[0].opts.body);
 assert.deepEqual(payload.stages.map(x=>x.operation),["DEDUCTIBLE","CAP","COPAY"]);
});
test("without consent, the UI cannot initiate scenario API dispatch",async()=>{
 const ui=fixture();
 ui.form.data.acknowledge=null;
 await ui.run();
 assert.equal(ui.calls.length,0);
});
test("wrong policy identity and approved cases have no editing form",()=>{
 const unsupported=fixture({finance:false});
 assert.doesNotMatch(unsupported.html,/id="phase2-scenario-form"/);
 assert.match(unsupported.html,/calculator unavailable/);
 const locked=fixture({locked:true});
 assert.doesNotMatch(locked.html,/id="phase2-scenario-form"/);
 assert.match(locked.html,/claim is locked/);
});
test("selected uploaded source must exist and be in the correct kind",async()=>{
 const ui=fixture();
 ui.form.data.bill_id="misc-example";
 await ui.run();
 assert.equal(ui.calls.length,0);
 assert.equal(ui.toasts[0].isError,true);
});
test("HTML escapes untrusted document names, not source quotes or models",()=>{
 const ui=fixture();
 ui.case.documents[0].name='<svg onload="alert(1)">';
 const render=vm.runInNewContext(renderBody+"\nrenderInsuranceIntelligence;",ui.context);
 render(ui.case);
 const html=ui.context.$("#insurance-intelligence").innerHTML;
 assert.ok(html.includes("&lt;svg"));
 assert.ok(!html.includes('<svg onload'));
});

test("unknown order is held before API submission, not silently mapped to CAP-first",async()=>{
 const ui=fixture();
 ui.form.data.order="insurance-approved";
 await ui.run();
 assert.equal(ui.calls.length,0);
 assert.equal(ui.toasts.length,1);
 assert.equal(ui.toasts[0].isError,true);
});
test("saved illustrative numbers render as INR while payout remains explicitly unknown",()=>{
 const ui=fixture();
 ui.case.financial_scenario={
  status:"ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW",
  explanation:"Counterfactual math only",
  illustrative_remaining_paise:"63000",
  steps:[{operation:"CAP",assumed_order:1,before_paise:"100000",
    adjustment_paise:"20000",after_paise:"80000"}]
 };
 const render=vm.runInNewContext(renderBody+"\nrenderInsuranceIntelligence;",ui.context);
 render(ui.case);
 const html=ui.context.$("#insurance-intelligence").innerHTML;
 assert.match(html,/before ₹1000\.00, adjustment ₹200\.00, after ₹800\.00/);
 assert.match(html,/Illustrative remainder ₹630\.00/);
 assert.match(html,/Official reimbursement remains unknown/);
 assert.match(html,/Contract applicability has NOT been verified/);
});

test("Phase 3 stale source anchor is visibly held and cannot offer stale crosscheck",()=>{
 const ui=fixture();
 ui.case.financial_rule_readiness.rules=[{
  title:"Synthetic source contract",assessment:"NEEDS_SOURCE_EVIDENCE",scope:"Evidence only",
  source_reference:{source_url:"https://example.invalid/wording",clause:"B.1",printed_pages:[11]},
  next_action:"Human review required",
  required_facts:[{key:"hospital.actual_room_daily_rate",source_kinds:["hospital_bill"]}],
  missing_or_unverified_facts:["hospital.actual_room_daily_rate"]
 }];
 ui.case.source_evidence_review={
  status:"INPUTS_SOURCE_STALE_REVIEW_REQUIRED",
  remaining_contract_count:1,
  explanation:"Source text no longer matches the saved excerpt.",
  items:[{
   fact_key:"hospital.actual_room_daily_rate",value:"600.00",
   status:"AWAITING_HUMAN_CROSSCHECK",
   source_anchor_state:"SOURCE_RECORD_STALE_REVIEW_REQUIRED",
   source_text_origin:"MODEL_EXTRACTED_TEXT_UNVERIFIED",
   source_quote:"ROOM RENT 600.00",
   source_document_id:"bill-example",record_id:"evidence-rev-1"
  }]
 };
 const render=vm.runInNewContext(renderBody+"\nrenderInsuranceIntelligence;",ui.context);
 render(ui.case);
 const html=ui.context.$("#insurance-intelligence").innerHTML;
 assert.match(html,/SOURCE_RECORD_STALE_REVIEW_REQUIRED/);
 assert.doesNotMatch(html,/id="evidence-crosscheck-form"/);
 assert.match(html,/Qualified insurance sign-off: not established/);
});
test("Phase 4 source-pinned clause candidates hide an obsolete source hash",()=>{
 const ui=fixture();
 ui.case.policy_checks=[{kind:"policy_version_resolution",resolution:{
  selected_profile:PROFILE,identity_status:"verified_exact_uin"
 }}];
 ui.case.workflow_preview={policy_clause_candidates:[
  {rule_id:"VALID-CLAUSE",policy_uin:PROFILE.uin,policy_version:PROFILE.version,
   score:0.5,evidence_refs:[{source_url:PROFILE.source_url,
     source_sha256:PROFILE.source_sha256,policy_pages:[30]}]},
  {rule_id:"OLD-POLICY-CITATION",policy_uin:PROFILE.uin,policy_version:PROFILE.version,
   score:0.99,evidence_refs:[{source_url:PROFILE.source_url,
     source_sha256:"0".repeat(64),policy_pages:[99]}]}
 ]};
 const render=vm.runInNewContext(renderBody+"\nrenderInsuranceIntelligence;",ui.context);
 render(ui.case);
 const html=ui.context.$("#insurance-intelligence").innerHTML;
 assert.match(html,/VALID-CLAUSE/);
 assert.doesNotMatch(html,/OLD-POLICY-CITATION/);
 assert.match(html,/Some earlier policy-clause suggestions are hidden/);
 assert.match(html,/raw model score \(not probability\)/);
 assert.match(html,/candidate only/);
 assert.match(html,/No payable amount is calculated/);
});
