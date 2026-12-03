// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Real Indian hospital-bill acceptance - fail-closed offline preflight.
 * Do not mix with the frozen synthetic engineering replay. A manifest is an
 * assertion made by a data owner, not independent proof of a legal license or
 * complete removal of personal data. The output never reports "approved".
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { lineItemDetection, extractionMetrics } = require("./phase5a-ocr-evaluation");
const { THRESHOLDS } = require("./ocr-acceptance");
const SHA = /^[0-9a-f]{64}$/;
const ID = /^[a-zA-Z0-9_-]{3,64}$/;
const MIME = new Set(["application/pdf","image/png","image/jpeg","image/tiff"]);
const QUALITY = new Set(["born_digital","clean_scan","degraded_scan","camera_photo","rescan_hold"]);
const TIER = new Set(["I","II","III"]);
const HOSPITAL_TYPE = new Set(["public","private","charitable"]);
const EXPOSURE = new Set(["HOSTED_VENDOR_APPROVED","LOCAL_ONLY"]);
const FIELDS = ["quantity","unit_price_paise","discount_paise","tax_paise","reported_total_paise"];
const SCORED_FIELDS = ["description",...FIELDS];
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
function safeFile(root, relative, expectedDigest, { maxBytes = 24 * 1024 * 1024 } = {}) {
  if(typeof relative!=="string"||relative.length>240||!relative||
      path.isAbsolute(relative)||relative.split(/[\\/]/).includes("..")||relative.includes("\0"))
    throw Error("UNSAFE_CORPUS_RELATIVE_PATH");
  const realRoot=fs.realpathSync(root);
  const resolved=fs.realpathSync(path.resolve(realRoot,relative));
  const rel=path.relative(realRoot,resolved);
  if(!rel||rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel))
    throw Error("CORPUS_FILE_OUTSIDE_APPROVED_DIRECTORY");
  const stat=fs.statSync(resolved);
  if(!stat.isFile()||stat.size>maxBytes||stat.size<1)
    throw Error("CORPUS_FILE_SIZE_OR_TYPE_REJECTED");
  const bytes=fs.readFileSync(resolved);
  if(!SHA.test(expectedDigest||"")||hash(bytes)!==expectedDigest)
    throw Error("CORPUS_FILE_SHA256_MISMATCH");
  return bytes;
}
function labelShape(gold) {
  if(!gold||!Array.isArray(gold.items)||!gold.items.length||
      typeof gold.stated_total_paise!=="string"||
      !/^-?\d+$/.test(gold.stated_total_paise))return false;
  return gold.items.every(row=>row&&typeof row.description==="string"&&
    row.description.trim().length>=2&&row.description.length<=300&&
    Number.isInteger(row.source_page)&&row.source_page>=1&&
    FIELDS.every(field=>typeof row[field]==="string"&&
      (field==="quantity"?/^\d+(?:\.\d{1,3})?$/:/^-?\d+$/).test(row[field])));
}
function mimeMatches(bytes,mime) {
  const header=bytes.subarray(0,10).toString("hex");
  if(mime==="application/pdf")return bytes.subarray(0,5).toString()==="%PDF-";
  if(mime==="image/png")return header.startsWith("89504e470d0a1a0a");
  if(mime==="image/jpeg")return header.startsWith("ffd8");
  if(mime==="image/tiff")return header.startsWith("49492a00")||header.startsWith("4d4d002a");
  return false;
}
function validateSourceManifest(manifest,root) {
  const failures=[],warnings=[],coverage={
    tiers:new Set(),qualities:new Set(),languages:new Set(),
    hospitals:new Set()
  };
  const deny=(code)=>{if(!failures.includes(code))failures.push(code)};
  if(!manifest||manifest.schema_version!=="1.0"||
      manifest.source_kind!=="GENUINE_INDIAN_ITEMIZED_HOSPITAL_BILLS"||
      manifest.synthetic_only!==false)
    deny("GENUINE_INDIAN_BILL_SOURCE_NOT_ATTESTED");
  if(manifest?.data_permissions?.status!=="APPROVED"||
      !SHA.test(manifest?.data_permissions?.evidence_sha256||""))
    deny("DATA_USE_PERMISSION_NOT_APPROVED");
  if(manifest?.privacy_review?.status!=="APPROVED"||
      manifest?.privacy_review?.deidentified!==true||
      !SHA.test(manifest?.privacy_review?.report_sha256||""))
    deny("INDEPENDENT_PRIVACY_REVIEW_NOT_APPROVED");
  if(manifest?.annotations?.status!=="DUAL_BLIND_ADJUDICATED"||
      !SHA.test(manifest?.annotations?.protocol_sha256||""))
    deny("ANNOTATION_PROTOCOL_NOT_ADJUDICATED");
  if(manifest?.frozen_before_inference!==true||
      manifest?.split!=="HELD_OUT"||
      !SHA.test(manifest?.holdout_lock_sha256||""))
    deny("INDEPENDENT_LOCKED_HOLDOUT_NOT_PROVEN");
  const docs=manifest?.documents;
  if(!Array.isArray(docs)||!docs.length||docs.length>10000)deny("NO_VALID_DOCUMENTS");
  const seen=new Set(),seenSourceHashes=new Set();
  for(const record of Array.isArray(docs)?docs.slice(0,10000):[]) {
    if(!record||!ID.test(record.id||"")||seen.has(record.id)) {
      deny("DUPLICATE_OR_INVALID_DOCUMENT_ID");continue;
    }
    seen.add(record.id);
    if(seenSourceHashes.has(record.sha256))deny("DUPLICATE_DOCUMENT_SOURCE_HASH");
    seenSourceHashes.add(record.sha256);
    if(!MIME.has(record.mime_type)||
        !Number.isInteger(record.expected_pages)||record.expected_pages<1||
        record.expected_pages>8||
        !QUALITY.has(record.quality)||!TIER.has(record.city_tier)||
        !HOSPITAL_TYPE.has(record.hospital_type)||
        typeof record.language!=="string"||!/^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(record.language))
      deny("UNSUPPORTED_INDIAN_HOSPITAL_DOCUMENT_STRATUM");
    const a=record.annotation_a,b=record.annotation_b,c=record.adjudication;
    if(!a||!b||!c||![a.reviewer,b.reviewer,c.reviewer].every(v=>ID.test(v||""))||
      new Set([a.reviewer,b.reviewer,c.reviewer]).size!==3||
      new Set([a.path,b.path,c.path]).size!==3)
      deny("ANNOTATOR_INDEPENDENCE_UNVERIFIED");
    if(record.consent_or_license_ref && !ID.test(record.consent_or_license_ref))
      deny("INVALID_DATA_RIGHTS_REFERENCE");
    if(!ID.test(record.consent_or_license_ref||"")||
        !ID.test(record.deidentification_review_ref||""))
      deny("DOCUMENT_SPECIFIC_RIGHTS_OR_PRIVACY_REVIEW_MISSING");
    let bytes;
    try {
      bytes=safeFile(root,record.path,record.sha256);
      if(!mimeMatches(bytes,record.mime_type))deny("DOCUMENT_MIME_CONTENT_MISMATCH");
      for(const label of [a,b,c]) {
        const json=JSON.parse(safeFile(root,label?.path,label?.sha256,{maxBytes:1024*1024}));
        if(!labelShape(json))deny("INVALID_ANNOTATION_LINE_ITEMS");
        else if(json.items.some(item=>item.source_page>record.expected_pages))
          deny("ANNOTATED_PAGE_OUTSIDE_DOCUMENT");
      }
    }catch{
      deny("DOCUMENT_OR_ANNOTATION_FILES_UNVERIFIED");
    }
    coverage.tiers.add(record.city_tier);
    coverage.qualities.add(record.quality);
    coverage.languages.add(record.language);
    coverage.hospitals.add(record.hospital_type);
  }
  if((docs?.length||0)<300)deny("INSUFFICIENT_REAL_DOCUMENT_COUNT_FOR_FINANCIAL_CONFIDENCE");
  if(coverage.tiers.size<3)deny("GEOGRAPHIC_TIERS_NOT_REPRESENTED");
  if(coverage.qualities.size<3)deny("DOCUMENT_QUALITY_VARIATION_INSUFFICIENT");
  if(coverage.languages.size<2)deny("INDIAN_LANGUAGE_VARIATION_INSUFFICIENT");
  if(coverage.hospitals.size<2)deny("HOSPITAL_TYPE_VARIATION_INSUFFICIENT");
  const hostedRequested=manifest?.processing?.mode==="HOSTED_VENDOR_APPROVED";
  if(hostedRequested&&(
      manifest?.processing?.vendor!=="Superlinked"||
      manifest?.processing?.status!=="APPROVED"||
      !SHA.test(manifest?.processing?.agreement_sha256||"")))
    deny("HOSTED_PROCESSING_PERMISSION_NOT_APPROVED");
  if(!hostedRequested)warnings.push("LOCAL_ONLY_NO_HOSTED_INFERENCE_AUTHORIZED");
  warnings.push("MANIFEST_ASSERTIONS_REQUIRE_HUMAN_DATA_GOVERNANCE_CONFIRMATION");
  return {
    status:failures.length?"BLOCKED_NOT_PRODUCTION_ACCEPTED":"READY_FOR_HUMAN_GOVERNANCE_REVIEW",
    eligible_for_offline_local_evaluation:failures.length===0,
    eligible_for_hosted_inference:failures.length===0 && hostedRequested,
    independent_real_world_acceptance_granted:false,
    source_kind:manifest?.source_kind||null,
    documents:seen.size,failures,warnings,
    coverage:Object.fromEntries(Object.entries(coverage)
      .map(([name,value])=>[name,[...value].filter(Boolean).sort()]))
  };
}
function wilsonLowerBound(successes,total,z=1.645) {
  if(!Number.isInteger(successes)||!Number.isInteger(total)||
      total<1||successes<0||successes>total)throw Error("INVALID_BINOMIAL_COUNTS");
  const p=successes/total,zz=z*z;
  const denominator=1+zz/total;
  return (p+zz/(2*total)-z*Math.sqrt((p*(1-p)+zz/(4*total))/total))/denominator;
}
function scoreLockedPredictions(manifest,predictions,{root}) {
  const gate=validateSourceManifest(manifest,root);
  if(!gate.eligible_for_offline_local_evaluation)
    return {status:"BLOCKED_CORPUS_INTAKE",acceptance_passed:false,
      intake:gate};
  if(!Array.isArray(predictions))throw Error("INVALID_OFFLINE_PREDICTIONS");
  const byId=new Map();
  for(const x of predictions) {
    if(!x||!ID.test(x.id||"")||byId.has(x.id))
      throw Error("DUPLICATE_OR_INVALID_PREDICTION");
    byId.set(x.id,x);
  }
  if([...byId.keys()].some(id=>!manifest.documents.some(d=>d.id===id)))
    throw Error("PREDICTION_NOT_IN_FROZEN_HOLDOUT");
  let tp=0,fp=0,fn=0,exactSums=0,exactTotals=0,rowsExpected=0,sourceLinks=0;
  const fieldCounts=Object.fromEntries(SCORED_FIELDS.map(field=>[field,
    {true_positive:0,false_positive:0,false_negative:0}]));
  const cases=[];
  for(const source of manifest.documents) {
    const gold=JSON.parse(safeFile(root,source.adjudication.path,
      source.adjudication.sha256,{maxBytes:1024*1024}));
    const item=byId.get(source.id);
    if(item && item.source_sha256!==source.sha256)
      throw Error("PREDICTION_SOURCE_HASH_MISMATCH");
    const rows=item?.status==="MEASURED"&&Array.isArray(item.rows)?item.rows:[];
    // Values must originate from the inference output, not copied reference labels.
    const detection=lineItemDetection(gold.items,rows);
    const fieldMetrics=extractionMetrics(gold.items,rows);
    for(const field of SCORED_FIELDS){
      for(const key of ["true_positive","false_positive","false_negative"])
        fieldCounts[field][key]+=fieldMetrics[field][key];
    }
    tp+=detection.true_positive;fp+=detection.false_positive;fn+=detection.false_negative;
    rowsExpected+=gold.items.length;
    let sum=null;
    try{
      if(rows.length)sum=rows.reduce((x,r)=>x+BigInt(r.reported_total_paise),0n);
    }catch{sum=null}
    const goldSum=gold.items.reduce((x,r)=>x+BigInt(r.reported_total_paise),0n);
    const sumExact=sum!==null&&rows.length===gold.items.length&&
      sum===goldSum;
    if(sumExact)exactSums++;
    const totalExact=item?.status==="MEASURED"&&
      String(item.stated_total_paise??"")===gold.stated_total_paise;
    if(totalExact)exactTotals++;
    const provenance=rows.every(r=>r.source_document_sha256===source.sha256&&
      Number.isInteger(r.source_page)&&r.source_page>=1&&
      r.source_page<=source.expected_pages);
    if(item?.status==="MEASURED"&&provenance&&rows.length)sourceLinks++;
    cases.push({case_id_sha256:hash(source.id).slice(0,20),status:item?.status||"MISSING_PREDICTION",
      expected_rows:gold.items.length,actual_rows:rows.length,
      detection,exact_sum:sumExact,exact_total:totalExact,
      original_source_sha256:source.sha256,provenance_valid:provenance});
  }
  const n=manifest.documents.length;
  const precision=tp+fp?tp/(tp+fp):0;
  const recall=tp+fn?tp/(tp+fn):0;
  const f1=2*tp+fp+fn?2*tp/(2*tp+fp+fn):0;
  const perField=Object.fromEntries(SCORED_FIELDS.map(field=>{
    const v=fieldCounts[field];const f1=2*v.true_positive+v.false_positive+v.false_negative?
      2*v.true_positive/(2*v.true_positive+v.false_positive+v.false_negative):0;
    return [field,{...v,f1}];
  }));
  const gates={
    line_precision:precision>=THRESHOLDS.line_precision,
    line_f1:f1>=THRESHOLDS.line_precision,
    per_field_f1:Object.values(perField).every(field=>field.f1>=THRESHOLDS.field_f1),
    line_recall:recall>=THRESHOLDS.line_recall,
    item_sum:exactSums/n>=THRESHOLDS.item_sum_exact_ratio,
    stated_total:exactTotals/n>=THRESHOLDS.stated_total_exact_ratio,
    item_sum_lower_95_one_sided:wilsonLowerBound(exactSums,n)>=THRESHOLDS.item_sum_exact_ratio,
    stated_total_lower_95_one_sided:wilsonLowerBound(exactTotals,n)>=THRESHOLDS.stated_total_exact_ratio,
    provenance:sourceLinks===n,
    field_accuracy_externally_adjudicated:false,
    independent_data_rights_human_signoff:false,
    hosted_usage_billing_reconciled:false
  };
  const calculated={
    precision,recall,f1,item_sum_ratio:exactSums/n,
    stated_total_ratio:exactTotals/n,
    item_sum_lower_95_one_sided:wilsonLowerBound(exactSums,n),
    stated_total_lower_95_one_sided:wilsonLowerBound(exactTotals,n),
    all_quality_holds_in_denominator:true,expected_rows:rowsExpected,
    field_scores:perField
  };
  return {status:"OFFLINE_SCORED_NOT_PRODUCTION_APPROVED",intake:gate,
    documents:n,metrics:calculated,gates,
    numerical_targets_met:Object.entries(gates)
      .filter(([k])=>!["field_accuracy_externally_adjudicated",
        "independent_data_rights_human_signoff","hosted_usage_billing_reconciled"].includes(k))
      .every(([,v])=>v),
    acceptance_passed:false,cases};
}
module.exports={validateSourceManifest,scoreLockedPredictions,wilsonLowerBound,
  safeFile,hash,labelShape};
