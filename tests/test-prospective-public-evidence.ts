// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {distance,aggregate,verify}=require("../scripts/evaluate-independent-public-indic-ocr");
const {build}=require("../scripts/build-prospective-public-preview");
const root=PROJECT_ROOT;
test("20 genuinely public IndicDLP samples have independently authored reference labels",()=>{
 const report=verify(JSON.parse(fs.readFileSync(path.join(root,
  "docs/hackathon-submission/independent-public-indic-ocr-baseline.json"),"utf8")));
 assert.equal(report.dataset_license,"CC BY 4.0");
 assert.equal(report.dataset_revision,"a290507d248c6fab61fcf64bbd9f7a7f3c3384f7");
 assert.equal(report.independent_public_reference_labels,true);
 assert.equal(report.is_hospital_bill_dataset,false);
 assert.equal(report.sie_model_evaluated,false);
 assert.equal(report.new_hosted_sie_calls,0);
 assert.equal(report.overall.sample_count,20);
 assert.equal(report.overall.character_errors,238);
 assert.equal(report.overall.reference_characters,4924);
 assert.equal(report.overall.word_errors,132);
 assert.equal(report.overall.reference_words,881);
 assert.equal(report.records.filter(x=>x.language==="English").length,10);
 assert.equal(report.records.filter(x=>x.language==="Hindi").length,10);
});
test("no public source images or copyrighted transcriptions are rehosted as the benchmark",()=>{
 const report=verify(JSON.parse(fs.readFileSync(path.join(root,
  "docs/hackathon-submission/independent-public-indic-ocr-baseline.json"),"utf8")));
 assert.equal(report.raw_source_images_retained,false);
 assert.ok(report.records.every(x=>x.image_bytes_not_retained &&
   x.raw_reference_and_prediction_not_retained &&
   x.reference_text_sha256.length===64 &&
   x.predicted_text_sha256.length===64));
});
test("real public OCR result accurately recomputes every CER and WER total",()=>{
 const report=verify(JSON.parse(fs.readFileSync(path.join(root,
  "docs/hackathon-submission/independent-public-indic-ocr-baseline.json"),"utf8")));
 assert.deepEqual(aggregate(report.records),report.overall);
 assert.equal(report.overall.character_error_rate,238/4924);
 assert.equal(report.overall.word_error_rate,132/881);
});
test("character edit distance handles Devanagari symbols and word insertions",()=>{
 assert.equal(distance("अ", "अ"),0);
 assert.equal(distance("क", "ख"),1);
 assert.equal(distance("हिन्दी", "हिंदी"),2);
 assert.equal(distance(["two","words"],["two","extra","words"]),1);
});
test("read-only public preview hashes images and contains the original failure",()=>{
 const preview=build();
 assert.equal(preview.image_cases.length,3);
 assert.equal(preview.policy_cases.length,3);
 assert.equal(preview.image_cases[0].status,"EXTRACTION_HOLD");
 assert.equal(preview.image_cases[0].reason,"IMAGE_OCR_TOTAL_MISMATCH");
 assert.match(preview.image_cases[0].actual_local_vision_ocr_transcript,/LAB TESTS\s+1518 \.00/);
 assert.equal(preview.image_cases[1].metrics.all_image_fields_exact,true);
 assert.equal(preview.new_hosted_superlinked_calls,0);
 assert.equal(preview.automatic_insurer_submission,false);
});
test("public preview deterministically matches its frozen reviewed evidence JSON",()=>{
 const preview=build();
 const read=JSON.parse(fs.readFileSync(path.join(root,
  "public/hackathon-prospective-evidence.json"),"utf8"));
 assert.deepEqual(read,preview);
 const conflict=preview.policy_cases.find(x=>x.id==="B2");
 assert.equal(conflict.status,"CONFLICTING_SOURCE_EVIDENCE_HOLD");
 assert.equal(conflict.conflicting_evidence,true);
 assert.ok(conflict.source_pages.every(p=>p.citation_verified));
});
test("judges' browser panel is static safe DOM and makes no hosted inference calls",()=>{
 const html=fs.readFileSync(path.join(root,"public/hackathon-demo.html"),"utf8");
 const js=fs.readFileSync(path.join(root,"public/hackathon-prospective-evidence.js"),"utf8");
 for(const id of ["prospective-evidence-lab","prospective-original-image",
  "prospective-image-case","prospective-policy-case","prospective-policy-evidence"])
  assert.ok(html.includes('id="'+id+'"'),id);
 assert.match(js,/fetch\("\/hackathon-prospective-evidence.json"/);
 assert.match(js,/\.textContent=/);
 assert.doesNotMatch(js,/innerHTML/);
 assert.doesNotMatch(js,/api\.superlinked\.com|SIE_API_KEY|token\s*=/);
});
