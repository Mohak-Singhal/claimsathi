#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Actually executes macOS Vision against a NEW 16-image fictional PNG corpus.
 * The Vision subprocess gets ONLY the image path, not the reference labels.
 * Do not confuse this with hosted SIE calls, real bills, or blinded clinicians.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const {parseText,scoreAgainstReference,SHA}=require("../src/prospective-image-ocr");
const ROOT=path.resolve(__dirname,"..");
const DIR=path.join(ROOT,"data","evals","prospective-fictional-vision");
const LABELS=path.join(DIR,"reference-labels.json");
const OUTPUT=path.join(ROOT,"docs","hackathon-submission",
 "prospective-local-vision-image-results.json");
function verifyCorpus(){
 const bytes=fs.readFileSync(LABELS);
 const manifest=JSON.parse(bytes);
 if(manifest.schema!=="claimsathi-prospective-fictional-image-ocr-v1" ||
   manifest.synthetic_only!==true||manifest.private_patient_images_used!==false||
   manifest.independently_sourced_hospital_bills!==false||
   manifest.cases.length!==16)throw Error("PROSPECTIVE_CORPUS_INVALID");
 const hashes=new Set();
 for(const sample of manifest.cases){
  if(!/^(development|heldout)-\d{2}-(clean-mono|two-column|light-scan|low-res)$/.test(sample.id)||
    sample.source_file!==sample.id+".png" ||
    !/^[0-9a-f]{64}$/.test(sample.source_image_sha256)||
    hashes.has(sample.source_image_sha256))
   throw Error("PROSPECTIVE_SAMPLE_ID_OR_HASH_INVALID");
  hashes.add(sample.source_image_sha256);
  const img=path.join(DIR,sample.source_file);
  if(!fs.statSync(img).isFile()||SHA(fs.readFileSync(img))!==sample.source_image_sha256)
   throw Error("PROSPECTIVE_IMAGE_HASH_MISMATCH");
 }
 return {manifest,manifest_sha256:SHA(bytes)};
}
function stats(records){
 const total=records.length;
 const count=k=>records.filter(x=>x.metrics[k]===true).length;
 const refs=count("field_invoice_reference_exact");
 const sums=count("field_total_exact");
 const exact=count("all_image_fields_exact");
 const structured=records.filter(x=>x.recognized_invoice!==null).length;
 const expected=records.reduce((s,x)=>s+x.metrics.expected_line_count,0);
 const exactPairs=records.reduce((s,x)=>s+x.metrics.line_description_amount_pairs_exact,0);
 const wrongButStructured=records.filter(x=>x.metrics.structured_but_not_exact).length;
 return {
  image_count:total,
  image_sha256_verified:total,
  exact_references:refs,
  exact_totals:sums,
  exact_description_amount_pairs:exactPairs,
  expected_description_amount_pairs:expected,
  fully_exact_images:exact,
  structured_for_human_review:structured,
  unsafe_automatically_approved_export_count:0,
  structured_with_undetected_label_difference:wrongButStructured,
  image_field_strict_exact_rate:total?exact/total:null,
  line_pair_exact_rate:expected?exactPairs/expected:null,
  automatic_insurer_submission_count:0
 };
}
function compile(){
 const bin=path.join(ROOT,"work","prospective-vision-benchmark","vision-ocr");
 const source=path.join(ROOT,"scripts","local-vision-ocr.swift");
 fs.mkdirSync(path.dirname(bin),{recursive:true,mode:0o700});
 if(!fs.existsSync(bin)){
  execFileSync("swiftc",["-O",source,"-o",bin],{timeout:120000,stdio:"pipe"});
 }
 return bin;
}
function evaluate(mode){
 if(process.platform!=="darwin")throw Error("LOCAL_MACOS_VISION_REQUIRED");
 if(!["--development","--execute"].includes(mode))
  throw Error("PROSPECTIVE_MODE_REQUIRED");
 const {manifest,manifest_sha256}=verifyCorpus();
 const bin=compile();
 const cases=manifest.cases.filter(c=>mode==="--execute"||c.split==="development");
 const results=[];
 for(const sample of cases){
  const imagePath=path.join(DIR,sample.source_file);
  let raw="",error=null,parsed=null;
  try{
   raw=execFileSync(bin,[imagePath],{
    encoding:"utf8",timeout:20000,maxBuffer:1024*1024
   });
   try{parsed=parseText(raw);}
   catch(e){error=e.message;}
  }catch(e){error=e.message?.includes("timed out")?
    "LOCAL_VISION_TIMEOUT":"LOCAL_VISION_FAILED";}
  const metrics=scoreAgainstReference(parsed,sample);
  const record={
   id:sample.id,split:sample.split,render_style:sample.style,
   image_sha256:sample.source_image_sha256,
   local_model:"APPLE_VISION_RECOGNIZE_TEXT_ACCURATE_EN_US",
   local_vision_ocr_text:raw,
   local_vision_ocr_sha256:SHA(Buffer.from(raw,"utf8")),
   observed_error:error,
   recognized_invoice:parsed,
   metrics,external_sie_calls:0,
   financial_commitment:false,
   actual_insurer_coverage_decision:null
  };
  results.push(record);
  console.log("MEASURED_IMAGE",sample.id,
    parsed?"REVIEW_STRUCTURED":"REVIEW_HOLD",
    "EXACT_FIELDS",metrics.all_image_fields_exact,
    "PAIRS",metrics.line_description_amount_pairs_exact+"/"+metrics.expected_line_count,
    "REASON",error||"none");
 }
 const report={
  schema:"claimsathi-real-local-vision-prospective-report-v1",
  origin:"DIRECT_LOCAL_VISION_INFERENCE_ON_NEW_SYNTHETIC_PNG_IMAGES",
  generated_reference_manifest_sha256:manifest_sha256,
  source_generator_seed:manifest.generator_seed,
  image_labels_visible_to_ocr_adapter:false,
  generated_images_independently_sourced:false,
  generated_labels_independently_human_annotated:false,
  new_hosted_sie_calls:0,private_patient_files_used:0,
  genuine_rendered_image_ocr_performed:true,
  synthetic_only:true,
  provider:"Mac Apple Vision offline",
  environment:"macOS local Vision compiled from included Swift adapter",
  release_gate_real_world_ocr_accuracy_passed:false,
  external_insurer_submission_allowed:false,
  development:stats(results.filter(x=>x.split==="development")),
  heldout:stats(results.filter(x=>x.split==="heldout")),
  failures_are_disclosed:true,
  results,
  caveats:[
   "This measures actual local Apple Vision OCR on newly rendered fictional image bytes, not a new paid Superlinked SIE call.",
   "The heldout images are seed-separated from development fixtures but generated by the same author and renderer; this is not independent external clinical validation.",
   "All recognized image fields still require visual human confirmation before any local export.",
   "Exact-case scoring and missing-field counts are evaluated only after the OCR subprocess returns.",
   "No real insurer coverage, payment, patient record or outbound message is processed."
  ]
 };
 if(mode==="--execute"){
  if(fs.existsSync(OUTPUT)){
   const old=JSON.parse(fs.readFileSync(OUTPUT,"utf8"));
   if(old.generated_reference_manifest_sha256!==manifest_sha256)
    throw Error("PROSPECTIVE_RECORDED_MANIFEST_CHANGED");
  }
  fs.mkdirSync(path.dirname(OUTPUT),{recursive:true});
  fs.writeFileSync(OUTPUT,JSON.stringify(report,null,2)+"\n");
  console.log("PROSPECTIVE_MEASURED_RESULT",JSON.stringify({
   heldout:report.heldout,
   development:report.development,
   image_count:results.length,
   new_paid_sie_calls:0,
   report:OUTPUT
  }));
 }else{
  console.log("PROSPECTIVE_DEVELOPMENT_CHECK",
   JSON.stringify(report.development));
 }
 return report;
}
function verifyRecorded(){
 const {manifest,manifest_sha256}=verifyCorpus();
 const report=JSON.parse(fs.readFileSync(OUTPUT,"utf8"));
 if(report.generated_reference_manifest_sha256!==manifest_sha256||
  report.results.length!==16||
  report.heldout.image_count!==12 ||
  report.development.image_count!==4 ||
  report.new_hosted_sie_calls!==0||
  report.private_patient_files_used!==0||
  report.genuine_rendered_image_ocr_performed!==true||
  report.release_gate_real_world_ocr_accuracy_passed!==false)
  throw Error("RECORDED_PROSPECTIVE_REPORT_NOT_VERIFIED");
 const byId=new Map(manifest.cases.map(c=>[c.id,c]));
 for(const record of report.results){
  const expected=byId.get(record.id);
  if(!expected||record.image_sha256!==expected.source_image_sha256||
   record.local_vision_ocr_sha256!==SHA(Buffer.from(record.local_vision_ocr_text,"utf8")))
    throw Error("RECORDED_PROSPECTIVE_IMAGE_OR_OCR_DIGEST_MISMATCH");
  const parsed=record.observed_error?null:parseText(record.local_vision_ocr_text);
  const metrics=scoreAgainstReference(parsed,expected);
  if(JSON.stringify(metrics)!==JSON.stringify(record.metrics))
   throw Error("RECORDED_PROSPECTIVE_METRICS_CHANGED");
 }
 if(JSON.stringify(stats(report.results.filter(x=>x.split==="heldout")))!==
    JSON.stringify(report.heldout))
  throw Error("RECORDED_PROSPECTIVE_AGGREGATES_CHANGED");
 return report;
}
if(require.main===module){
 try{
  const mode=process.argv[2];
  if(mode==="--verify"){
   const report=verifyRecorded();
   console.log("RECORDED_REAL_IMAGE_OCR_PROVENANCE_VERIFIED",JSON.stringify(report.heldout));
  }else evaluate(mode);
 }catch(e){
  console.error("PROSPECTIVE_EVALUATION_ERROR:",e.message);
  process.exitCode=1;
 }
}
module.exports={verifyCorpus,evaluate,verifyRecorded,stats};
