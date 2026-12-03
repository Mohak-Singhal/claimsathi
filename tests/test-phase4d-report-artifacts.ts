// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const catalog = require("../data/expense-catalog/catalog.json");
const { freezeManifest, runInference, scoreInference, scoreCsv, scoreMarkdown, minimumCases } = require("../src/prospective-expense-benchmark");
const idx = catalog.categories.findIndex((x) => x.id === "diagnostics");
const category = catalog.categories[idx].id;
function fixture() {
  const manifest = {schema_version:"1.0",synthetic_only:true,purpose:"prospective_expense_terminology",split:"new_blind",cases:Array.from({length:minimumCases},(_,i)=>({id:`phase4d-${String(i+1).padStart(3,"0")}`,query:`Synthetic report fixture ${i+1}, "quoted" phrase`}))};
  const digest = crypto.createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
  const annotations = {schema_version:"1.0",protocol:"INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY",annotation_source:"engineering-only fixture",synthetic_only:true,frozen_manifest_sha256:digest,annotations:manifest.cases.map((c)=>({id:c.id,final_category:category,reviewer_a:{reviewer_id:"fixture-a",category},reviewer_b:{reviewer_id:"fixture-b",category}}))};
  return {manifest,annotations,frozen:freezeManifest(manifest,{annotations})};
}
test("Phase 4D score artifacts report abstentions, confidence, per-category counts and safe CSV quoting",async()=>{
  const {manifest,annotations,frozen}=fixture();
  const predictions=await runInference(frozen,{models:frozen.model_ids,async embedAndRank(_query){return {candidates:[{id:String(idx),score:0.8}],scores:[{itemId:String(idx),rank:1,score:0.9}],latency_ms:4,usage:{credits_debited:"1"}};}});
  predictions.queries[1].rerank_top5=[]; // Abstention counts as an incorrect top-one.
  const score=scoreInference(frozen,predictions,annotations);
  assert.equal(score.reranker_top1_correct,minimumCases-1);
  assert.equal(score.reranker_abstention_rate,1/minimumCases);
  assert.deepEqual(score.per_category[category].cases,minimumCases);
  assert.equal(score.per_category[category].abstentions,1);
  assert.equal(score.reranker_top1_wilson_95_ci.length,2);
  assert.ok(score.reranker_top1_wilson_95_ci[0] < score.reranker_top1_accuracy_all_cases);
  const csv=scoreCsv(frozen,predictions,annotations);
  assert.match(csv,/"Synthetic report fixture 1, ""quoted"" phrase"/);
  assert.match(csv,/"true"/);
  const markdown=scoreMarkdown(score);
  assert.match(markdown,/Wilson 95% CI/);
  assert.match(markdown,/PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF/);
  assert.match(markdown,/These are terminology-ranking metrics only/);
  assert.equal(manifest.cases.length,minimumCases);
});
