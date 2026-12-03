// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const ROOT=PROJECT_ROOT;
const {SOURCES}=require("../scripts/export-judge-static");
test("standalone judge bundle ships only whitelisted historical synthetic evidence",()=>{
 const allowed=SOURCES.map(x=>x[1]);
 assert.deepEqual(allowed,["index.html","hackathon-demo.css",
  "hackathon-demo.js","hackathon-recorded-evidence.json",
  "hackathon-pdf-offline-evidence.json"]);
 const html=fs.readFileSync(path.join(ROOT,"public/judge-static.html"),"utf8");
 const js=fs.readFileSync(path.join(ROOT,"public/hackathon-demo.js"),"utf8");
 assert.match(html,/data-static-evidence="true"/);
 assert.match(html,/\.\/hackathon-recorded-evidence\.json|\.\/hackathon-demo\.js/);
 assert.match(js,/document\.body\?\.dataset\?\.staticEvidence!=="true"/);
 assert.match(html,/historical|recorded/i);
 assert.match(html,/original insurer query|draft did not have a separate guard/i);
 assert.match(html,/id="pdf-recovery"/);
 const recovery=JSON.parse(fs.readFileSync(path.join(ROOT,"public/hackathon-pdf-offline-evidence.json"),"utf8"));
 assert.equal(recovery.inference_calls,0);
 assert.equal(recovery.historical_live_rubric.passed,40);
 assert.equal(recovery.historical_live_rubric.total,48);
 assert.doesNotMatch(html,/type="file"|<form[^>]*action=/i);
});
test("static judge packaging dry run is inert and never contacts SIE",()=>{
 const r=spawnSync(process.execPath,["scripts/export-judge-static.js","--dry-run"],{
  cwd:ROOT,encoding:"utf8",timeout:10000,
  env:{PATH:process.env.PATH,HOME:process.env.HOME}
 });
 assert.equal(r.status,0,r.stderr);
 const value=JSON.parse(r.stdout);
 assert.equal(value.status,"DRY_RUN_NO_WRITE_NO_SIE_CALLS");
 assert.equal(value.public_deployment,false);
 assert.ok(value.intended_assets.includes("claimsathi-judge-journey-continuous-v5.mp4"));
});
test("standalone real-Chrome checker does not use authenticated server",()=>{
 const text=fs.readFileSync(path.join(ROOT,"scripts/check-judge-static-browser.ts"),"utf8");
 assert.match(text,/server=http\.createServer/);
 assert.match(text,/requests!==0\|\|external\.length/);
 assert.match(text,/STATIC_JUDGE_HISTORICAL_DISCLOSURE_MISSING/);
 assert.doesNotMatch(text,/SIE_API_KEY|process\.loadEnvFile/);
});
