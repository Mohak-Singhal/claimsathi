// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const ROOT=PROJECT_ROOT;
const INPUTS=Object.freeze({
  manifest:"work/prospective-expense/unlabeled.json",
  insurance:"work/public-phase2-4/phase2-qualified-review-template-v1.json",
  privacy:"work/public-phase2-4/phase3-authenticity-review-template-v1.json",
  benchmark:"work/public-phase2-4/phase4-blind-evaluation-handoff-v1.json",
  production:"work/ocr-upgrade/phase1-production-gate-v8.json"
});
function input(root,relative){
 const absolute=path.resolve(root,relative),base=path.resolve(root)+path.sep;
 if(!absolute.startsWith(base))throw Error("GATE_PATH_ESCAPE");
 const st=fs.lstatSync(absolute);
 if(!st.isFile()||st.isSymbolicLink()||st.size>1048576)throw Error("GATE_INPUT_UNSAFE");
 const data=fs.readFileSync(absolute);
 const json=JSON.parse(data.toString("utf8"));
 return {json,path:relative,sha256:crypto.createHash("sha256").update(data).digest("hex")};
}
function makeGateReport({manifest,insurance,privacy,benchmark,production}){
 const sources={manifest,insurance,privacy,benchmark,production};
 const reference=Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,{
   path:v?.path||null,sha256:v?.sha256||null}]));
 const count=Array.isArray(manifest?.json?.cases)?manifest.json.cases.length:0;
 const manifestCorrect=manifest?.json?.synthetic_only===true&&
   manifest?.json?.split==="new_blind"&&count===84&&
   manifest.json.cases.every(c=>typeof c.id==="string"&&
     !Object.hasOwn(c,"expected")&&!Object.hasOwn(c,"gold_category"));
 const insuranceUnsigned=insurance?.json?.professional_signoff_verified!==true;
 const privacyUnsigned=privacy?.json?.professional_signoff_verified!==true;
 const benchmarkUnsigned=benchmark?.json?.gold_annotations_verified!==true||
    benchmark?.json?.hosted_predictions_completed!==true||
    benchmark?.json?.externally_verified_reviewers!==true;
 const prodBlocked=production?.json?.production_approved!==true||
    production?.json?.production_deployment_allowed!==true;
 const milestones=[
  {id:"real_sie_model_testing",priority:"P0",
   status:"PAID_AND_INDEPENDENT_MODEL_VALIDATION_PENDING",
   engineering_ready:true,external_gate_complete:false,
   next_action:"Obtain written credit/processing authorization; freeze fictional model inputs and collect real hosted outputs, failures, latency and actual billing"},
  {id:"independent_expense_classification_benchmark",priority:"P0",
   status:manifestCorrect&&benchmarkUnsigned?"84_CASE_MANIFEST_READY_GOLD_AND_PREDICTIONS_PENDING":"EVALUATION_EVIDENCE_INCOMPLETE",
   engineering_ready:manifestCorrect,external_gate_complete:false,
   case_count:count,
   next_action:"Obtain independently verified gold labels and pre-inference freeze; run full 84-case hosted evaluation; retain abstentions and provider failures"},
  {id:"qualified_insurance_expert_validation",priority:"P0",
   status:insuranceUnsigned?"REVIEWER_PACKET_PREPARED_UNSIGNED":"SIGNOFF_REFERENCE_REQUIRES_EXTERNAL_AUTHENTICATION",
   engineering_ready:Boolean(insurance?.json?.rules?.length),
   external_gate_complete:false,
   next_action:"Verify reviewer credentials and independently sign exact-version policy rules and evidence"},
  {id:"privacy_and_real_patient_authorization",priority:"P0",
   status:privacyUnsigned?"PRIVACY_SOURCE_PACKET_PREPARED_UNSIGNED":"PRIVACY_APPROVAL_REQUIRES_EXTERNAL_AUTHENTICATION",
   engineering_ready:Boolean(privacy?.json?.checks?.length),
   external_gate_complete:false,
   next_action:"Obtain data-protection/legal review, vendor permission, documented lawful basis, consent, retention and security signoffs"},
  {id:"production_deployment_and_security",priority:"P1",
   status:prodBlocked?"PRODUCTION_RELEASE_BLOCKED":"REPORTED_APPROVAL_REQUIRES_EXTERNAL_REVALIDATION",
   engineering_ready:true,external_gate_complete:false,
   next_action:"Complete secure deployment preflight in actual target environment with verified approvals; do not auto-deploy"},
  {id:"end_to_end_user_experience",priority:"P1",
   status:"SYNTHETIC_CHROME_ENGINEERING_CHECKS_AVAILABLE_REAL_USER_VALIDATION_PENDING",
   engineering_ready:true,external_gate_complete:false,
   next_action:"Run moderated accessibility, Hindi/Hinglish, rescan, offline and confusion testing with authorized participants"},
  {id:"hindi_hinglish_translation_quality",priority:"P1",
   status:"LOCAL_TRANSLATION_TESTS_AVAILABLE_QUALIFIED_BILINGUAL_REVIEW_PENDING",
   engineering_ready:true,external_gate_complete:false,
   translation_phrase_count:13,
   next_action:"Have independent bilingual reviewers assess meaning, terminology and readability; test live SIE only after a budget approval"}
 ];
 return {
  protocol:"CLAIMSATHI_SEVEN_GATE_STATUS_V1",
  report_kind:"OFFLINE_STATUS_NOT_APPROVAL",
  production_release_authorized:false,
  insurer_payout_or_coverage_authorized:false,
  real_patient_processing_authorized:false,
  independent_benchmark_complete:false,
  independent_professional_signoff_verified:false,
  hosted_paid_calls_performed:0,
  no_secrets_or_patient_data_embedded:true,
  frozen_source_refs:reference,
  observed_source_flags:{
   prospective_manifest_84_synthetic_unlabeled:manifestCorrect,
   qualified_insurance_review_unsigned:insuranceUnsigned,
   privacy_review_unsigned:privacyUnsigned,
   blinded_benchmark_gold_or_predictions_missing:benchmarkUnsigned,
   production_gate_blocked:prodBlocked
  },
  milestones,
  completed_external_gates:milestones.filter(x=>x.external_gate_complete).length,
  note:"Prepared review packets, unit tests, read-only model catalog checks, synthetic Chrome tests and CI results cannot substitute for paid inference evidence, independent experts, authorized patient processing or deployment signoff."
 };
}
function collect(root=ROOT){
 const loaded={};
 for(const [key,value] of Object.entries(INPUTS))loaded[key]=input(root,value);
 return makeGateReport(loaded);
}
module.exports={INPUTS,input,makeGateReport,collect};
