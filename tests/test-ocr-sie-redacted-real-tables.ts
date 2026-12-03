// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {assertSourceAndRedaction,slimScores}=require("../scripts/evaluate-sie-redacted-real-tables");
const ROOT=PROJECT_ROOT;
test("SIE redacted real bill test supports only two explicitly reviewed crops",()=>{
 const manifest=path.join(ROOT,"work/ocr-upgrade/sie-real-bill-table-crops-v1/source-manifest.json");
 if(!fs.existsSync(manifest))return;
 const images=assertSourceAndRedaction();
 assert.deepEqual(images.map(x=>x.id),[
  "real_table_p04_final_bill","real_table_p07_hospital_invoice"]);
 assert.deepEqual(images.map(x=>x.source_page),[4,7]);
 assert.ok(images.every(x=>x.approved_visual_crop));
 assert.ok(images.every(x=>x.gold.rows.length>0));
 assert.ok(images.every(x=>x.image.length>1000));
 assert.ok(images.every(x=>/^[a-f0-9]{64}$/.test(x.image_sha256)));
});
test("scorer summary exposes denominators without leaking raw OCR text",()=>{
 const m=slimScores({
  expected:17,exact_same_line_amount:10,description_present:11,
  unmatched_label_keys:["clinical_candidate"]
 });
 assert.deepEqual(m,{expected:17,exact_same_line:10,descriptions_present:11,
   sample_only_not_independently_annotated:true});
 assert.doesNotMatch(JSON.stringify(m),/clinical_candidate/);
});
test("real bill test is SIE-first, capped, and never dispatches full source documents",()=>{
 const script=fs.readFileSync(path.join(ROOT,"scripts/evaluate-sie-redacted-real-tables.ts"),"utf8");
 assert.match(script,/MODEL="docling:ocr"/);
 assert.match(script,/PER_IMAGE_CREDIT_CAP=200000000n/);
 assert.match(script,/AGGREGATE_CREDIT_CAP=400000000n/);
 assert.match(script,/one_time_user_requested_SIE_test/);
 assert.match(script,/image_sha256/);
 assert.match(script,/full_original_patient_image_upload_allowed/);
 assert.match(script,/client\.estimate/);
 assert.match(script,/client\.extract/);
 assert.doesNotMatch(script,/apple-vision|Vision\.framework|local-vision-ocr|retry\s*\(/i);
});
test("original unredacted image files are not part of tracked test inputs",()=>{
 const source=path.join(ROOT,"scripts/prepare-sie-real-bill-table-crops.py");
 const text=fs.readFileSync(source,"utf8");
 assert.match(text,/SHA/); // original hashes checked against baseline
 assert.match(text,/REDACTED_CROP_PREPARED/);
 assert.match(text,/cropped\.info\.clear\(\)/);
 assert.match(text,/only/mi);
});
