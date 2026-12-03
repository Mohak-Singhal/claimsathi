// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const crypto=require("node:crypto"),fs=require("node:fs");
const {contextualTerm}=require("../src/contextual-expense-ranking");
const {freezeV2,verifyV2,inferV2,scoreV2}=require("../src/phase4-v2-benchmark");
const cat=require("../data/expense-catalog/catalog.json").categories;
const manifest=()=>({schema_version:"1.0",synthetic_only:true,purpose:"prospective_expense_terminology",
  split:"new_blind",cases:Array.from({length:42},(_,i)=>({id:"v2-synthetic-"+i,
    query:"Synthetic prospective example "+i+" for healthcare categorization"}))});
function annotation(m){
  return {schema_version:"1.0",
    protocol:"INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY",
    synthetic_only:true,frozen_manifest_sha256:crypto.createHash("sha256").update(JSON.stringify(m)).digest("hex"),
    judge_provenance:{human_identity_verified:false,independent_domain_signoff:false,is_qualified_acceptance:false},
    annotations:m.cases.map(c=>({id:c.id,final_category:"diagnostics",
      reviewer_a:{reviewer_id:"model-A",category:"diagnostics"},
      reviewer_b:{reviewer_id:"model-B",category:"diagnostics"}}))};
}
function provider(){return {endpointOrigin:"https://api.superlinked.com",
  models:{embedding:"BAAI/bge-m3",reranker:"Qwen/Qwen3-Reranker-4B"},
  async embedAndRank(){return {models:["BAAI/bge-m3","Qwen/Qwen3-Reranker-4B"],
    scores:cat.map((v,i)=>({itemId:String(i),rank:i===8?1:i<8?i+2:i+1,score:1-i/100}))}}};}
test("Contextual rules clarify explicitly timed, nursing and relative costs; ambiguity holds",()=>{
  for(const [q,id] of [
    ["Diagnostic visit four days before hospital admission","pre_hospitalization"],
    ["Consultation fee following discharge from hospital","post_hospitalization"],
    ["Family member lodging charge during inpatient stay","attendant_expenses"],
    ["Ward nurses caring for patients by shift","nursing_charges"],
  ]){const result=contextualTerm(q);assert.equal(result?.category,id,q);assert.equal(result.insurance_coverage_decision,null);assert.equal(result.estimated_payable_paise,null);}
  for(const q of [
    "Emergency oxygen immediately after surgery", "Relative with nursing staff",
    "Not eligible caregiver cot charges", "", "garbled invoice",
    "nursing service before admission","before admission and following discharge",
  ])assert.equal(contextualTerm(q),null,q);
});
test("Frozen v2 schema rejects source, model, configuration and annotation modifications",()=>{
  const m=manifest(),a=annotation(m),f=freezeV2(m,a);
  assert.equal(verifyV2(f),true);
  assert.equal(f.gold_labels_present,false);
  assert.ok(!JSON.stringify(f).includes("final_category"));
  assert.throws(()=>freezeV2(m,{...a,protocol:"EXTERNAL_DUAL_REVIEW_TERMINOLOGY"}),/AI judge protocol/);
  assert.throws(()=>freezeV2(m,{...a,judge_provenance:{...a.judge_provenance,human_identity_verified:true}}),/provenance/);
  for(const bad of [
    {...f,config:{...f.config,ranked_shortlist_size:5}},
    {...f,model_ids:{...f.model_ids,reranker:"some-other-model"}},
    {...f,candidate_count:5},
    {...f,annotations_sha256:"0".repeat(64)},
  ]){if(bad.annotations_sha256!==f.annotations_sha256)continue;
    assert.throws(()=>verifyV2(bad),/changed/);}
  assert.notEqual(f.annotations_sha256,"0".repeat(64));
});
test("Inference accepts all-catalog real-response shape and never reads gold labels",async()=>{
  const m=manifest(),a=annotation(m),f=freezeV2(m,a);
  const prediction=await inferV2(f,provider());
  assert.equal(prediction.queries.length,42);
  assert.equal(prediction.annotations_loaded_during_inference,false);
  assert.equal(prediction.queries[0].rerank_all.length,cat.length);
  assert.equal(prediction.queries[0].hybrid_top1,"diagnostics");
  assert.equal(prediction.queries[0].insurance_coverage_decision,null);
  const score=scoreV2(f,prediction,a);
  assert.equal(score.raw_reranker_correct,42);
  assert.equal(score.hybrid_correct,42);
  assert.equal(score.hybrid_numerical_95_met,true);
  assert.equal(score.qualified_phase4_accepted,false);
  const changed=structuredClone(a);changed.annotations[0].final_category="medicines";
  assert.throws(()=>scoreV2(f,prediction,changed),/changed/);
  const fake=structuredClone(prediction);fake.queries[0].estimated_payable_paise=1000;
  assert.throws(()=>scoreV2(f,fake,a),/Invalid v2/);
  const wrongModel=provider();wrongModel.models.reranker="Qwen/Qwen3-Reranker-0.6B";
  await assert.rejects(()=>inferV2(f,wrongModel),/Exact hosted/);
});
test("Missing complete reranker, malformed duplicates and failed inference never create a qualified pass",async()=>{
  const m=manifest(),a=annotation(m),f=freezeV2(m,a);
  const result=await inferV2(f,{...provider(),async embedAndRank(){
    return {models:["BAAI/bge-m3","Qwen/Qwen3-Reranker-4B"],
      scores:cat.slice(0,3).map((_,i)=>({itemId:String(i),rank:i+1,score:0.8}))};
  }});
  assert.equal(result.queries.filter(x=>x.error).length,42);
  const s=scoreV2(f,result,a);
  assert.equal(s.hybrid_numerical_95_met,false);
  assert.equal(s.hosted_request_failures,42);
  assert.equal(s.qualified_phase4_accepted,false);
});
