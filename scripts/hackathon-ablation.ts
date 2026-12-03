// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Read-only ablation of the FROZEN hosted SIE synthetic held-out benchmark.
 * This script does not request model inference, relabel examples or select a
 * threshold after inspection. It reports the observed negative examples too.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const source=path.join(__dirname,"..","data","evals","insurance-intelligence","sie-expense-results.json");
function summarize(cases,field){
 const attempts=cases.filter(c=>typeof c[field]==="string");
 const correct=attempts.filter(c=>c[field]===c.expected);
 return {attempted:attempts.length,correct:correct.length,total:cases.length,
  accuracy_percent:Number((100*correct.length/cases.length).toFixed(1)),
  errors:attempts.filter(c=>c[field]!==c.expected).map(c=>({
   id:c.id,reference:c.query,expected:c.expected,got:c[field]
  }))};
}
function run(){
 const bytes=fs.readFileSync(source);
 const original=JSON.parse(bytes.toString("utf8"));
 if(original.synthetic_only!==true ||
   !Array.isArray(original.splits?.heldout?.cases) ||
   original.splits.heldout.cases.length!==42)
  throw Error("HACKATHON_ABLATION_FROZEN_HELDOUT_INVALID");
 const cases=original.splits.heldout.cases;
 const out={
  title:"ClaimSathi frozen synthetic 42-case terminology matching ablation",
  source_sha256:crypto.createHash("sha256").update(bytes).digest("hex"),
  evaluation:"HISTORICAL_HOSTED_RUN_NO_NEW_INFERENCE",
  data_scope:"synthetic_inspected_heldout_not_independent_real_bill",
  source_label:"one frozen 42-item heldout set",
  metrics:{
   exact_alias:summarize(cases,"exact_alias"),
   lexical_token_overlap:summarize(cases,"lexical_top1"),
   sie_dense:summarize(cases,"sie_dense_top1"),
   sie_reranker:summarize(cases,"sie_rerank_top1")
  },
  top_one_rerank_lift_vs_lexical_percentage_points:0,
  selection_rule:"Unknown or disagreeing categories must abstain and ask for a person.",
  raw_sie_scores_calibrated_probabilities:false,
  insurance_coverage_decisions_measured:false,
  production_accuracy_claimed:false,
  new_paid_sie_calls:0
 };
 out.top_one_rerank_lift_vs_lexical_percentage_points=Number(
  (out.metrics.sie_reranker.accuracy_percent -
   out.metrics.lexical_token_overlap.accuracy_percent).toFixed(1));
 return out;
}
if(require.main===module){
 const result=run();
 const target=path.join(__dirname,"..","docs","hackathon-submission","matching-ablation.json");
 fs.writeFileSync(target,JSON.stringify(result,null,2)+"\n");
 console.log(JSON.stringify({heldout:42,
  lexical_correct:result.metrics.lexical_token_overlap.correct,
  sie_rerank_correct:result.metrics.sie_reranker.correct,
  lift_pp:result.top_one_rerank_lift_vs_lexical_percentage_points,
  negative_examples:result.metrics.sie_reranker.errors.length,
  new_paid_calls:0,output:target}));
}
module.exports={run};
