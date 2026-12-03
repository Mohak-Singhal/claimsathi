// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const catalog = require("../data/expense-catalog/catalog.json");
const {
  freezeManifest, verifyFreeze, assertUnlabeledManifest,
  runInference, scoreInference, minimumCases,
  scoreCsv, scoreMarkdown,
} = require("../src/prospective-expense-benchmark");
const diagnostics = catalog.categories.findIndex((c) => c.id === "diagnostics");
const label = catalog.categories[diagnostics].id;
const manifest = () => ({
  schema_version:"1.0", synthetic_only:true,
  purpose:"prospective_expense_terminology", split:"new_blind",
  cases:Array.from({ length: minimumCases }, (_, i) => ({
    id:`prospective-${String(i + 1).padStart(3,"0")}`,
    query:`SYNTHETIC unseen prospective invoice scenario ${i + 1} measurement term`,
  })),
});
function annotationsFor(m) {
  // Fake labels here exercise engineering only; never an empirical 95% claim.
  const crypto = require("node:crypto");
  return {
    schema_version:"1.0",protocol:"EXTERNAL_DUAL_REVIEW_TERMINOLOGY",
    synthetic_only:true,
    frozen_manifest_sha256:crypto.createHash("sha256").update(JSON.stringify(m)).digest("hex"),
    annotations:m.cases.map((x) => ({
      id:x.id,final_category:label,
      reviewer_a:{reviewer_id:"synthetic-reviewer-A",category:label},
      reviewer_b:{reviewer_id:"synthetic-reviewer-B",category:label},
    })),
  };
}
function prepare() {
  const m = manifest();
  const a = annotationsFor(m);
  return {m,a,f:freezeManifest(m,{annotations:a})};
}
function provider() {
  return { models:{embedding:"BAAI/bge-m3",reranker:"Qwen/Qwen3-Reranker-0.6B"}, async embedAndRank(query,candidates) {
    assert.ok(query.includes("SYNTHETIC unseen prospective invoice scenario"));
    assert.equal(candidates.length,catalog.categories.length);
    assert.ok(candidates.every((text) => !text.includes("synthetic-reviewer")));
    return {
      candidates: [{id:diagnostics,score:0.8}],
      scores:[{itemId:diagnostics,rank:1,score:0.9}],
    };
  }};
}
test("freeze requires 42 novel unlabeled synthetic cases and a pre-inference dual-reviewed commitment",()=>{
  const {m,a,f}=prepare();
  assert.equal(m.cases.length,42);
  assert.equal(assertUnlabeledManifest(m),true);
  assert.equal(verifyFreeze(f),true);
  assert.match(f.committed_annotations_sha256,/^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(f).includes("synthetic-reviewer-A"),false);
  assert.equal(JSON.stringify(f).includes("final_category"),false);
  assert.throws(()=>freezeManifest(m),/annotations/);
  assert.throws(()=>freezeManifest({...m,cases:m.cases.slice(0,41)},{annotations:a}),/at least 42/);
});
test("known previous queries and gold or extra data in inference manifest fail closed",()=>{
  const {m,a}=prepare();
  const bad=structuredClone(m);
  bad.cases[0].query="RMO VIS CHG";
  assert.throws(()=>assertUnlabeledManifest(bad),/previously exposed/);
  bad.cases[0].query=m.cases[1].query;
  assert.throws(()=>assertUnlabeledManifest(bad),/Duplicate/);
  bad.cases[0].query=m.cases[0].query;
  bad.cases[0].expected=label;
  assert.throws(()=>assertUnlabeledManifest(bad),/only a short opaque/);
  assert.throws(()=>assertUnlabeledManifest({...m,expected:label}),/extra fields/);
  const badIds=structuredClone(m);
  badIds.cases[2].id=badIds.cases[1].id;
  assert.throws(()=>assertUnlabeledManifest(badIds),/Duplicate/);
});
test("source-code fingerprint or frozen query tampering invalidates inference",()=>{
  const {f}=prepare();
  const bad=structuredClone(f);
  bad.manifest.cases[0].query="New changed query";
  assert.throws(()=>verifyFreeze(bad),/modified after freeze/);
  const badCode=structuredClone(f);
  badCode.source_files_sha256["src/expense-selection.js"]="f".repeat(64);
  assert.throws(()=>verifyFreeze(badCode),/modified after freeze/);
  assert.rejects(runInference(f,{models:{embedding:"different-model",reranker:f.model_ids.reranker},embedAndRank:async()=>({})}),/model IDs differ/);
  const badCommit=structuredClone(f);
  badCommit.committed_annotations_sha256=null;
  assert.throws(()=>verifyFreeze(badCommit),/modified after freeze/);
});
test("mock inference has no gold-label input and scoring remains unqualified even when numeric 100%",async()=>{
  const {a,f}=prepare();
  const out=await runInference(f,provider());
  assert.equal(out.labels_loaded_during_inference,false);
  assert.equal(out.queries.length,42);
  assert.equal(out.queries.some((x)=>Object.hasOwn(x,"expected")),false);
  assert.equal(out.queries.some((x)=>Object.hasOwn(x,"gold")),false);
  assert.equal(out.queries[0].rerank_top5[0].category,label);
  assert.equal(out.queries[0].insurer_payable_paise,null);
  const result=scoreInference(f,out,a);
  assert.equal(result.reranker_top1_correct,42);
  assert.equal(result.reranker_top1_accuracy_all_cases,1);
  assert.equal(result.target_95_percent_numerically_met,true);
  assert.equal(result.qualified_95_percent_gate,"PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF");
  assert.equal(result.independent_annotator_credentials_verified,false);
  assert.equal(result.estimated_payable_paise,null);
  assert.equal(result.status,"ANNOTATION_IDENTITY_UNVERIFIED");
  assert.equal(result.held_for_human_review,0);
  assert.deepEqual(result.reranker_top1_wilson_95_ci,[result.reranker_top1_wilson_95_ci[0],result.reranker_top1_wilson_95_ci[1]]);
  assert.equal(result.per_category.diagnostics.cases,42);
  assert.equal(result.per_category.diagnostics.top1_accuracy,1);
  assert.equal(result.confusion_matrix.diagnostics.diagnostics,42);
  assert.match(scoreCsv(f,out,a),/expected,reranker_top1,top5_hit,abstained,latency_ms/);
  assert.match(scoreMarkdown(result),/Wilson 95% CI/);
});
test("frozen inference settings and latency, usage, abstention and confidence summaries are pinned",async()=>{
  const {a,f}=prepare();
  const changed=structuredClone(f); changed.inference_config.embedding_shortlist_size=7;
  assert.throws(()=>verifyFreeze(changed),/modified after freeze/);
  const out=await runInference(f,{...provider(),async embedAndRank(query,candidates){
    const value=await provider().embedAndRank(query,candidates);
    return {...value,latency_ms:12,usage:{embedding:{credits_debited:"1"},reranker:{credits_debited:"2"}}};
  }});
  assert.equal(out.queries[0].latency_ms>=0,true);
  assert.equal(out.queries[0].provider_latency_ms,12);
  assert.equal(out.queries[0].usage.embedding.credits_debited,"1");
  const result=scoreInference(f,out,a);
  assert.equal(result.latency_ms.count,42);
  assert.equal(result.latency_ms.median>=0,true);
  assert.equal(result.reranker_abstention_rate,0);
  assert.equal(result.reranker_top1_wilson_95_ci.length,2);
});
test("AI-agent annotations are recorded as provisional and can never close the qualified 95% gate",async()=>{
  const m=manifest();
  const annotations=annotationsFor(m);
  annotations.protocol="INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY";
  annotations.annotation_source="separate AI agents; identity and professional qualifications unverified";
  const frozen=freezeManifest(m,{annotations});
  const predictions=await runInference(frozen,provider());
  const score=scoreInference(frozen,predictions,annotations);
  assert.equal(score.ai_agent_labels,true);
  assert.equal(score.independent_annotator_credentials_verified,false);
  assert.equal(score.qualified_95_percent_gate,"PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF");
});
test("predictions missing, changed or containing fake payable fail, and incomplete hosting cannot pass",async()=>{
  const {a,f}=prepare();
  const out=await runInference(f,provider());
  const tampered=structuredClone(out);
  tampered.queries[0].original_query="Tampered";
  assert.throws(()=>scoreInference(f,tampered,a),/Invalid prediction/);
  const labelLeak=structuredClone(out);
  labelLeak.queries[0].expected=label;
  assert.throws(()=>scoreInference(f,labelLeak,a),/Invalid prediction/);
  const fakePayable=structuredClone(out);
  fakePayable.queries[0].insurer_payable_paise="9000";
  assert.throws(()=>scoreInference(f,fakePayable,a),/forbidden insurance decision/);
  const partial=await runInference(f,{models:f.model_ids,async embedAndRank(){throw Error("offline");}});
  const report=scoreInference(f,partial,a);
  assert.equal(report.request_failures,42);
  assert.equal(report.reranker_top1_accuracy_all_cases,0);
  assert.equal(report.status,"INCOMPLETE_FAILED_HOSTED_REQUESTS");
  assert.equal(report.target_95_percent_numerically_met,false);
});
test("annotation changes after freeze or reviewer disagreement without adjudication are rejected",async()=>{
  const {a,f}=prepare();
  const out=await runInference(f,provider());
  const changed=structuredClone(a);
  changed.annotations[0].final_category="medicines";
  assert.throws(()=>scoreInference(f,out,changed),/after pre-inference commitment/);
  const disagreement=structuredClone(a);
  disagreement.annotations[0].reviewer_b.category="medicines";
  assert.throws(()=>freezeManifest(manifest(),{annotations:disagreement}),/third distinct adjudicator/);
  disagreement.annotations[0].adjudication={reviewer_id:"synthetic-reviewer-C",category:label};
  const correctedFreeze=freezeManifest(manifest(),{annotations:disagreement});
  assert.equal(verifyFreeze(correctedFreeze),true);
  const imposter=structuredClone(a);
  imposter.annotations[0].reviewer_b.reviewer_id=imposter.annotations[0].reviewer_a.reviewer_id;
  assert.throws(()=>freezeManifest(manifest(),{annotations:imposter}),/two distinct/);
});
test("CLI freezes immutable unlabeled file, refuses replacing it, and never fakes hosted inference",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-prospective-test-"));
  try {
    const {m,a}=prepare();
    const mf=path.join(dir,"manifest.json"),af=path.join(dir,"annotations.json"),
      ff=path.join(dir,"frozen.json"),of=path.join(dir,"predictions.json");
    fs.writeFileSync(mf,JSON.stringify(m));
    fs.writeFileSync(af,JSON.stringify(a));
    const cli=path.join(PROJECT_ROOT,"scripts/prospective-expense-eval.js");
    execFileSync(process.execPath,[cli,"freeze",mf,af,ff],{env:process.env});
    const frozen=JSON.parse(fs.readFileSync(ff));
    assert.equal(verifyFreeze(frozen),true);
    assert.throws(()=>execFileSync(process.execPath,[cli,"freeze",mf,af,ff],{stdio:"pipe"}),/Refusing to replace/);
    const processEnv={...process.env};
    delete processEnv.SIE_API_KEY;
    delete processEnv.SIE_BASE_URL;
    assert.throws(()=>execFileSync(process.execPath,[cli,"infer",ff,of],{env:processEnv,stdio:"pipe"}),/Hosted SIE provider is required/);
    assert.equal(fs.existsSync(of),false);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
