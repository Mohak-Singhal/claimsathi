#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {benchmark}=require("../src/hackathon-synthetic-intake");
const root=path.join(__dirname,"..");
const fixture=fs.readFileSync(path.join(root,"data/hackathon-fictional/synthetic-ocr-challenges.json"));
const report=benchmark();
if(report.sample_count!==16||report.passed!==16||report.failed!==0||
 report.fresh_paid_sie_calls!==0||report.model_ocr_accuracy_measured!==false)
 throw Error("SYNTHETIC_STRESS_BENCHMARK_DID_NOT_PASS");
report.fixtures_sha256=crypto.createHash("sha256").update(fixture).digest("hex");
report.disclaimer="No external SIE inference; wholly invented OCR transcripts test local parsing and abstention, not real OCR accuracy.";
const target=path.join(root,"docs/hackathon-submission/unseen-synthetic-ocr-stress.json");
fs.writeFileSync(target,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({
 status:"NEW_FICTIONAL_INTAKE_STRESS_PASS",
 cases:report.sample_count,expected:report.passed,holds:report.outcomes.filter(x=>x.expected_status!=="FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED").length,
 new_sie_calls:0,fixture_sha256:report.fixtures_sha256,
 output:target
}));
