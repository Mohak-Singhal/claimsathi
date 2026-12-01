"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const html=fs.readFileSync("public/index.html","utf8");
const app=fs.readFileSync("public/app.js","utf8");

test("Phase 6 panel provides separate admin, reviewer, owner, arithmetic and history regions",()=>{
  for(const id of ["phase6-review-panel","phase6-admin-controls","phase6-reviewer-controls","phase6-owner-summary","phase6-arithmetic-oracle","phase6-history"])
    assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(app,/state.authRole==="administrator"/);
  assert.match(app,/state.authRole==="reviewer"/);
});

test("Phase 6 UI uses backend prepare, assign, submit and audit routes with revision/hash binding",()=>{
  for(const suffix of ["prepare","assign","submit"])assert.ok(app.includes("/expert-review/"+suffix));
  assert.match(app,/api\(base\+"\/audit"\)/);
  assert.match(app,/base_revision\s*:\s*Number\(form\.dataset\.revision\)/);
  assert.match(app,/artifact_sha256:form.dataset.hash/);
  assert.match(app,/reviewer_scope:/);
  assert.match(app,/target_id:/);
});

test("Phase 6 UI keeps credentials pending and assertions explicitly ineffective",()=>{
  assert.match(app,/pending external verification/i);
  assert.match(app,/credential_status|credential_status/);
  assert.match(app,/item.effective===false/);
  assert.match(app,/integrity.valid!==true/);
  assert.match(html,/remain ineffective until external identity, qualification, independence, and source verification/);
  assert.match(app,/pending_verification/);
  assert.match(app,/without a trusted verifier/);
  assert.doesNotMatch(html,/Coverage decision enabled|Payable amount approved/i);
});

test("review contracts and arithmetic oracle are distinct and source-bound",()=>{
  assert.match(app,/required_facts/);
  assert.match(app,/source_sha256/);
  assert.match(app,/fixtures_sha256/);
  assert.match(app,/expected_outputs_sha256/);
  assert.match(app,/Separate arithmetic-only review/);
});

test("reviewer self-profile and admin evidence-reference actions cannot set verification state",()=>{
  assert.match(app,/api\("\/expert-review\/profile"/);
  assert.match(app,/api\("\/expert-review\/profiles\/"\+subject\+"\/verification-evidence"/);
  assert.match(html,/Claimed professional role \(self-reported\)/);
  assert.match(html,/Recording a reference does not verify credentials/);
  assert.doesNotMatch(app,/verification_status\s*:\s*["']verified/);
});
