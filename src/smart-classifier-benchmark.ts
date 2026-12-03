// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline scorer ONLY. Never loads SIE credentials or sends labels to an inference endpoint.
// Historical synthetic labels and predictions must be separate files.
const crypto=require("node:crypto");
const catalog=require("../data/expense-catalog/catalog.json");
const known=new Set(catalog.categories.map(c=>c.id));
const digest=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
function validateGold(dataset){
 if(!dataset||dataset.synthetic_only!==true||!["heldout","new_blind","dev"].includes(dataset.split)||
   !Array.isArray(dataset.cases)||dataset.cases.length<1)throw Error("BENCHMARK_GOLD_INVALID");
 const ids=new Set();
 for(const c of dataset.cases){
  if(typeof c.id!=="string"||!c.id||ids.has(c.id)||typeof c.query!=="string"||
    c.query.trim().length<3||!known.has(c.expected))throw Error("BENCHMARK_GOLD_CASE_INVALID");
  ids.add(c.id);
 }
 return dataset;
}
function validatePredictions(predictions,dataset){
 if(!predictions||predictions.schema_version!=="1.0"||
   predictions.split!==dataset.split||typeof predictions.model!=="string"||
   predictions.model.length<3||!Array.isArray(predictions.cases)||
   predictions.dataset_sha256!==digest(dataset))
   throw Error("BENCHMARK_PREDICTION_PROTOCOL_MISMATCH");
 const valid=new Set(dataset.cases.map(c=>c.id)),seen=new Set();
 for(const c of predictions.cases){
  if(!c||typeof c.id!=="string"||!valid.has(c.id)||seen.has(c.id)||
    !["PREDICTED","ABSTAINED"].includes(c.status)||
    (c.status==="PREDICTED"?!known.has(c.category_id):c.category_id!==null))
    throw Error("BENCHMARK_PREDICTION_INVALID");
  seen.add(c.id);
 }
 // Explicitly treat missing cases as abstentions; never silently shrink denominator.
 return new Map(predictions.cases.map(c=>[c.id,c]));
}
function scoreModel(dataset,predictions){
 validateGold(dataset);
 if(!predictions)return {status:"PENDING_HOSTED_MODEL_PREDICTIONS",evaluated:0,
  expected_denominator:dataset.cases.length,independent_acceptance:false,
  dataset_sha256:digest(dataset),historical_exposed_synthetic_only:true};
 const mapped=validatePredictions(predictions,dataset);
 const rows=dataset.cases.map(c=>{
  const pred=mapped.get(c.id),chosen=pred?.status==="PREDICTED"?pred.category_id:null;
  return {id:c.id,expected:c.expected,predicted:chosen,
   status:chosen?"PREDICTED":pred?"ABSTAINED":"MISSING_PREDICTION",
   correct:chosen===c.expected};
 });
 const correct=rows.filter(x=>x.correct).length,covered=rows.filter(x=>x.predicted!==null).length;
 const classes=[...new Set(dataset.cases.map(c=>c.expected))].sort();
 const byCategory=classes.map(cat=>{
  const tp=rows.filter(x=>x.expected===cat&&x.predicted===cat).length;
  const fp=rows.filter(x=>x.expected!==cat&&x.predicted===cat).length;
  const fn=rows.filter(x=>x.expected===cat&&x.predicted!==cat).length;
  const precision=tp+fp?tp/(tp+fp):0;
  const recall=tp+fn?tp/(tp+fn):0;
  return {category_id:cat,support:tp+fn,true_positive:tp,false_positive:fp,false_negative:fn,
   precision,recall,f1:precision+recall?2*precision*recall/(precision+recall):0};
 });
 const denominator=rows.length;
 return {status:"RETROSPECTIVE_SYNTHETIC_SCORE_ONLY",
  model:predictions.model,split:dataset.split,denominator,correct,covered,
  abstentions:denominator-covered,missing_prediction_count:rows.filter(x=>x.status==="MISSING_PREDICTION").length,
  accuracy:correct/denominator,coverage:covered/denominator,
  macro_f1:byCategory.reduce((sum,c)=>sum+c.f1,0)/byCategory.length,
  by_category:byCategory,rows,
  model_claimed_95_percent_point_threshold:correct/denominator>=0.95,
  independent_acceptance:false,production_ready:false,
  labels_used_in_scoring_only:true,
  no_deployment_or_coverage_claim:true,synthetic_only:true,
  dataset_sha256:digest(dataset),predictions_sha256:digest(predictions),
  note:"Historical exposed synthetic labels are not a fresh blinded, independently adjudicated Phase 4 benchmark."};
}
module.exports={digest,validateGold,validatePredictions,scoreModel};
