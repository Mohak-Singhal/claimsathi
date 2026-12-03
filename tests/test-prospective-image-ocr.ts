// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {parseText,scoreAgainstReference,SHA}=require("../src/prospective-image-ocr");
const {verifyCorpus,verifyRecorded}=require("../scripts/evaluate-prospective-image-ocr");
const root=PROJECT_ROOT;
test("all 16 prospective synthetic image files are hashed and non-private",()=>{
 const {manifest}=verifyCorpus();
 assert.equal(manifest.synthetic_only,true);
 assert.equal(manifest.private_patient_images_used,false);
 assert.equal(manifest.authored_before_model_ocr,true);
 assert.equal(manifest.cases.filter(x=>x.split==="heldout").length,12);
 assert.equal(new Set(manifest.cases.map(x=>x.source_image_sha256)).size,16);
});
test("heldout first-pass native Vision OCR results are recorded without hiding failures",()=>{
 const report=verifyRecorded();
 assert.equal(report.genuine_rendered_image_ocr_performed,true);
 assert.equal(report.new_hosted_sie_calls,0);
 assert.equal(report.heldout.image_count,12);
 assert.equal(report.heldout.fully_exact_images,11);
 assert.equal(report.heldout.structured_for_human_review,11);
 assert.equal(report.heldout.exact_description_amount_pairs,51);
 assert.equal(report.heldout.expected_description_amount_pairs,57);
 assert.equal(report.heldout.structured_with_undetected_label_difference,0);
 assert.equal(report.heldout.unsafe_automatically_approved_export_count,0);
 assert.equal(report.release_gate_real_world_ocr_accuracy_passed,false);
});
test("the actual failed image has an OCR spacing error and stays held",()=>{
 const report=verifyRecorded();
 const row=report.results.find(r=>r.id==="heldout-01-clean-mono");
 assert.equal(row.observed_error,"IMAGE_OCR_TOTAL_MISMATCH");
 assert.match(row.local_vision_ocr_text,/LAB TESTS\s+1518 \.00/);
 assert.equal(row.recognized_invoice,null);
 assert.equal(row.metrics.all_image_fields_exact,false);
});
test("recorded native OCR transcript hashes all match their exact stored text",()=>{
 const report=verifyRecorded();
 for(const row of report.results)
  assert.equal(row.local_vision_ocr_sha256,SHA(Buffer.from(row.local_vision_ocr_text)));
});
test("a complete fictional bill is only prepared for HUMAN review; no insurer export",()=>{
 const report=verifyRecorded();
 const row=report.results.find(r=>r.id==="heldout-02-two-column");
 assert.equal(row.metrics.all_image_fields_exact,true);
 const p=parseText(row.local_vision_ocr_text);
 assert.equal(p.status,"LOCAL_IMAGE_OCR_STRUCTURED_REVIEW_REQUIRED");
 assert.equal(p.human_source_visual_confirmation_required,true);
 assert.equal(p.ready_for_insurer_submission,false);
 assert.equal(p.local_export_approved,false);
 assert.equal(p.insurer_payable_paise,null);
 assert.equal(p.new_sie_calls,0);
 assert.equal(p.outgoing_insurer_message,null);
});
test("malformed image OCR never guesses amount, reference or source marker",()=>{
 const report=verifyRecorded();
 const good=report.results.find(x=>x.id==="development-01-clean-mono").local_vision_ocr_text;
 const changes=[
  [good.replace("FICTIONAL HOSPITAL BILL","HOSPITAL BILL"),/IMAGE_OCR_SYNTHETIC_MARKER_MISSING/],
  [good.replace(/Bill ref FS\/D\/26-101/,"Bill ref REAL-PATIENT-001"),/IMAGE_OCR_REFERENCE_INVALID/],
  [good.replace(/TOTAL\s+11221\.00/,"TOTAL 1.00"),/IMAGE_OCR_TOTAL_MISMATCH/],
  [good.replace(/TOTAL\s+11221\.00/,"TOTAL 11,221"),/IMAGE_OCR_AMBIGUOUS_AMOUNT/],
  [good.replace(/MEDICINES\s+1232\.00/,"MEDICINES 1e6"),/IMAGE_OCR_TOTAL_MISMATCH/],
 ];
 for(const [txt,code] of changes)
  assert.throws(()=>parseText(txt),code);
});
test("image parser rejects appended monetary line after total, duplicate totals and PII-like reference",()=>{
 const r=verifyRecorded().results.find(x=>x.id==="development-01-clean-mono");
 const base=r.local_vision_ocr_text;
 const lines=base.split("\n");
 const after=base+"DRESSING  100.00\n";
 assert.throws(()=>parseText(after),/IMAGE_OCR_TRAILING_FINANCIAL_ROW/);
 const duplicate=base+"TOTAL 11221.00\n";
 assert.throws(()=>parseText(duplicate),/IMAGE_OCR_MULTIPLE_TOTALS/);
 const noRef=base.replace(/Bill ref[^\n]+\n/,"");
 assert.throws(()=>parseText(noRef),/IMAGE_OCR_REFERENCE_MISSING_OR_DUPLICATE/);
});
test("scorer is separate from text parser and detects a label mismatch despite balanced OCR",()=>{
 const src=verifyRecorded().results.find(x=>x.id==="development-01-clean-mono");
 const p=parseText(src.local_vision_ocr_text);
 const expected=verifyCorpus().manifest.cases.find(x=>x.id===src.id);
 assert.equal(scoreAgainstReference(p,expected).all_image_fields_exact,true);
 const changed=structuredClone(expected);
 changed.items[0].amount_rupees="999.00";
 assert.equal(scoreAgainstReference(p,changed).all_image_fields_exact,false);
 assert.equal(scoreAgainstReference(p,changed).structured_but_not_exact,true);
});
test("Vision adapter is offline local and never receives reference labels",()=>{
 const script=fs.readFileSync(path.join(root,
  "scripts/evaluate-prospective-image-ocr.ts"),"utf8");
 const adapter=fs.readFileSync(path.join(root,"scripts/local-vision-ocr.swift"),"utf8");
 assert.match(script,/execFileSync\(bin,\[imagePath\]/);
 assert.match(script,/scoreAgainstReference\(parsed,sample\)/);
 assert.match(adapter,/VNRecognizeTextRequest/);
 assert.doesNotMatch(adapter,/URLSession|URLRequest|fetch\(/);
 assert.doesNotMatch(script,/SIE_API_KEY|invokeSIE|openai\.com\/api/);
});
