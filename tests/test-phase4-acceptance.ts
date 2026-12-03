// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const crypto=require("node:crypto");
const {assessPhase4}=require("../scripts/phase4-acceptance");
const {freezeManifest,runInference}=require("../src/prospective-expense-benchmark");
const catalog=require("../data/expense-catalog/catalog.json");
const category=catalog.categories.findIndex(x=>x.id==="diagnostics");
const manifest=()=>({schema_version:"1.0",synthetic_only:true,
  purpose:"prospective_expense_terminology",split:"new_blind",
  cases:Array.from({length:42},(_,i)=>({
    id:"phase4-acceptance-"+String(i+1).padStart(3,"0"),
    query:"Previously unseen synthetic audit phrase number "+String(i+1).padStart(3,"0")
  }))});
function evidence() {
  const m=manifest();
  const annotations={schema_version:"1.0",
    protocol:"EXTERNAL_DUAL_REVIEW_TERMINOLOGY",synthetic_only:true,
    frozen_manifest_sha256:crypto.createHash("sha256").update(JSON.stringify(m)).digest("hex"),
    annotations:m.cases.map(x=>({
      id:x.id,final_category:"diagnostics",
      reviewer_a:{reviewer_id:"fixture-reviewer-A",category:"diagnostics"},
      reviewer_b:{reviewer_id:"fixture-reviewer-B",category:"diagnostics"},
    }))
  };
  const frozen=freezeManifest(m,{annotations});
  return {manifest:m,annotations,frozen};
}
function fakeProvider(frozen){
  return {models:frozen.model_ids,async embedAndRank(){
    return {candidates:[{id:category,score:0.7}],scores:[{itemId:category,rank:1,score:0.8}]};
  }};
}
test("Phase 4 without external labels or credentials is pending even when 84-case manifest exists",()=>{
  const m=manifest();
  const status=assessPhase4({manifest:m});
  assert.equal(status.protocol,"CLAIMSATHI_PHASE4_ACCEPTANCE_AUDIT_V1");
  assert.equal(status.phase4_closed,false);
  assert.equal(status.release_qualified,false);
  assert.equal(status.prospective_manifest_case_count,42);
  assert.equal(status.gates.prospective_manifest.passed,true);
  assert.equal(status.gates.preinference_freeze.passed,false);
  assert.equal(status.gates.prospective_numeric_accuracy.passed,false);
  assert.equal(status.gates.independent_human_identity_verification.passed,false);
  assert.equal(status.historical_expense_benchmark.correct,37);
  assert.equal(status.historical_expense_benchmark.evaluated,42);
  assert.equal(status.prospective_benchmark_summary,null);
});
test("Mock perfect prospective model score never qualifies independent Phase 4 completion",async()=>{
  const {manifest:m,annotations,frozen}=evidence();
  const predictions=await runInference(frozen,fakeProvider(frozen));
  const report=assessPhase4({manifest:m,annotations,frozen,predictions,hostedAvailable:true});
  assert.equal(report.gates.preinference_freeze.passed,true);
  assert.equal(report.gates.prospective_numeric_accuracy.passed,true);
  assert.equal(report.prospective_benchmark_summary.correct,42);
  assert.equal(report.prospective_benchmark_summary.top1_accuracy,1);
  assert.equal(report.prospective_benchmark_summary.annotation_identity_verified,false);
  assert.equal(report.gates.independent_human_identity_verification.passed,false);
  assert.equal(report.phase4_closed,false);
  assert.equal(report.release_qualified,false);
});
test("Missing or tampered annotations, source, manifest, or scores cannot satisfy numerical gate",async()=>{
  const {manifest:m,annotations,frozen}=evidence();
  const predictions=await runInference(frozen,fakeProvider(frozen));
  const samples=[
    {...m,cases:m.cases.slice(0,40)},
    {...m,cases:m.cases.map((c,i)=>i===0?{...c,query:"Tampered after benchmark"}:c)},
  ];
  for(const badManifest of samples){
    const report=assessPhase4({manifest:badManifest,annotations,frozen,predictions});
    assert.equal(report.gates.preinference_freeze.passed,false);
    assert.equal(report.gates.prospective_numeric_accuracy.passed,false);
  }
  const changed=structuredClone(annotations);
  changed.annotations[0].final_category="medicines";
  const bad=assessPhase4({manifest:m,annotations:changed,frozen,predictions});
  assert.equal(bad.gates.preinference_freeze.passed,false);
  assert.equal(bad.gates.prospective_numeric_accuracy.passed,false);
  const corrupt=structuredClone(predictions);
  corrupt.queries[0].insurer_payable_paise=9999;
  const rejected=assessPhase4({manifest:m,annotations,frozen,predictions:corrupt});
  assert.equal(rejected.gates.prospective_numeric_accuracy.passed,false);
});
test("CLI reports pending with status 2, keeps synthetic audit private and does not overwrite",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-phase4-gate-"));
  try{
    const input=path.join(dir,"unlabeled.json"),output=path.join(dir,"audit.json");
    fs.writeFileSync(input,JSON.stringify(manifest()));
    const script=path.join(PROJECT_ROOT,"scripts/phase4-acceptance.js");
    const env={...process.env};
    delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
    const run=spawnSync(process.execPath,[script,"--manifest",input,"--output",output],
      {env,encoding:"utf8"});
    assert.equal(run.status,2,run.stderr);
    assert.equal(fs.statSync(output).mode&0o777,0o600);
    const report=JSON.parse(fs.readFileSync(output));
    assert.equal(report.phase4_closed,false);
    assert.equal(report.gates.hosted_sie_available.passed,false);
    const rerun=spawnSync(process.execPath,[script,"--manifest",input,"--output",output],
      {env,encoding:"utf8"});
    assert.equal(rerun.status,2);
    assert.match(rerun.stderr,/EEXIST|file already exists/);
  }finally{fs.rmSync(dir,{force:true,recursive:true});}
});
