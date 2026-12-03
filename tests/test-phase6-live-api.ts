// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const net=require("node:net");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const {registry}=require("../src/phase6-expert-review");
async function freePort(){const s=net.createServer();s.listen(0,"127.0.0.1");await once(s,"listening");const p=s.address().port;await new Promise(r=>s.close(r));return p;}
test("authenticated synthetic live Phase6 routes prepare, assign distinct scopes, submit, reject stale state and preserve no-decision boundary",{timeout:30000},async t=>{
 const temp=fs.mkdtempSync(path.join(PROJECT_ROOT,".tmp-phase6-live-")); t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const keyFile=(name)=>{const f=path.join(temp,name);fs.writeFileSync(f,require("node:crypto").randomBytes(32).toString("base64")+"\n",{mode:0o600});return f;};
 const port=await freePort(),base=`http://127.0.0.1:${port}`;
 const env={...process.env,NODE_ENV:"test",AUTH_MODE:"local-demo",CLAIMSATHI_PHASE6_TEST_AUTH:"true",CLAIMSATHI_PHASE6_TEST_STORAGE_KEY_FILE:keyFile("storage.key"),CLAIMSATHI_PHASE6_TEST_AUDIT_KEY_FILE:keyFile("audit.key"),PORT:String(port),DATA_DIR:path.join(temp,"app-data")};
 delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
 const proc=spawn(process.execPath,["server.js"],{cwd:PROJECT_ROOT,env,stdio:"ignore"});t.after(async()=>{proc.kill();await Promise.race([once(proc,"exit"),new Promise(r=>setTimeout(r,1000))]);});
 const actor=(id,role="claimant",tenant="synthetic-tenant")=>({"x-phase6-test-subject":id,"x-phase6-test-role":role,"x-phase6-test-tenant":tenant});
 const headers=(id,role="claimant",tenant="synthetic-tenant",write=false)=>({"content-type":"application/json",...actor(id,role,tenant),...(write?{origin:base,"x-csrf-token":"phase6-synthetic-test-csrf"}:{})});
 async function api(route,{id="synthetic-claimant",role="claimant",tenant="synthetic-tenant",method="GET",body}={}){
   const res=await fetch(base+route,{method,headers:headers(id,role,tenant,method!=="GET"),...(body===undefined?{}:{body:JSON.stringify(body)})});
   let data;try{data=await res.json();}catch{data={};}return {status:res.status,data};
 }
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base+"/api/health")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,50));}assert.equal(ready,true,"server should start in test-only synthetic auth mode");
 const created=await api("/api/claims",{method:"POST",body:{locale:"en"}});assert.equal(created.status,201);const claim=created.data;const id=claim.id;
 const upload=async(name,kind,text)=>api(`/api/claims/${id}/documents`,{method:"POST",body:{name,mime_type:"text/plain",kind,data_base64:Buffer.from(text).toString("base64")}});
 const schedule=await upload("synthetic-policy-schedule.txt","policy_schedule",`SYNTHETIC TEST SCHEDULE\nUIN: ${registry.uin}\nFictional only.`);assert.equal(schedule.status,201);
 const bill=await upload("synthetic-hospital-bill.txt","hospital_bill","SYNTHETIC TEST HOSPITAL BILL\nFictional only.");assert.equal(bill.status,201);
 const answers=await api(`/api/claims/${id}/answers`,{method:"POST",body:{uin:registry.uin,policy_number:"synthetic-policy-01"}});assert.equal(answers.status,200);
 const prepared=await api(`/api/claims/${id}/expert-review/prepare`,{id:"synthetic-admin",role:"administrator",method:"POST",body:{schedule_document_id:schedule.data.id}});assert.equal(prepared.status,201,JSON.stringify(prepared.data));assert.equal(prepared.data.review_contracts.length,9);assert.equal(prepared.data.arithmetic_oracle.case_count,15);assert.equal(prepared.data.source_integrity.official_wording_bytes_verified,false);
 const profile=async(subject,scope)=>api("/api/expert-review/profile",{id:subject,role:"reviewer",method:"POST",body:{claimed_professional_role:`Synthetic ${scope}`,credential_summary:"Synthetic test profile only.",scope,independence_declaration:"Synthetic declaration only; not verified.",conflict_declaration:"Synthetic declaration only; not verified."}});
 assert.equal((await profile("synthetic-domain-reviewer","insurance_domain")).status,201);assert.equal((await profile("synthetic-calc-reviewer","calculation_independent")).status,201);
 const verify=await api(`/api/expert-review/profiles/synthetic-domain-reviewer/verification-evidence`,{id:"synthetic-admin",role:"administrator",method:"POST",body:{verification_type:"qualification",evidence_reference:"synthetic-test-reference-only"}});assert.equal(verify.status,200);assert.equal(verify.data.profile.verification_status,"pending_verification");assert.equal(verify.data.verification_effective,false);
 let rev=prepared.data.revision;let artifactHash=prepared.data.artifact_sha256;
 for(const [subject,scope] of [["synthetic-domain-reviewer","insurance_domain"],["synthetic-calc-reviewer","calculation_independent"]]){
   const assigned=await api(`/api/claims/${id}/expert-review/assign`,{id:"synthetic-admin",role:"administrator",method:"POST",body:{base_revision:rev,reviewer_subject:subject,reviewer_scope:scope}});
   assert.equal(assigned.status,201,JSON.stringify(assigned.data));rev=assigned.data.revision;artifactHash=assigned.data.artifact_sha256;
 }
 const stale=await api(`/api/claims/${id}/expert-review/submit`,{id:"synthetic-domain-reviewer",role:"reviewer",method:"POST",body:{base_revision:prepared.data.revision,artifact_sha256:prepared.data.artifact_sha256,reviewer_role:"insurance_domain",target_id:"HDFC-OS-FIN-ROOM-01",decision:"approve_rule_contract",rationale:"Stale synthetic assertion must be rejected, not rebased."}});assert.equal(stale.status,409);
 const submitted=await api(`/api/claims/${id}/expert-review/submit`,{id:"synthetic-domain-reviewer",role:"reviewer",method:"POST",body:{base_revision:rev,artifact_sha256:artifactHash,reviewer_role:"insurance_domain",target_id:"HDFC-OS-FIN-ROOM-01",decision:"approve_rule_contract",rationale:"Synthetic reviewer assertion only; not professional approval."}});assert.equal(submitted.status,201,JSON.stringify(submitted.data));assert.equal(submitted.data.effective,false);assert.equal(submitted.data.coverage_decision,null);assert.equal(submitted.data.estimated_payable_paise,null);rev=submitted.data.revision;artifactHash=submitted.data.artifact_sha256;
 const arithmetic=await api(`/api/claims/${id}/expert-review/submit`,{id:"synthetic-calc-reviewer",role:"reviewer",method:"POST",body:{base_revision:rev,artifact_sha256:artifactHash,reviewer_role:"calculation_independent",target_id:"CALCULATION_ORACLE",decision:"defer",rationale:"Synthetic arithmetic assertion only; external auditor signoff remains pending."}});assert.equal(arithmetic.status,201,JSON.stringify(arithmetic.data));
 const wrongTenant=await api(`/api/claims/${id}/expert-review`,{id:"other-admin",role:"administrator",tenant:"other-tenant"});assert.equal(wrongTenant.status,403);
 const ownerView=await api(`/api/claims/${id}/expert-review`);assert.equal(ownerView.status,200);assert.equal(ownerView.data.coverage_decision,null);assert.equal(ownerView.data.estimated_payable_paise,null);assert.equal(Object.hasOwn(ownerView.data,"assignments"),false);assert.equal(Object.hasOwn(ownerView.data,"review_contracts"),false);
 const audit=await api(`/api/claims/${id}/expert-review/audit`,{id:"synthetic-admin",role:"administrator"});assert.equal(audit.status,200);assert.equal(audit.data.integrity.valid,true);assert.equal(audit.data.integrity.algorithm,"HMAC-SHA256");assert.ok(audit.data.integrity.events.some(e=>e.action==="review_assertion_recorded_pending_verification"));
 const injected=await api(`/api/claims/${id}/expert-review/submit`,{id:"synthetic-domain-reviewer",role:"reviewer",method:"POST",body:{base_revision:arithmetic.data.revision,artifact_sha256:arithmetic.data.artifact_sha256,reviewer_role:"insurance_domain",target_id:"HDFC-OS-FIN-ROOM-01",decision:"approve_rule_contract",rationale:"Synthetic test",effective:true,coverage_decision:"approved",payable_paise:"100"}});assert.equal(injected.status,422);
});
