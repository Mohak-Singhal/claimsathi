// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

// Keep numeric acceptance, conditional high-quality performance, and external
// independent validation separate. A low-quality exclusion must never inflate
// the all-strata accuracy gate.
const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const THRESHOLDS = Object.freeze({
  precision: 0.95, recall: 0.95, f1: 0.95,
  document_reconciliation: 0.99, provenance: 1,
  independent_review_required: true,
});
const sha256 = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
function aggregate(metrics) {
  const tp=metrics.reduce((s,x)=>s+x.true_positive,0);
  const fp=metrics.reduce((s,x)=>s+x.false_positive,0);
  const fn=metrics.reduce((s,x)=>s+x.false_negative,0);
  const precision=tp+fp?tp/(tp+fp):0,recall=tp+fn?tp/(tp+fn):0;
  return {true_positive:tp,false_positive:fp,false_negative:fn,precision,recall,f1:precision+recall?2*precision*recall/(precision+recall):0};
}
function result(evaluation, options={}) {
  if(!evaluation||!Array.isArray(evaluation.fixtures)||!evaluation.fixtures.length||evaluation.synthetic_only!==true)
    throw Error("Synthetic OCR evaluation with source fixtures required");
  const docs=evaluation.fixtures;
  const metricNames=["description","quantity","unit_price_paise","discount_paise","tax_paise","reported_total_paise"];
  const all=aggregate(docs.map(d=>d.line_item_detection));
  const high=docs.filter(d=>!/(low_resolution|degraded|unreadable)/i.test(d.quality_stratum||""));
  const low=docs.filter(d=>!high.includes(d));
  const highLine=aggregate(high.map(d=>d.line_item_detection));
  const fieldScores=Object.fromEntries(metricNames.map(field=>[field,aggregate(docs.map(d=>d.extraction_metrics[field]))]));
  const highFieldScores=Object.fromEntries(metricNames.map(field=>[field,aggregate(high.map(d=>d.extraction_metrics[field]))]));
  const n=docs.length,exactTotals=docs.filter(d=>d.reconciliation_metrics.item_sum_exact&&d.reconciliation_metrics.stated_total_exact).length;
  const qualityThresholdMet=m=>m.precision>=THRESHOLDS.precision&&m.recall>=THRESHOLDS.recall&&m.f1>=THRESHOLDS.f1;
  const allStrataPassed=qualityThresholdMet(all)&&Object.values(fieldScores).every(qualityThresholdMet)&&
    exactTotals/n>=THRESHOLDS.document_reconciliation&&evaluation.reconciliation.provenance_valid&&
    evaluation.reconciliation.no_silent_corrections;
  // This is an *auxiliary* diagnostic only, NOT a shortcut to numeric pass.
  const eligibleConditionalPassed=high.length>0&&qualityThresholdMet(highLine)&&
    Object.values(highFieldScores).every(qualityThresholdMet)&&
    high.every(d=>d.reconciliation_metrics.item_sum_exact&&d.reconciliation_metrics.stated_total_exact);
  const verdict={
    schema_version:"1.0",
    source_corpus_sha256:evaluation.corpus_sha256,models:evaluation.model_id,
    synthetic_only:true,annotation_independence_verified:false,
    numeric_ocr_gate:allStrataPassed?"PASS":"FAIL",
    independent_production_gate:"UNVERIFIED",
    production_release_approved:false,
    thresholds:THRESHOLDS,
    all_strata:{documents:n,lines:all,fields:fieldScores,exact_document_totals:exactTotals,exact_document_total_rate:exactTotals/n},
    eligible_quality_diagnostic:{documents:high.length,total_documents:n,
      coverage_rate:high.length/n,conditional_line_metrics:highLine,
      conditional_fields:highFieldScores,conditional_quality_pass:eligibleConditionalPassed,
      disclaimer:"Coverage and rejected documents remain included in the mandatory all-strata numeric gate."},
    excluded_from_conditional_metrics:low.map(d=>({id:d.id,quality_stratum:d.quality_stratum,
      review_required:d.review_required,reason:"low_quality_requires_rescan_or_manual_entry"})),
    source_integrity:{provenance_valid:evaluation.reconciliation.provenance_valid,
      no_silent_corrections:evaluation.reconciliation.no_silent_corrections},
    independent_validation_requirements:[
      "lawfully sourced representative real hospital documents with explicit processing authority",
      "qualified non-engineering domain reviewers and external identity verification",
      "frozen double-blind labels with independent disagreement adjudication",
      "independent sample-size and sampling-plan approval",
      "privacy/security/data-retention approval and release sign-off",
    ],
  };
  return verdict;
}
function run(argv=process.argv.slice(2)) {
  if(argv.length!==2)throw Error("Usage: node phase5a-gate-report.js <existing-evaluation.json> <new-gate-report.json>");
  const [input,output]=argv;
  const real=path.resolve(input),target=path.resolve(output);
  const work=path.resolve(PROJECT_ROOT,"work")+path.sep;
  if(!real.startsWith(work)||!target.startsWith(work)||fs.existsSync(target))
    throw Error("Existing evaluation and new output must be under ignored work/ and output cannot exist");
  const source=fs.readFileSync(real);
  const value=result(JSON.parse(source.toString()));
  value.evaluation_sha256=sha256(source);
  fs.writeFileSync(target,JSON.stringify(value,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log("Numeric gate:",value.numeric_ocr_gate,"conditional quality pass:",value.eligible_quality_diagnostic.conditional_quality_pass,"independent gate:",value.independent_production_gate);
}
if(require.main===module)try{run()}catch(e){console.error(String(e.message).slice(0,160));process.exitCode=1}
module.exports={result,aggregate};
