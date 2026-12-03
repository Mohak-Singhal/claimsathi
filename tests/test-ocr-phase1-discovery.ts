// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  frozenBaseline, modelMetadata, quoteSummary, choiceStatus, renderReport,
  ALL_MODELS, IMAGE_MODELS, sha
} = require("../scripts/evaluate-ocr-phase1");
const ROOT = PROJECT_ROOT;
const manifestBytes = fs.readFileSync(path.join(ROOT,
  "work/phase5a/holdout-v6/manifest.json"));
const archiveBytes = fs.readFileSync(path.join(ROOT,
  "work/phase5a/final-unseen-v6.json"));
test("Phase 1 frozen baseline independently verifies every original source byte and metric", () => {
  const x = frozenBaseline(manifestBytes, archiveBytes, p => fs.readFileSync(p));
  assert.equal(x.document_count, 4);
  assert.equal(x.exact_expected_rows, 8);
  assert.deepEqual([x.true_positive,x.false_positive,x.false_negative],[6,0,2]);
  assert.equal(x.recall, 0.75);
  assert.equal(x.f1, 12 / 14);
  assert.equal(x.quality_hold_count, 1);
  assert.equal(x.exact_document_item_sums, 3);
  assert.equal(x.exact_document_stated_totals, 3);
  assert.equal(x.independent_patient_bill_benchmark, false);
  assert.equal(x.fixtures.length, 4);
  assert.ok(x.fixtures.every(r=>r.source_sha256.length===64));
  assert.equal(x.manifest_sha256,sha(manifestBytes));
});
test("Phase 1 source changes and journal inconsistencies abort; never rebase benchmarks", () => {
  assert.throws(()=>frozenBaseline(Buffer.from(manifestBytes.toString().replace(
    /\"schema_version\"/, "\"schema_version_invalid\"")),archiveBytes,p=>fs.readFileSync(p)),
    /MANIFEST_SHA_MISMATCH/);
  assert.throws(()=>frozenBaseline(manifestBytes,archiveBytes,
    ()=>Buffer.from("a fake image")) ,/FIXTURE_HASH_CHANGED/);
  const mutated=JSON.parse(archiveBytes);
  mutated.line_item_detection.true_positive++;
  assert.throws(()=>frozenBaseline(manifestBytes,Buffer.from(JSON.stringify(mutated)),
    p=>fs.readFileSync(p)),/METRICS_INCONSISTENT/);
  const mut2=JSON.parse(archiveBytes);
  mut2.reconciliation.item_sum_exact=4;
  assert.throws(()=>frozenBaseline(manifestBytes,Buffer.from(JSON.stringify(mut2)),
    p=>fs.readFileSync(p)),/TOTALS_INCONSISTENT/);
});
test("Phase 1 capability mapping does not mistake catalogue presence for live inference", () => {
  const m=modelMetadata("Qwen/Qwen3.5-4B",{
    name:"Qwen/Qwen3.5-4B",state:"available",inputs:["text","image"],
    outputs:["tokens"],profiles:{default:{}},revision:"sha-public-model",
    capabilities:{grammar:["json_schema","regex"]}
  });
  assert.equal(m.status,"AVAILABLE_METADATA_ONLY");
  assert.equal(m.json_schema_capable,true);
  assert.equal(m.model_revision,"sha-public-model");
  assert.deepEqual(m.inputs,["text","image"]);
  assert.equal(modelMetadata("zai-org/GLM-OCR",{
    name:"different",state:"available"}).status,"MODEL_DETAILS_NOT_VERIFIED");
  const unavail=modelMetadata("zai-org/GLM-OCR",{
    name:"zai-org/GLM-OCR",state:"not_loaded",inputs:["image"]
  });
  assert.equal(unavail.status,"NOT_CURRENTLY_AVAILABLE");
  assert.equal(unavail.json_schema_capable,false);
});
test("nonbillable quote is conservative and does not report billed usage", () => {
  const q=quoteSummary("zai-org/GLM-OCR",{items:[{images:[{data:"public",format:"png"}]}]},
    {estimated_credits_decimal:"25.000000",rate_book_version:"public-v1"},"public");
  assert.equal(q.status,"NONBILLABLE_ROUTE_AND_RATE_QUOTED");
  assert.equal(q.conservative_credits_ceiling,"25.000000");
  assert.equal(q.inference_dispatched,false);
  assert.equal(q.charged_credits,0);
  assert.equal(q.request_sha256.length,64);
  for(const value of ["nan",-5,Infinity]) {
    const x=quoteSummary("m",{}, {estimated_credits_decimal:value},"public");
    assert.equal(x.status,"INVALID_OR_UNBOUNDED_QUOTE");
  }
});
test("complete catalogue and quotes cannot elevate production acceptance", () => {
  const models=Object.fromEntries(ALL_MODELS.map(x=>[x,{status:"AVAILABLE_METADATA_ONLY"}]));
  const quotes=Object.fromEntries(ALL_MODELS.map(x=>[x,{
    status:"NONBILLABLE_ROUTE_AND_RATE_QUOTED",
    conservative_credits_ceiling:"10"
  }]));
  const baseline={true_positive:6,false_negative:2,document_count:4};
  const validation=choiceStatus(models,quotes,{basis:"ranked"},baseline);
  assert.equal(validation.baseline_verified,true);
  assert.equal(validation.primary_models_routable_and_quoted,true);
  assert.equal(validation.provider_has_comparative_ocr_evidence,true);
  assert.equal(validation.genuine_indian_bill_accuracy_verified,false);
  assert.equal(validation.fully_signed_off_for_production,false);
  assert.equal(validation.new_hosted_ocr_images_measured,0);
  const report={phase1_status:"ENGINEERING_ONLY",baseline:{
    true_positive:6,false_positive:0,false_negative:2,exact_expected_rows:8,
    document_count:4,precision:1,recall:0.75,f1:0.85714,
    exact_document_item_sums:3,exact_document_stated_totals:3,
    manifest_sha256:"a".repeat(64),report_sha256:"b".repeat(64)
  },models,quotes,provider_recommendation:{basis:"ranked",
    fast:{runtime_id:"docling:ocr"},best:{runtime_id:"lightonai/LightOnOCR-2-1B"}}};
  const md=renderReport(report);
  assert.match(md,/phase 1/i);
  assert.match(md,/not clinical or production approval/i);
  assert.match(md,/zero/i);
  assert.match(md,/NOT newly measured/);
  assert.equal(IMAGE_MODELS.length,3);
});