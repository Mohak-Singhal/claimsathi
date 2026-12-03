// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {label}=require("../src/claim-readiness");
const ROOT=path.resolve(__dirname,"..");
const sha=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const tasks=[
 ["upload_to_review","Upload a fictional itemized hospital bill; inspect source, OCR, and correction affordances"],
 ["visual_warning","Trigger a synthetic cropped or unreadable bill warning and verify claimant review before draft approval"],
 ["classification_disagreement","Trigger a fictional GLiClass versus baseline disagreement; verify no silent category or amount change"],
 ["multilingual_checklist","Complete document readiness actions in English, Hindi and Hinglish; explain unresolved items correctly"],
 ["privacy_preview","Request a local PII preview and verify that no identifying text is shown in the result"],
 ["rescan_failure","Simulate poor-quality image, provider outage and stale source; verify recovery and helpful error messages"],
 ["locked_package","Export a fictional preparation package, reload, and verify unauthorized edits remain blocked"]
];
function preparePackets(){
 const translation={
   kind:"CLAIMSATHI_UNVERIFIED_BILINGUAL_REVIEW_V1",status:"AWAITING_QUALIFIED_LANGUAGE_REVIEW",
   release_qualified:false,language_source_sha256:sha(label),
   reviewer_identity_verified:false,reviewer_qualification_reference:null,
   reviewed_at:null,signed_at:null,professional_attestation_reference:null,
   scope:"Generic administrative checklist only; not policy wording, clinical advice or insurance approval",
   instructions:"Check meaning, readability, terminology, dangerous omission, and implication of benefits. Give independent reasons and verifiable signature reference. Do not assume a script test establishes linguistic correctness.",
   items:Object.entries(label).map(([code,[en,hi,hinglish]])=>({
     code,source_english:en,proposed_hindi:hi,proposed_hinglish:hinglish,
     hindi_meaning_correct:null,hindi_readability_acceptable:null,
     hinglish_meaning_correct:null,hinglish_readability_acceptable:null,
     incorrectly_suggests_coverage_or_payout:null,revised_copy:null,reviewer_note:null
   }))
 };
 const ux={
   kind:"CLAIMSATHI_HUMAN_USABILITY_REVIEW_V1",status:"HUMAN_REVIEW_NOT_CONDUCTED",
   release_qualified:false,participant_consent_verified:false,
   moderator_qualification_reference:null,independent_observer_reference:null,
   test_dataset:"FICTIONAL_ONLY",real_patient_data_used:false,
   reviewed_at:null,signoff_reference:null,
   instructions:"Use fictional hospital bills, avoid PHI, capture navigation errors and task success without revealing user identities, and record independent accessibility feedback.",
   tasks:tasks.map(([id,scenario])=>({
     id,scenario,participant_completed:null,needed_assistance:null,
     number_of_missteps:null,accessibility_issues:[],verbatim_feedback:null,
     moderator_observed_result:null
   }))
 };
 const budget={
   kind:"CLAIMSATHI_HOSTED_SIE_SPENDING_AUTHORIZATION_V1",
   status:"NO_BILLABLE_INFERENCE_AUTHORIZED",
   provider_credentials_embedded:false,patient_data_included:false,
   approved:false,operator_approval_reference:null,privacy_processing_permission_reference:null,
   actual_billing_reconciliation_reference:null,requested_total_credit_budget:null,
   approved_per_request_caps:null,approver_verified:false,
   quoted_models:[
     {model:"fastino/GLiNER2.5-Decide",capability:"checklist_advisory",illustrative_quote_credits:"15.000000"},
     {model:"knowledgator/gliclass-instruct-large-v1.0",capability:"expense_classification",illustrative_quote_credits:"20.000000"},
     {model:"tencent/Hy-MT2-1.8B",capability:"generic_checklist_translation",illustrative_quote_credits:"855.000000"},
     {model:"Qwen/Qwen3.5-4B",capability:"visual_bill_verification",illustrative_quote_credits:"299.000000"}
   ],
   quote_context:"Non-billable illustrative quotes from 2026-12-01. Real costs and model access must be rechecked per request; never infer a budget from these numbers.",
   constraints:["No real patient data before privacy and vendor approvals",
     "Operator must approve model, total credits and per-request caps separately",
     "Do not modify hardcoded safety caps or send bulk inference without explicit authorization",
     "Document possible provider-side transport retries and actual charges",
     "No coverage, settlement or insurer adjudication from any model output"]
 };
 return {translation,ux,budget};
}
function writePackets(base="work/release-readiness"){
 const root=path.resolve(ROOT,base);
 if(!root.startsWith(ROOT+path.sep))throw Error("REVIEW_PACKET_OUTPUT_OUTSIDE_PROJECT");
 const artifacts=preparePackets();
 const files={
   translation:"hindi-hinglish-quality-review-v1.json",
   ux:"human-usability-review-v1.json",
   budget:"sie-spending-authorization-v1.json"
 };
 for(const name of Object.values(files)){
   if(fs.existsSync(path.join(root,name)))throw Error("REVIEW_PACKET_ALREADY_EXISTS");
 }
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 for(const [type,name] of Object.entries(files))
   fs.writeFileSync(path.join(root,name),JSON.stringify(artifacts[type],null,2)+"\n",
     {flag:"wx",mode:0o600});
 return Object.values(files).map(name=>path.join(root,name));
}
function main(){
 if(process.argv.length>2)throw Error("REVIEW_PACKETS_NO_USER_PARAMETERS");
 const files=writePackets();
 console.log("REVIEW_HANDOFF_PREPARED",JSON.stringify({
   files:files.map(f=>path.relative(ROOT,f)),external_approvals_created:0,
   paid_calls:0,patient_documents_processed:0}));
}
if(require.main===module)try{main()}catch(e){console.error("REVIEW_HANDOFF_ERROR",e.message);process.exitCode=2;}
module.exports={preparePackets,writePackets,tasks};
