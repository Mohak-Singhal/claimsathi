// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
// This suite never invokes SIE, never reads raw patient screenshots, and never writes labels.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const {
  plan,sha,MAX_CALLS,PER_CALL_CAP,CREDIT_CAP,EXPECTED_IDS
}=require("../scripts/prepare-ocr-real-sie-pilot");
const ROOT=PROJECT_ROOT;
test("conditional user maximum is absolute and no greater than two sources",()=>{
  const result=plan();
  assert.equal(CREDIT_CAP,1000);
  assert.equal(MAX_CALLS,4);
  assert.equal(PER_CALL_CAP,250);
  assert.ok(MAX_CALLS*PER_CALL_CAP<=CREDIT_CAP);
  assert.deepEqual(result.cases.map(x=>x.id),EXPECTED_IDS);
  assert.equal(result.cases.length,2);
  assert.equal(new Set(result.cases.map(x=>x.episode_group)).size,2);
  assert.equal(result.original_user_authorization.maximum_new_pilot_credits,"1000.000000");
  assert.equal(result.max_paid_dispatches_per_excerpt,2);
});
test("privacy, rights and billing remain explicitly blocked",()=>{
  const p=plan();
  assert.equal(p.status,"BLOCKED_PENDING_CONDITIONAL_APPROVALS");
  assert.equal(p.privacy_approved,false);
  assert.equal(p.rights_approved,false);
  assert.equal(p.provider_billing_reconciled,false);
  assert.equal(p.paid_execution_authorized_now,false);
  assert.equal(p.historical_lighton_charge_status,"UNKNOWN_NOT_SETTLED");
  assert.equal(p.actual_charged_credits,"0.000000");
  assert.equal(p.dispatch_count,0);
  assert.equal(p.no_hidden_retry,true);
  assert.equal(p.no_fallback,true);
  assert.equal(p.model_ids.length,2);
  assert.ok(p.blockers.some(x=>x.includes("PRIVACY")));
  assert.ok(p.blockers.some(x=>x.includes("RIGHTS")));
  assert.ok(p.blockers.some(x=>x.includes("BILLING")));
});
test("both candidate PNG source hashes pinned with no arbitrary path",()=>{
  const p=plan();
  for(const entry of p.cases){
    assert.match(entry.filename,/^work\/ocr-upgrade\/real-corpus-staging-v2\/finance-excerpt-\d\d\.png$/);
    assert.equal(entry.inference_allowed,false);
    assert.equal(entry.privacy_review_status,"PENDING_INDEPENDENT_SIGNOFF");
    assert.equal(sha(fs.readFileSync(path.join(ROOT,entry.filename))),entry.redacted_image_sha256);
  }
});
test("create-only prepared output cannot be silently overwritten",()=>{
  const filename=path.join(ROOT,"work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json");
  const first=fs.readFileSync(filename);
  assert.throws(()=>execFileSync(process.execPath,[
    path.join(ROOT,"scripts/prepare-ocr-real-sie-pilot.js")
  ],{stdio:"pipe"}),error=>error.status===1);
  assert.equal(sha(fs.readFileSync(filename)),sha(first));
});
