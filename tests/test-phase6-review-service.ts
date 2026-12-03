// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { createPhase6ReviewService, SCOPES } = require("../src/phase6-review-service");
const { registry, independentOracleSnapshot } = require("../src/phase6-expert-review");
const key = () => crypto.randomBytes(32);
const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");
const claimId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const tenant = "synthetic-tenant-1";
const admin = { user_id:"synthetic-admin", tenant_id:tenant, role:"administrator" };
const reviewer = (id) => ({ user_id:id, tenant_id:tenant, role:"reviewer" });
const profileInput = (scope) => ({ claimed_professional_role:`Synthetic ${scope}`, credential_summary:"Synthetic test claim only; not verified.", scope,
  independence_declaration:"Synthetic test declaration; independence is not verified.", conflict_declaration:"Synthetic fixture declares no real conflicts; not verified." });
function setup(t) {
  const dir = fs.mkdtempSync(path.join(PROJECT_ROOT,".tmp-phase6-service-")); t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const docs = new Map();
  const schedule = Buffer.from(`SYNTHETIC TEST POLICY SCHEDULE\nUIN: ${registry.uin}\nFictional fixture only.`);
  const bill = Buffer.from("SYNTHETIC HOSPITAL BILL\nFictional fixture only.");
  const scheduleId = "aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa", billId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  docs.set(scheduleId,schedule); docs.set(billId,bill);
  const claim = { id:claimId, owner_id:"synthetic-claimant", tenant_id:tenant, confirmed:{ uin:registry.uin, policy_number:"synthetic-policy" }, approved_at:null,
    documents:[{id:scheduleId,kind:"policy_schedule",sha256:hash(schedule),mime_type:"text/plain",text_content:schedule.toString()},{id:billId,kind:"hospital_bill",sha256:hash(bill),mime_type:"text/plain",text_content:bill.toString()}], financial_context:{facts:{}} };
  const service=createPhase6ReviewService({directory:path.join(dir,"reviews"),encryptionKey:key(),auditKey:key(),readDocumentBytes:(c,d)=>{assert.equal(c,claimId);if(!docs.has(d))throw Error("missing");return docs.get(d);},now:()=>"2026-11-30T00:00:00.000Z"});
  return {service,claim,docs,scheduleId,billId,dir};
}
function prep(service,claim,scheduleId) { return service.prepare(admin,claim,{schedule_document_id:scheduleId}); }
function assign(service,claim,subject,scope,revision) { return service.assign(admin,claim,{base_revision:revision,reviewer_subject:subject,reviewer_scope:scope}); }
function submitBody(row,target="HDFC-OS-FIN-ROOM-01") { return {base_revision:row.revision,artifact_sha256:row.artifact.artifact_sha256,reviewer_role:"insurance_domain",target_id:target,decision:"approve_rule_contract",rationale:"Synthetic reviewer assertion for engineering tests only; no professional approval.",evidence_refs:[]}; }

test("reviewer profiles bind to OIDC subject and stay pending despite separate verifier reference",(t)=>{
 const {service}=setup(t); const r=reviewer("synthetic-reviewer-a");
 assert.throws(()=>service.registerProfile(admin,profileInput("insurance_domain")),/authenticated reviewer/);
 let p=service.registerProfile(r,profileInput("insurance_domain"));
 assert.equal(p.oidc_subject,r.user_id); assert.equal(p.tenant_id,tenant); assert.equal(p.verification_status,"pending_verification");
 assert.throws(()=>service.recordVerificationEvidence(r,tenant,r.user_id,{verification_type:"qualification",evidence_reference:"synthetic-ref-123"}),/cannot verify their own/);
 p=service.recordVerificationEvidence(admin,tenant,r.user_id,{verification_type:"qualification",evidence_reference:"synthetic-fixture-only-credential-reference"});
 assert.equal(p.verifier_subject,admin.user_id); assert.equal(p.verification_status,"pending_verification"); assert.equal(p.qualification_status,"pending_verification");
});

