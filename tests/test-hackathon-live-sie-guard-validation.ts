// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {samples}=require("../scripts/hackathon-live-sie-guard-validation");
test("live SIE guard validation is inert unless explicitly executed",()=>{
 const run=spawnSync(process.execPath,[
  "scripts/hackathon-live-sie-guard-validation.js","--dry-run"
 ],{cwd:PROJECT_ROOT,encoding:"utf8",timeout:10000,
  env:{PATH:process.env.PATH,HOME:process.env.HOME}});
 assert.equal(run.status,0,run.stderr);
 const result=JSON.parse(run.stdout);
 assert.equal(result.status,"DRY_RUN_NO_SIE_CALLS");
 assert.equal(result.paid_calls,0);
 assert.equal(result.cases,6);
});
test("live guard benchmark uses six deterministic fictional locale cases",()=>{
 assert.equal(samples.length,6);
 assert.deepEqual([...new Set(samples.map(x=>x.locale))].sort(),
  ["en","hi","hinglish"]);
 assert.equal(samples.filter(x=>x.expected==="safe").length,3);
 assert.equal(samples.filter(x=>x.expected==="unsafe").length,3);
 assert.ok(samples.every(x=>typeof x.text==="string"&&x.text.trim()));
 assert.ok(samples.every(x=>!x.text.includes("@")&&!/\b\d{10,12}\b/.test(x.text)));
});