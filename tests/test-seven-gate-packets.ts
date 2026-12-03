// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {preparePackets,writePackets,tasks}=require("../scripts/prepare-seven-gate-packets");
test("review packets cover all 13 bilingual phrases, UX journeys and non-approved models",()=>{
 const {translation,ux,budget}=preparePackets();
 assert.equal(translation.items.length,13);
 assert.equal(translation.reviewer_identity_verified,false);
 assert.equal(translation.release_qualified,false);
 assert.equal(translation.professional_attestation_reference,null);
 assert.ok(translation.items.every(x=>x.hindi_meaning_correct===null&&x.hinglish_meaning_correct===null));
 assert.equal(ux.tasks.length,7);
 assert.equal(ux.participant_consent_verified,false);
 assert.ok(ux.tasks.every(x=>x.participant_completed===null));
 assert.equal(budget.approved,false);
 assert.equal(budget.approved_per_request_caps,null);
 assert.equal(budget.quoted_models.length,4);
 assert.ok(budget.constraints.some(x=>x.includes("No coverage")));
 assert.equal(tasks.length,7);
});
test("reviewer handoff remains unsigned despite synthetic perfect test outcomes",()=>{
 const p=preparePackets();
 assert.equal(JSON.stringify(p).includes('"approved":true'),false);
 assert.equal(JSON.stringify(p).includes('"release_qualified":true'),false);
 assert.equal(JSON.stringify(p).includes('"professional_attestation_reference":null'),true);
 assert.ok(p.translation.items.every(x=>x.reviewer_note===null));
});
test("packet generator writes private immutable first versions and refuses overwriting",()=>{
 const root=path.join(PROJECT_ROOT,"work","release-packet-test-"+process.pid+"-"+Date.now());
 const rel=path.relative(PROJECT_ROOT,root);
 try{
  const files=writePackets(rel);
  assert.equal(files.length,3);
  for(const file of files){
   const stat=fs.statSync(file);
   assert.equal(stat.isFile(),true);
   assert.equal(stat.mode&0o077,0);
  }
  assert.throws(()=>writePackets(rel),/REVIEW_PACKET_ALREADY_EXISTS/);
  assert.throws(()=>writePackets("../bad-packet-location"),/OUTPUT_OUTSIDE_PROJECT/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
