// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const registry = require("../data/policies/financial-rules-legacy.json");
const { createReviewArtifact, recordExpertReview, validateReviewPlan, verifyReviewArtifact } = require("../src/phase6-expert-review");
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const doc = (id, kind, seed) => ({ document_id:id, kind, sha256:hash(seed) });
function plan() {
  const wording = { document_id:"policy-wording-official-001",kind:"policy_wording",sha256:registry.source_sha256 };
  const schedule=doc("schedule-source-001","policy_schedule","synthetic schedule bytes");
  const bill=doc("hospital-bill-source-001","hospital_bill","synthetic bill bytes");
  const docs=[wording,schedule,bill];
  return {
    schema_version:"1.0",case_id:"synthetic-case-001",
    policy:{profile_id:registry.profile_id,uin:registry.uin,version:registry.policy_version,source_sha256:registry.source_sha256},
    schedule:{...schedule,exactly_one_schedule:true,schedule_uin:registry.uin,claimant_confirmed_uin:registry.uin},
    sources:docs,
    case_source_status:{
      endorsements:{status:"none_declared",reason:"No endorsement was supplied for this synthetic review fixture.",references:[]},
      prior_settlements:{status:"none_declared",reason:"No prior settlement was supplied for this synthetic review fixture.",references:[]},
    },
    calculation_oracle:{id:"independent-paise-oracle-v1",version:"1.0",source_sha256:hash("oracle source"),fixtures_sha256:hash("oracle fixtures"),expected_outputs_sha256:hash("expected results"),case_count:15,review_status:"pending_external_review"},
    reviewers:[
      {id:"reviewer-domain-1",role:"insurance_domain",identity_verification:{status:"pending_external_verification",reference:null},qualification_verification:{status:"pending_external_verification",reference:null},independence_verification:{status:"pending_external_verification",reference:null}},
      {id:"reviewer-calc-1",role:"calculation_independent",identity_verification:{status:"pending_external_verification",reference:null},qualification_verification:{status:"pending_external_verification",reference:null},independence_verification:{status:"pending_external_verification",reference:null}},
    ],
    rule_reviews:registry.rules.map((rule)=>{
      const bindings={};
      for(const fact of rule.required_facts){
        const kinds=fact.source_kinds||[fact.source_kind];
        const source=docs.find((item)=>kinds.includes(item.kind));
        bindings[fact.key]=source?{status:"source_present",document_id:source.document_id,sha256:source.sha256}:{status:"missing",reason:"Qualified reviewer evidence has not been provided in this synthetic fixture."};
      }
      return {rule_id:rule.id,rule_source_sha256:registry.source_sha256,clause:rule.clause,printed_pages:rule.printed_pages,calculation_status:"not_implemented_requires_review",evidence_bindings:bindings};
    }),
  };
}
function reviewerSubmission(artifact, reviewerId, role, ruleId="HDFC-OS-FIN-ROOM-01") {
  return {base_artifact_sha256:artifact.artifact_sha256,revision:artifact.revision,reviewer_id:reviewerId,reviewer_role:role,rule_id:ruleId,decision:"approve_rule_contract",rationale:"Reviewed the source references and assumptions; no claim outcome or payable decision is made."};
}

test("review plan binds exact UIN/version and source hashes for all nine rules and the oracle",()=>{
  const p=plan();
  assert.equal(validateReviewPlan(p),true);
  const a=createReviewArtifact(p,{createdAt:"2026-11-30T00:00:00.000Z"});
  assert.equal(verifyReviewArtifact(a),true);
  assert.equal(a.state,"BLOCKED_PENDING_EXTERNAL_IDENTITY_QUALIFICATION_AND_INDEPENDENCE_VERIFICATION");
  assert.equal(a.plan.rule_reviews.length,9);
  assert.equal(a.plan.calculation_oracle.review_status,"pending_external_review");
  assert.equal(a.claim_decision_enabled,false);
  assert.equal(a.estimated_payable_paise,null);
});

