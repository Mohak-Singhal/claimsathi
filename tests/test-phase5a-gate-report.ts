// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Deterministic synthetic test doubles. No ignored hosted evidence dependency.
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {result}=require("../src/phase5a-gate-report");
const FIELDS=["description","quantity","unit_price_paise","discount_paise","tax_paise","reported_total_paise"];
const counts=(tp,fp,fn)=>{
  const precision=tp+fp?tp/(tp+fp):0,recall=tp+fn?tp/(tp+fn):0;
  return {true_positive:tp,false_positive:fp,false_negative:fn,precision,recall,f1:precision+recall?2*precision*recall/(precision+recall):0};
};
function makeSyntheticResult(){
  const fixtures=["clean_rasterized_pdf","clean_photo","rotated_90_degrees","low_resolution_260px"].map((quality_stratum,i)=>{
    const good=i<3;
    return {id:"test-double-"+i,quality_stratum,status:good?"MEASURED":"SOURCE_QUALITY_HOLD",
      line_item_detection:counts(good?2:0,0,good?0:2),
      extraction_metrics:Object.fromEntries(FIELDS.map(f=>[f,counts(good?2:0,0,good?0:2)])),
      reconciliation_metrics:{item_sum_exact:good,stated_total_exact:good},
      review_required:true};
  });
  return {synthetic_only:true,corpus_sha256:"f".repeat(64),model_id:"offline-test-double",fixtures,
    reconciliation:{provenance_valid:true,no_silent_corrections:true}};
}
test("all-strata gate cannot discard low resolution from recall denominator",()=>{
  const gate=result(makeSyntheticResult());
  assert.equal(gate.numeric_ocr_gate,"FAIL");
  assert.equal(gate.all_strata.lines.recall,0.75);
  assert.equal(gate.all_strata.exact_document_totals,3);
  assert.equal(gate.eligible_quality_diagnostic.conditional_quality_pass,true);
  assert.equal(gate.eligible_quality_diagnostic.coverage_rate,0.75);
  assert.equal(gate.excluded_from_conditional_metrics.length,1);
  assert.equal(gate.independent_production_gate,"UNVERIFIED");
  assert.equal(gate.production_release_approved,false);
});
test("even perfect synthetic labels cannot independently validate production",()=>{
  const sample=makeSyntheticResult();
  for(const doc of sample.fixtures){
    doc.line_item_detection=counts(2,0,0);
    for(const field of FIELDS)doc.extraction_metrics[field]=counts(2,0,0);
    doc.reconciliation_metrics.item_sum_exact=true;
    doc.reconciliation_metrics.stated_total_exact=true;
  }
  const gate=result(sample);
  assert.equal(gate.numeric_ocr_gate,"PASS");
  assert.equal(gate.independent_production_gate,"UNVERIFIED");
  assert.equal(gate.production_release_approved,false);
});
test("non-synthetic or invalid evidence cannot pass synthetic engineering report",()=>{
  assert.throws(()=>result({synthetic_only:false,fixtures:[]}),/Synthetic OCR evaluation/);
});
