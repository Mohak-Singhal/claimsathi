// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
// Phase 4 v2: prospectively frozen all-catalog strong reranker plus
// explicitly marked contextual terminology routing. AI-judged only.
// NO coverage/payable decisions, NO human reviewer credentials.
const fs=require("node:fs");
const path=require("node:path");
const {assertUnlabeledManifest,verifyAnnotations,candidateTexts,sha}=require("./prospective-expense-benchmark");
const {contextualTerm}=require("./contextual-expense-ranking");
const catalog=require("../data/expense-catalog/catalog.json");
const known=new Set(catalog.categories.map(x=>x.id));
const models=Object.freeze({embedding:"BAAI/bge-m3",reranker:"Qwen/Qwen3-Reranker-4B"});
const config=Object.freeze({
  engine:"HOSTED_SIE_EMBED_ALL_THEN_RERANK_ENTIRE_PUBLIC_CATALOG",
  ranked_shortlist_size:catalog.categories.length,
  contextual_router:"EXPLICIT_PHRASE_RULES_V1",
  no_labels_in_inference:true,
  no_insurer_coverage_or_payable:true,
});
const sources=["src/phase4-v2-benchmark.js","scripts/phase4-v2-eval.js",
  "src/contextual-expense-ranking.js","src/sie-provider.js","src/prospective-expense-benchmark.js",
  "src/workflow-evaluator.js","src/expense-selection.js","data/expense-catalog/catalog.json",
  "package-lock.json"];
