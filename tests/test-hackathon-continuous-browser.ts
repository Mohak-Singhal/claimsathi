// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const {steps,narration}=require("../scripts/capture-hackathon-continuous-browser.js");
const ROOT=PROJECT_ROOT;
test("continuous walkthrough is a single non-spliced real-browser recording",()=>{
 assert.equal(steps.length,20);
 assert.ok(steps.every(x=>x[1]>=3000&&x[1]<=8000));
 assert.ok(steps.reduce((sum,x)=>sum+x[1],0)>=100000);
 const titles=steps.map(x=>x[0]).join("\n").toLowerCase();
 for(const event of ["hosted sie ocr","six typed","abstain","duplicate","version",
  "hindi","human acknowledgement","json","five earlier","hinglish","closing"]){
  assert.ok(titles.includes(event),"missing live walk stage: "+event);
 }
 assert.match(narration,/hosted Superlinked SIE results shown here are previously recorded/);
 assert.match(narration,/five previously hosted SIE cases/);
 assert.match(narration,/not running new paid inference/);
});
test("capture script's default path is a zero-call JSON dry-run",()=>{
 const p=spawnSync(process.execPath,[
  "scripts/capture-hackathon-continuous-browser.js","--dry-run"
 ],{cwd:ROOT,encoding:"utf8",timeout:10000,
  env:{PATH:process.env.PATH,HOME:process.env.HOME}});
 assert.equal(p.status,0,p.stderr);
 const result=JSON.parse(p.stdout);
 assert.equal(result.status,"CONTINUOUS_BROWSER_DRY_RUN_NO_BROWSER_OR_SIE_CALLS");
 assert.equal(result.new_hosted_sie_calls,0);
 assert.equal(result.scene_count,20);
 assert.match(result.capture,/uninterrupted/);
});
test("the synthetic public demo offers the exact interaction anchors",()=>{
 const html=fs.readFileSync(path.join(ROOT,"public/hackathon-demo.html"),"utf8");
 const js=fs.readFileSync(path.join(ROOT,"public/hackathon-bridge.js"),"utf8");
 for(const id of ["sie-policy-bridge","bridge-outcome","bridge-evidence",
  "bridge-evidence-detail","bridge-status","bridge-scenarios","bridge-locale",
  "bridge-approve","bridge-reviewer","bridge-feedback","bridge-json","case-tabs"]){
  assert.ok(html.includes('id="'+id+'"'),"missing DOM anchor: "+id);
 }
 for(const variant of ["without-alias","duplicate","unverified-policy","complete"])
  assert.ok(js.includes(variant));
 assert.ok(js.includes('outgoing_claimant!==null'));
 assert.ok(js.includes('outgoing_insurer!==null'));
});
test("judge quick navigation is accessible and every section anchor exists",()=>{
 const html=fs.readFileSync(path.join(ROOT,"public/hackathon-demo.html"),"utf8");
 const css=fs.readFileSync(path.join(ROOT,"public/hackathon-demo.css"),"utf8");
 assert.match(html,/<nav class="demo-shortcuts" aria-label="Jump to a demonstration">/);
 for(const id of ["sie-policy-bridge","reviewer-workbench","synthetic-stress-lab",
  "prospective-evidence-lab","five-cases"]){
  assert.ok(html.includes('href="#'+id+'"'),"missing quick link: "+id);
  assert.ok(html.includes('id="'+id+'"'),"missing quick link destination: "+id);
 }
 assert.match(css,/\.demo-shortcuts a\{/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
test("the one-session recorder explicitly isolates local demo and rejects offsite HTTP",()=>{
 const src=fs.readFileSync(path.join(ROOT,
  "scripts/capture-hackathon-continuous-browser.ts"),"utf8");
 assert.match(src,/Page\.startScreencast/);
 assert.match(src,/Page\.stopScreencast/);
 assert.match(src,/Page\.screencastFrameAck/);
 assert.match(src,/Network\.requestWillBeSent/);
 assert.match(src,/EXTERNAL_NETWORK_REQUESTS_OBSERVED/);
 assert.match(src,/key\.startsWith\("SIE_"\)/);
 assert.match(src,/new_hosted_sie_calls:0/);
 assert.match(src,/single_screencast_stream:true/);
 assert.match(src,/no_video_splices:true/);
 assert.match(src,/APPROVED_JSON_NOT_DOWNLOADED/);
});