test("prepare binds all nine registry contracts, exact schedule bytes, claim evidence hash and frozen integer oracle",(t)=>{
 const {service,claim,scheduleId}=setup(t); const row=prep(service,claim,scheduleId);
 assert.equal(row.revision,1); assert.equal(row.artifact.plan.rule_reviews.length,9);
 assert.deepEqual(row.artifact.plan.rule_reviews.map(r=>r.rule_id),registry.rules.map(r=>r.id));
 assert.equal(row.artifact.claim_binding.source_integrity.uploaded_documents_verified,true);
 assert.equal(row.artifact.claim_binding.source_integrity.official_wording_bytes_verified,false);
 assert.equal(row.artifact.plan.calculation_oracle.case_count,15);
 assert.equal(row.artifact.plan.calculation_oracle.outputs.every(o=>o.fixture_matches),true);
 assert.equal(row.artifact.plan.calculation_oracle.qualified_external_review,false);
 assert.equal(row.artifact.plan.reviewers.length,2);
});

test("assignment enforces tenant, reviewer scope and distinct subjects; assertion is recorded ineffective",(t)=>{
 const {service,claim,scheduleId}=setup(t); let row=prep(service,claim,scheduleId);
 const domain=reviewer("synthetic-domain-reviewer"); const calc=reviewer("synthetic-calc-reviewer");
 service.registerProfile(domain,profileInput("insurance_domain")); service.registerProfile(calc,profileInput("calculation_independent"));
 assert.throws(()=>assign(service,{...claim,tenant_id:"other"},domain.user_id,"insurance_domain",row.revision),/Same-tenant administrator/);
 let a=assign(service,claim,domain.user_id,"insurance_domain",row.revision); row=service.read(claim); assert.equal(a.revision,2);
 assert.throws(()=>assign(service,claim,domain.user_id,"calculation_independent",row.revision),/matching scope/);
 const c=assign(service,claim,calc.user_id,"calculation_independent",row.revision); row=service.read(claim); assert.equal(c.revision,3);
 const ownerAttempt={...domain,tenant_id:"other"}; assert.throws(()=>service.submit(ownerAttempt,claim,submitBody(row)),/Same-tenant reviewer/);
 const body=submitBody(row); const accepted=service.submit(domain,claim,body); assert.equal(accepted.revision,4); assert.equal(accepted.submission.effective,false);
 const updated=service.read(claim); assert.equal(updated.artifact.reviews[0].identity_authenticated,false); assert.equal(updated.artifact.reviews[0].approval_effective,false);
 assert.equal(updated.artifact.estimated_payable_paise,null); assert.equal(updated.artifact.rule_execution_enabled,false);
 assert.throws(()=>service.submit(domain,claim,body),/stale/);
 assert.equal(service.auditValid(updated),true);
});

test("stale claim evidence and changed source bytes block submissions and views",(t)=>{
 const {service,claim,docs,scheduleId}=setup(t); const row=prep(service,claim,scheduleId); const subject=reviewer("synthetic-domain-reviewer");
 service.registerProfile(subject,profileInput("insurance_domain")); assign(service,claim,subject.user_id,"insurance_domain",row.revision);
 const current=service.read(claim); const body=submitBody(current);
 docs.set(scheduleId,Buffer.from("tampered schedule"));
 assert.equal(service.verifyBoundSources(claim,current),false);
 assert.throws(()=>service.submit(subject,claim,body),/changed since review preparation/);
});

test("scope limits oracle submissions and admin cannot impersonate reviewer",(t)=>{
 const {service,claim,scheduleId}=setup(t); let row=prep(service,claim,scheduleId); const calc=reviewer("synthetic-calc-reviewer");
 service.registerProfile(calc,profileInput("calculation_independent")); assign(service,claim,calc.user_id,"calculation_independent",row.revision); row=service.read(claim);
 assert.throws(()=>service.submit(admin,claim,submitBody(row,"CALCULATION_ORACLE")),/reviewer account/);
 const good={...submitBody(row,"CALCULATION_ORACLE"),reviewer_role:"calculation_independent"};
 assert.equal(service.submit(calc,claim,good).submission.effective,false);
 assert.ok(SCOPES.has("insurance_domain"));
});
