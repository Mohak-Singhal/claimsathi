#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {evidenceAudit}=require("../src/p0-evidence-audit");
const root=path.resolve(__dirname,"..");
function load(relative){
 const resolved=path.resolve(root,relative);
 if(!resolved.startsWith(root+path.sep))throw Error("AUDIT_FILE_OUTSIDE_PROJECT");
 const stat=fs.lstatSync(resolved);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1048576)
  throw Error("AUDIT_FILE_NOT_REGULAR_OR_TOO_LARGE");
 return JSON.parse(fs.readFileSync(resolved,"utf8"));
}
function main(){
 if(process.argv.length!==2)throw Error("P0_AUDIT_DOES_NOT_ACCEPT_EXTERNAL_ARGUMENTS");
 const base="work/p0-external-review/prospective-84-";
 const worksheets={};
 for(const role of ["reviewer_a","reviewer_b","independent_adjudicator"])
  worksheets[role]=load(base+role+"-unsigned.json");
 const report=evidenceAudit({
  manifest:load("work/prospective-expense/unlabeled.json"),
  worksheets,
  insurance:load("work/public-phase2-4/phase2-qualified-review-template-v1.json"),
  privacy:load("work/public-phase2-4/phase3-authenticity-review-template-v1.json"),
  budget:load("work/release-readiness/sie-spending-authorization-v1.json")
 });
 console.log(JSON.stringify(report,null,2));
}
if(require.main===module)try{main();}catch(e){console.error("P0_EVIDENCE_AUDIT_FAILED",e.message);process.exitCode=2;}
module.exports={load,main};
