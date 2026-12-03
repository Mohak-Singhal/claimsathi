// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const root=PROJECT_ROOT;
const {steps,narration}=require("../scripts/capture-hackathon-review-stress-v4.js");
test("v4 recorder includes real reviewer correction and 16-case stress flow",()=>{
 assert.equal(steps.length,26);
 const labels=steps.map(x=>x[0]).join("|").toLowerCase();
 for(const term of ["attestation","corrected digest","ocr amount correction",
  "devanagari","malicious html","five earlier hosted",
  "hindi voice plus pdf"]){
  assert.ok(labels.includes(term),term);
 }
 assert.ok(narration.includes("not a new model prediction"));
 assert.ok(narration.includes("offline parser checks"));
 assert.ok(narration.includes("not new SIE OCR accuracy"));
});
test("v4 no-option recorder uses an entirely nonbillable dry-run",()=>{
 const r=spawnSync(process.execPath,[
  "scripts/capture-hackathon-review-stress-v4.js","--dry-run"
 ],{cwd:root,encoding:"utf8",timeout:10000,
  env:{PATH:process.env.PATH,HOME:process.env.HOME}});
 assert.equal(r.status,0,r.stderr);
 const j=JSON.parse(r.stdout);
 assert.equal(j.status,"CONTINUOUS_BROWSER_DRY_RUN_NO_BROWSER_OR_SIE_CALLS");
 assert.equal(j.scene_count,26);
 assert.equal(j.new_hosted_sie_calls,0);
 assert.match(j.capture,/uninterrupted/);
});
test("v4 recording asserts two separate local-only reviewer downloads",()=>{
 const code=fs.readFileSync(path.join(root,
  "scripts/capture-hackathon-review-stress-v4.ts"),"utf8");
 for(const term of ["Page.startScreencast","Page.stopScreencast",
  "Network.requestWillBeSent","REVIEWER_CORRECTION_DOWNLOAD_NOT_VERIFIED",
  "ORIGINAL_AND_REVIEWED_JSON_NOT_DOWNLOADED",
  "EXTERNAL_NETWORK_REQUESTS_OBSERVED",
  "new_hosted_sie_calls:0","no_video_splices:true"]){
  assert.ok(code.includes(term),term);
 }
});
test("review and intake public UI roots are present for the captured workflow",()=>{
 const html=fs.readFileSync(path.join(root,"public/hackathon-demo.html"),"utf8");
 for(const id of ["reviewer-workbench","review-preview","review-confirm",
  "review-kind","review-amount","review-note",
  "synthetic-stress-lab","stress-sample","stress-run",
  "stress-status","stress-results"]){
  assert.ok(html.includes('id="'+id+'"'),id);
 }
});