test("wrong policy, source version, schedule identity, missing rule input or fabricated credential status fail closed",()=>{
  const wrong=plan(); wrong.policy.uin="HDFHLIP26058V082526";
  assert.throws(()=>validateReviewPlan(wrong),/identity, version/);
  const wrongSource=plan(); wrongSource.policy.source_sha256="f".repeat(64);
  assert.throws(()=>validateReviewPlan(wrongSource),/identity, version/);
  const wrongSchedule=plan(); wrongSchedule.schedule.schedule_uin="other";
  assert.throws(()=>validateReviewPlan(wrongSchedule),/matching UIN/);
  const missing=plan(); missing.rule_reviews.pop();
  assert.throws(()=>validateReviewPlan(missing),/Every registered/);
  const fakeCredential=plan(); fakeCredential.reviewers[0].qualification_verification={status:"verified",reference:"self-claimed-license"};
  assert.throws(()=>validateReviewPlan(fakeCredential),/must remain externally verified prerequisites/);
  const wrongOracle=plan(); wrongOracle.calculation_oracle.review_status="passed";
  assert.throws(()=>validateReviewPlan(wrongOracle),/cannot be self-marked complete/);
});

test("endorsement and settlement evidence must resolve to exact inventory entries or explicit unknown state",()=>{
  const p=plan();
  p.case_source_status.endorsements={status:"present",reason:"Synthetic endorsement source is attached for review.",references:[doc("endorsement-1","endorsement","endorsement bytes")]};
  assert.throws(()=>validateReviewPlan(p),/does not match the source inventory/);
  p.sources.push(p.case_source_status.endorsements.references[0]);
  assert.equal(validateReviewPlan(p),true);
  p.case_source_status.prior_settlements={status:"unknown",reason:"Claimant history has not been independently confirmed.",references:[]};
  assert.equal(validateReviewPlan(p),true);
  p.case_source_status.prior_settlements={status:"present",reason:"A settlement is reported but no source is linked.",references:[]};
  assert.throws(()=>validateReviewPlan(p),/marked present needs source evidence/);
});

test("external review assertions are version/hash bound, auditable, and never effective approvals",()=>{
  const created=createReviewArtifact(plan(),{createdAt:"2026-11-30T00:00:00.000Z"});
  const first=recordExpertReview(created,reviewerSubmission(created,"reviewer-domain-1","insurance_domain"),{at:"2026-11-30T01:00:00.000Z"});
  assert.equal(first.revision,1);
  assert.equal(first.reviews[0].approval_effective,false);
  assert.equal(first.reviews[0].identity_authenticated,false);
  assert.equal(first.state,"BLOCKED_PENDING_EXTERNAL_IDENTITY_QUALIFICATION_AND_INDEPENDENCE_VERIFICATION");
  const oracle=recordExpertReview(first,reviewerSubmission(first,"reviewer-calc-1","calculation_independent","CALCULATION_ORACLE"),{at:"2026-11-30T02:00:00.000Z"});
  assert.equal(oracle.reviews.length,2);
  assert.equal(verifyReviewArtifact(oracle),true);
  const stale=reviewerSubmission(created,"reviewer-domain-1","insurance_domain");
  assert.throws(()=>recordExpertReview(first,stale),/exact current artifact hash/);
  assert.throws(()=>recordExpertReview(first,reviewerSubmission(first,"reviewer-domain-1","insurance_domain","CALCULATION_ORACLE")),/Only the independently/);
});

test("post-freeze edits to evidence, review, audit, or decision guards are detected",()=>{
  const a=createReviewArtifact(plan());
  const altered=structuredClone(a); altered.plan.schedule.sha256="a".repeat(64);
  assert.throws(()=>verifyReviewArtifact(altered),/schedule|artifact hash/i);
  const changedChain=structuredClone(a); changedChain.audit[0].action="expert_approval";
  assert.throws(()=>verifyReviewArtifact(changedChain),/artifact hash mismatch/);
  const unsafe=structuredClone(a); unsafe.estimated_payable_paise="500000";
  assert.throws(()=>verifyReviewArtifact(unsafe),/cannot enable/);
  const bad=structuredClone(a); bad.artifact_sha256=hash("attacker recomputed");
  assert.throws(()=>verifyReviewArtifact(bad),/artifact hash mismatch/);
});