const snapshot=(root=PROJECT_ROOT)=>Object.fromEntries(sources.map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]));
const hash=x=>sha(JSON.stringify(x));
function freezeV2(manifest,annotations,{root=PROJECT_ROOT}={}){
  assertUnlabeledManifest(manifest);
  if(annotations.protocol!=="INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY")
    throw Error("V2 pilot requires explicit AI judge protocol; no human sign-off implied");
  const candidate={manifest,manifest_sha256:hash(manifest)};
  verifyAnnotations(annotations,candidate);
  if(!annotations.judge_provenance || annotations.judge_provenance.is_qualified_acceptance!==false ||
     annotations.judge_provenance.human_identity_verified!==false ||
     annotations.judge_provenance.independent_domain_signoff!==false)
    throw Error("AI judge provenance must explicitly disclaim professional sign-off");
  return {
    protocol:"PHASE4_V2_FROZEN_AI_JUDGE_NO_GOLD_IN_INFERENCE",
    schema_version:"1.0",
    manifest:JSON.parse(JSON.stringify(manifest)),
    manifest_sha256:hash(manifest),
    annotations_sha256:hash(annotations),
    code_sha256:snapshot(root),
    catalog_version:catalog.version,
    candidate_count:candidateTexts.length,
    candidate_texts_sha256:hash(candidateTexts),
    config:{...config},
    config_sha256:hash(config),
    model_ids:{...models},
    provider_origin:"https://api.superlinked.com",
    gold_labels_present:false,
    independent_human_gold_verified:false,
    insurance_coverage_decision:null,
    estimated_payable_paise:null,
  };
}
function verifyV2(frozen,{root=PROJECT_ROOT}={}){
  if(!frozen || frozen.protocol!=="PHASE4_V2_FROZEN_AI_JUDGE_NO_GOLD_IN_INFERENCE" ||
     frozen.schema_version!=="1.0" || frozen.gold_labels_present!==false ||
     frozen.independent_human_gold_verified!==false ||
     frozen.insurance_coverage_decision!==null || frozen.estimated_payable_paise!==null ||
     frozen.provider_origin!=="https://api.superlinked.com" ||
     hash(frozen.manifest)!==frozen.manifest_sha256 ||
     !/^[0-9a-f]{64}$/.test(frozen.annotations_sha256||"") ||
     hash(candidateTexts)!==frozen.candidate_texts_sha256 ||
     frozen.candidate_count!==candidateTexts.length || frozen.catalog_version!==catalog.version ||
     hash(frozen.config)!==frozen.config_sha256 || hash(config)!==frozen.config_sha256 ||
     hash(models)!==hash(frozen.model_ids) || hash(snapshot(root))!==hash(frozen.code_sha256))
    throw Error("Frozen v2 input, models, catalog, source code or provenance changed");
  assertUnlabeledManifest(frozen.manifest);
  return true;
}
function mapRerank(rows) {
  if(!Array.isArray(rows)||rows.length!==candidateTexts.length)
    throw Error("Hosted reranker must score the full catalog");
  const seen=new Set();
  return rows.map(r=>{
    const n=Number(r.itemId);
    if(!Number.isSafeInteger(n)||n<0||n>=catalog.categories.length||seen.has(n)||
       !Number.isFinite(r.score) || !Number.isFinite(r.rank))
      throw Error("Invalid, duplicate or out-of-range SIE reranker item");
    seen.add(n);
    return {category:catalog.categories[n].id,raw_score:r.score,rank:r.rank};
  }).sort((a,b)=>a.rank-b.rank);
}
async function inferV2(frozen,provider,{root=PROJECT_ROOT}={}){
  verifyV2(frozen,{root});
  if(!provider||provider.endpointOrigin!==frozen.provider_origin ||
     provider.models?.embedding!==models.embedding ||
     provider.models?.reranker!==models.reranker)
    throw Error("Exact hosted SIE provider and models are required");
  const queries=[];
  for(const item of frozen.manifest.cases){
    let rerank=[],error=null,latency_ms=null,context=null,original_top1=null,hybrid_top1=null;
    const start=Date.now();
    try{
      const result=await provider.embedAndRank(item.query,candidateTexts);
      if(hash(result.models)!==hash([models.embedding,models.reranker]))
        throw Error("SIE reported unexpected model IDs");
      rerank=mapRerank(result.scores);
      original_top1=rerank[0]?.category??null;
      context=contextualTerm(item.query);
      hybrid_top1=context?.category??original_top1;
      latency_ms=Number.isFinite(result.latency_ms)?result.latency_ms:null;
    }catch(e){error=String(e?.message||e).slice(0,180);}
    queries.push({
      id:item.id,original_query:item.query,
      raw_reranker_top1:original_top1,contextual_override:context,
      hybrid_top1,rerank_all:rerank,
      latency_ms:latency_ms??Date.now()-start,
      error,insurance_coverage_decision:null,estimated_payable_paise:null,
    });
  }
  return {protocol:"PHASE4_V2_UNLABELED_HOSTED_SIE_OUTPUT",
    manifest_sha256:frozen.manifest_sha256,
    annotations_loaded_during_inference:false,
    config_sha256:frozen.config_sha256,
    model_ids:{...models},queries};
}
function scoreV2(frozen,predictions,annotations,{root=PROJECT_ROOT}={}){
  verifyV2(frozen,{root});
  if(hash(annotations)!==frozen.annotations_sha256)
    throw Error("AI judge labels changed after pre-inference commitment");
  const gold=verifyAnnotations(annotations,frozen);
  if(!predictions || predictions.protocol!=="PHASE4_V2_UNLABELED_HOSTED_SIE_OUTPUT" ||
     predictions.annotations_loaded_during_inference!==false ||
     predictions.manifest_sha256!==frozen.manifest_sha256 ||
     predictions.config_sha256!==frozen.config_sha256 ||
     hash(predictions.model_ids)!==hash(models) ||
     !Array.isArray(predictions.queries) ||
     predictions.queries.length!==frozen.manifest.cases.length)
    throw Error("Missing, incomplete or tampered v2 prediction set");
  let raw=0,hybrid=0,failures=0,overrides=0,top5=0;
  const failuresByCase=[];
  for(let i=0;i<frozen.manifest.cases.length;i++){
    const c=frozen.manifest.cases[i],r=predictions.queries[i],expected=gold.get(c.id);
    if(!r || r.id!==c.id || r.original_query!==c.query ||
       r.insurance_coverage_decision!==null ||r.estimated_payable_paise!==null ||
       !Array.isArray(r.rerank_all) ||
       r.rerank_all.some(x=>!known.has(x.category))||
       (r.contextual_override && (
          hash(r.contextual_override)!==hash(contextualTerm(c.query))
       )) ||
       (!!r.contextual_override!==!!contextualTerm(c.query)) ||
       (!r.error && (r.rerank_all.length!==candidateTexts.length ||
          r.raw_reranker_top1!==r.rerank_all[0]?.category ||
          r.hybrid_top1!==(contextualTerm(c.query)?.category??r.raw_reranker_top1))))
      throw Error("Invalid v2 source query, contextual routing or forbidden coverage/payable field");
    if(r.error)failures++;
    if(!r.error && r.raw_reranker_top1===expected)raw++;
    if(!r.error && r.hybrid_top1===expected)hybrid++;
    if(r.contextual_override && r.hybrid_top1!==r.raw_reranker_top1)overrides++;
    if(r.rerank_all.slice(0,5).some(x=>x.category===expected))top5++;
    if(r.error||r.hybrid_top1!==expected)
      failuresByCase.push({id:c.id,expected,raw:r.raw_reranker_top1,hybrid:r.hybrid_top1,error:r.error});
  }
  const n=frozen.manifest.cases.length;
  return {
    protocol:"PHASE4_V2_AI_JUDGE_PROVISIONAL_SCORE",
    status:failures?"INCOMPLETE_HOSTED_FAILURES":"NUMERIC_AI_JUDGE_ONLY",
    annotations_protocol:annotations.protocol,
    human_identity_verified:false,independent_domain_signoff:false,
    qualified_phase4_accepted:false,
    cases:n,raw_reranker_correct:raw,raw_reranker_accuracy:raw/n,
    hybrid_correct:hybrid,hybrid_accuracy:hybrid/n,
    hybrid_numerical_95_met:!failures&&hybrid/n>=.95,
    raw_reranker_numerical_95_met:!failures&&raw/n>=.95,
    raw_recall_at5:top5/n,contextual_overrides:overrides,
    hosted_request_failures:failures,errors:failuresByCase,
    frozen_manifest_sha256:frozen.manifest_sha256,
    labels_commitment_sha256:frozen.annotations_sha256,
    predictions_sha256:hash(predictions),
    insurance_coverage_decision:null,estimated_payable_paise:null,
  };
}
module.exports={freezeV2,verifyV2,inferV2,scoreV2};
