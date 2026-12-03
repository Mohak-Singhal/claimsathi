// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {run}=require("../scripts/hackathon-judge-preflight");
test("read-only judge package preflight makes no claim of deployed HTTPS or final submission",()=>{
 const r=run();
 assert.equal(r.local_status,"LOCAL_PACKAGE_CHECKS_PASS");
 assert.equal(r.synthetic_only,true);
 assert.equal(r.deployment.public_https_site_verified,false);
 assert.equal(r.deployment.result,"NOT_DEPLOYED_BY_PREFLIGHT");
 assert.equal(r.organizer.final_upload_completed,false);
 assert.equal(r.organizer.registered_by_team,"USER_CONFIRMED");
 assert.ok(r.checks.length>=6);
 assert.ok(r.checks.every(x=>x.status==="PASS"),JSON.stringify(r.checks.filter(x=>x.status!=="PASS")));
});
test("offline judge preflight works without API credentials or SIE hosted calls",()=>{
 const result=spawnSync(process.execPath,["scripts/hackathon-judge-preflight.js"],{
  cwd:PROJECT_ROOT,encoding:"utf8",timeout:12000,
  env:{PATH:process.env.PATH,HOME:process.env.HOME}
 });
 assert.equal(result.status,0,result.stderr);
 const r=JSON.parse(result.stdout);
 assert.equal(r.local_status,"LOCAL_PACKAGE_CHECKS_PASS");
 assert.equal(r.deployment.public_https_site_verified,false);
});
