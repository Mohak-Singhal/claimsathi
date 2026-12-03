#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {collect}=require("../src/release-gate-matrix");
function markdown(report){
 return [
  "# ClaimSathi — Seven remaining release gates",
  "",
  "**Production release: BLOCKED**. This is an offline evidence inventory, never a legal/insurance approval.",
  "",
  "| Priority | Milestone | Evidence status | External sign-off |",
  "|---|---|---|---|",
  ...report.milestones.map(x=>"| "+x.priority+" | "+x.id.replaceAll("_"," ")+" | "+x.status+" | PENDING |"),
  "",
  "## What is ready for qualified reviewers",
  "",
  ...Object.entries(report.frozen_source_refs).map(([key,r])=>
    "- "+key+": "+r.path+" (SHA-256 "+r.sha256+")"),
  "",
  "## Required next actions",
  "",
  ...report.milestones.map(x=>"- **"+x.id+"**: "+x.next_action+"."),
  "",
  "**No actual SIE inference, patient processing, reviewer signatures, production deployment or new model accuracy score is certified by this report.**",
  ""
 ].join("\n");
}
function write(report,base){
 const root=path.resolve(__dirname,"..");
 const target=path.resolve(root,base);
 if(!target.startsWith(root+path.sep))throw Error("OUTPUT_MUST_BE_INSIDE_REPO");
 const jsonFile=target+".json",markdownFile=target+".md";
 if(fs.existsSync(jsonFile)||fs.existsSync(markdownFile))throw Error("REPORT_ALREADY_EXISTS");
 fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
 fs.writeFileSync(jsonFile,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600});
 fs.writeFileSync(markdownFile,markdown(report),{flag:"wx",mode:0o600});
 return {jsonFile,markdownFile};
}
function main(argv=process.argv.slice(2)){
 if(argv.length!==0&&(argv.length!==2||argv[0]!=="--output"))
  throw Error("USAGE_OFFLINE_GATE_REPORT_OUTPUT_OPTIONAL");
 const report=collect();
 if(argv.length){
  const result=write(report,argv[1]);
  console.log("CLAIMSATHI_RELEASE_GATE_REPORT",JSON.stringify({
   status:"BLOCKED_EXTERNAL_SIGNOFF_PENDING",milestones:report.milestones.length,
   external_gates_completed:0,report:result.markdownFile,paid_calls:0}));
 }else console.log(JSON.stringify(report,null,2));
 return report;
}
if(require.main===module){
 try{main();}catch(e){console.error("GATE_REPORT_ERROR",e.message);process.exitCode=2;}
}
module.exports={markdown,write,main};
