// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {collect,makeGateReport,input}=require("../src/release-gate-matrix");
const {markdown,write}=require("../scripts/release-gate-status");
// Production gate reports inspect protected local evidence files. A public
// checkout has none; those provenance assertions run only on the evidence host.
const privateGateFiles = [
 "work/prospective-expense/unlabeled.json",
 "work/public-phase2-4/phase2-qualified-review-template-v1.json",
 "work/public-phase2-4/phase3-authenticity-review-template-v1.json",
 "work/public-phase2-4/phase4-blind-evaluation-handoff-v1.json",
 "work/ocr-upgrade/phase1-production-gate-v8.json"
];
const hasPrivateGateEvidence = privateGateFiles.every(file =>
  fs.existsSync(path.join(PROJECT_ROOT, file)));
function fixture(approved=false){
 const f={
 manifest:{path:"manifest",sha256:"a".repeat(64),json:{synthetic_only:true,split:"new_blind",
   cases:Array.from({length:84},(_,i)=>({id:"case-"+i,query:"fictional expense sample"}))}},
 insurance:{path:"insurance",sha256:"b".repeat(64),json:{
   professional_signoff_verified:approved,rules:[{id:"rule"}]}},
 privacy:{path:"privacy",sha256:"c".repeat(64),json:{
   professional_signoff_verified:approved,checks:[{id:"check"}]}},
 benchmark:{path:"benchmark",sha256:"d".repeat(64),json:{
   gold_annotations_verified:approved,hosted_predictions_completed:approved,
   externally_verified_reviewers:approved}},
 production:{path:"production",sha256:"e".repeat(64),json:{
   production_approved:approved,production_deployment_allowed:approved}}
 };
 return f;
}
test("real repo inventory finds 84 unlabeled prospective cases and unsigned signoffs",
 {skip: !hasPrivateGateEvidence},()=>{
 const result=collect();
 assert.equal(result.milestones.length,7);
 assert.equal(result.production_release_authorized,false);
 assert.equal(result.insurer_payout_or_coverage_authorized,false);
 assert.equal(result.real_patient_processing_authorized,false);
 assert.equal(result.completed_external_gates,0);
 assert.equal(result.observed_source_flags.prospective_manifest_84_synthetic_unlabeled,true);
 assert.equal(result.observed_source_flags.qualified_insurance_review_unsigned,true);
 assert.equal(result.observed_source_flags.privacy_review_unsigned,true);
 assert.equal(result.observed_source_flags.blinded_benchmark_gold_or_predictions_missing,true);
 assert.equal(result.observed_source_flags.production_gate_blocked,true);
 assert.equal(result.frozen_source_refs.manifest.sha256.length,64);
});
test("even forged external flags cannot become model-certified insurance approval",()=>{
 for(const approved of [false,true]){
  const result=makeGateReport(fixture(approved));
  assert.equal(result.completed_external_gates,0);
  assert.equal(result.production_release_authorized,false);
  assert.equal(result.independent_professional_signoff_verified,false);
  assert.equal(result.independent_benchmark_complete,false);
  assert.ok(result.milestones.every(x=>x.external_gate_complete===false));
 }
});
test("manifest refuses to be treated as fully ready if labels are embedded or cases missing",()=>{
 const sample=fixture();
 sample.manifest.json.cases[0].expected="icu_charges";
 assert.equal(makeGateReport(sample).observed_source_flags.prospective_manifest_84_synthetic_unlabeled,false);
 sample.manifest.json.cases[0]={id:"case-0",query:"sample"};
 sample.manifest.json.cases.pop();
 assert.equal(makeGateReport(sample).observed_source_flags.prospective_manifest_84_synthetic_unlabeled,false);
});
test("status report exports only status flags, hashes and explicit outstanding actions",
 {skip: !hasPrivateGateEvidence},()=>{
 const result=collect(),raw=JSON.stringify(result),md=markdown(result);
 assert.ok(md.includes("BLOCKED"));
 assert.ok(md.includes("External sign-off")||md.includes("External"));
 assert.ok(!raw.includes("SIE_API_KEY"));
 assert.ok(!raw.includes("1234 5678 9012"));
 assert.ok(!raw.includes("9876543210"));
 assert.ok(!raw.includes("Ramesh Kumar"));
 assert.equal(result.hosted_paid_calls_performed,0);
});
test("report refuses to overwrite and rejects output traversal",()=>{
 fs.mkdirSync(path.join(PROJECT_ROOT,"work"), {recursive:true});
 const temp=fs.mkdtempSync(path.join(PROJECT_ROOT,"work","release-report-test-"));
 try{
  const report=makeGateReport(fixture());
  const relative=path.relative(PROJECT_ROOT,path.join(temp,"report"));
  const saved=write(report,relative);
  assert.equal(fs.existsSync(saved.jsonFile),true);
  assert.equal(fs.existsSync(saved.markdownFile),true);
  assert.throws(()=>write(report,relative),/REPORT_ALREADY_EXISTS/);
  assert.throws(()=>write(report,"../outside-release-report"),/OUTPUT_MUST_BE_INSIDE_REPO/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
