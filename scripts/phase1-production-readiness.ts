// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Phase 1 release gate. Read-only evidence, no hosted model calls and no
// private patient data in any report. A supplied report cannot authorize
// production deployment without independently verified source + signoff.
const fs = require("node:fs");
const crypto = require("node:crypto");
const path = require("node:path");
const ROOT = path.resolve(__dirname, "..");
const OUTPUT_ROOT = path.join(ROOT, "work/ocr-upgrade");
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const PRIOR_MANIFEST_SHA = "f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef";
const ALLOWED_RELEASE_STATES = Object.freeze({
  rejected: "PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING",
  possible: "EVIDENCE_NUMERICALLY_COMPLETE_INDEPENDENT_RELEASE_SIGNOFF_REQUIRED"
});
function evaluatePhase1Evidence(evidence) {
  const baseline=evidence?.synthetic_baseline||null;
  const hosted=evidence?.hosted||null;
  const intake=evidence?.real_bill_preflight||null;
  const lighton=evidence?.lighton_readonly||null;
  const figshare=evidence?.figshare||null;
  const publicExamples=evidence?.public_bill_examples||null;
  const userScreenshots=evidence?.user_private_screenshots||null;
  const localAppleVision=evidence?.user_native_vision||null;
  const sieHackathon=evidence?.sie_hackathon_live_synthetic||null;
  const sieActualCrops=evidence?.sie_redacted_real_bill_tables||null;
  const real=evidence?.real_bill_offline_score||null;
  const models=Array.isArray(hosted?.models)?hosted.models:[];
  const docling=models.find(x=>x.model==="docling:ocr");
  const glm=models.find(x=>x.model==="zai-org/GLM-OCR");
  const lightonResult=models.find(x=>x.model==="lightonai/LightOnOCR-2-1B");
  const threshold={
    line_precision:0.95,line_recall:0.95,
    field_f1:0.95,exact_total:0.99,financial_lower_confidence_95:0.99,
    source_provenance:1.00
  };
  const realNumerical=real?.metrics||null;
  const realFieldScores=realNumerical?.field_scores||null;
  const fieldsOK=Boolean(realFieldScores&&
    ["description","quantity","unit_price_paise","discount_paise",
      "tax_paise","reported_total_paise"].every(x=>
      Number(realFieldScores[x]?.f1)>=threshold.field_f1));
  const hasRealIntake=Boolean(intake?.eligible_for_offline_local_evaluation===true&&
    intake?.independent_real_world_acceptance_granted!==true&&
    intake?.documents>=300&&Array.isArray(intake?.failures)&&
    intake.failures.length===0);
  // The supplemental expenditure sheet must never be used as OCR image evidence.
  const ocrImageDataAvailable=hasRealIntake&&
    intake?.source_kind==="GENUINE_INDIAN_ITEMIZED_HOSPITAL_BILLS";
  const numericalReal=Boolean(ocrImageDataAvailable&&real&&
    real?.status==="OFFLINE_SCORED_NOT_PRODUCTION_APPROVED"&&
    real?.documents===intake.documents&&
    real?.metrics?.all_quality_holds_in_denominator===true&&
    realNumerical?.precision>=threshold.line_precision&&
    realNumerical?.recall>=threshold.line_recall&&
    realNumerical?.f1>=threshold.line_precision&&fieldsOK&&
    realNumerical?.item_sum_ratio>=threshold.exact_total&&
    realNumerical?.stated_total_ratio>=threshold.exact_total&&
    realNumerical?.item_sum_lower_95_one_sided>=threshold.financial_lower_confidence_95&&
    realNumerical?.stated_total_lower_95_one_sided>=threshold.financial_lower_confidence_95&&
    real?.gates?.provenance===true);
  const gates={
    frozen_synthetic_evidence_consistent:baseline?.line_item_detection?.true_positive===6&&
      baseline?.line_item_detection?.false_negative===2&&
      baseline?.fixture_count===4,
    authentic_public_indian_medical_table_hosted_benchmarked:
      hosted?.dispatch_count===3&&
      docling?.status==="SUCCESS_UNVERIFIED_OCR"&&
      docling?.metrics?.exact_complete_rate_rows===25&&
      glm?.status==="SUCCESS_UNVERIFIED_OCR"&&
      glm?.metrics?.exact_complete_rate_rows===20,
    published_indian_financial_reference_integrity:
      figshare?.status==="PUBLIC_ANONYMISED_FINANCIAL_WORKBOOK_INSPECTED_NOT_OCR_SOURCE"&&
      figshare?.source_md5_matches_figshare===true&&
      figshare?.embedded_media_or_documents===0,
    genuine_indian_hospital_bill_images_authorized:ocrImageDataAvailable,
    independent_gold_invoice_annotations_verified:hasRealIntake&&
      intake?.annotations_verified_by_independent_expert===true,
    real_hospital_invoice_accuracy_target_met:numericalReal,
    health_data_processing_vendor_approved:hasRealIntake&&
      intake?.eligible_for_hosted_inference===true&&
      intake?.vendor_agreement_verified_externally===true,
    deployed_ocr_model_reliability_validated_on_real_bills:
      numericalReal&&real?.latency_reliability_validation_passed===true,
    prior_failed_model_charge_reconciled:
      lightonResult?.status!=="HOSTED_DISPATCH_ERROR_BILLING_UNKNOWN"&&
      lighton?.prior_charge_unknown===false,
    provider_billing_cost_limits_approved:
      numericalReal&&real?.provider_billing_reconciliation_verified===true,
    privacy_independent_release_review_signed:
      hasRealIntake&&intake?.external_privacy_signoff_verified===true,
    human_final_production_signoff_verified:
      evidence?.human_reviewer_release?.independent_signoff_verified===true&&
      evidence?.human_reviewer_release?.legal_signoff_verified===true
  };
  // Even 100% of the mechanical gates require cryptographic identity,
  // medical/legal owner review and deployment-level reliability evidence.
  // Do not equate externally asserted JSON booleans with this verification.
  const claimed=Object.values(gates).every(Boolean);
  const blockReasons=Object.entries(gates).filter(([,ok])=>!ok).map(([key])=>key);
  return {
    schema_version:"1.0",
    status:claimed?ALLOWED_RELEASE_STATES.possible:ALLOWED_RELEASE_STATES.rejected,
    production_approved:false,
    production_deployment_allowed:false,
    numerical_real_bill_accuracy_verified:numericalReal,
    evidence_requires_independent_signoff:true,
    threshold,
    gates,
    blocked_by:blockReasons,
    model_findings:{
      docling_cghs_rate_rows:docling?.metrics?.exact_complete_rate_rows??null,
      glm_cghs_rate_rows:glm?.metrics?.exact_complete_rate_rows??null,
      lighton_hosted_status:lightonResult?.status??null,
      lighton_prior_charge_unknown:lighton?.prior_charge_unknown!==false
    },
    baseline_synthetic_line_recall:baseline?.line_item_detection?.recall??null,
    figshare_contains_original_invoice_images:
      figshare?.embedded_media_or_documents===0?false:null,
    supplementary_public_hospital_bill_examples:{
      document_count:Array.isArray(publicExamples?.sources)?publicExamples.sources.length:0,
      labels_independently_adjudicated:publicExamples?.independently_annotated===true,
      original_real_patient_invoice_count:publicExamples?.real_deidentified_annotated_indian_patient_invoice_count??0,
      role:"EXPLORATORY_LOCAL_AMOUNT_OCR_DIAGNOSTIC_NOT_PRODUCTION_GOLD",
      can_satisfy_genuine_indian_hospital_invoice_gate:false
    },
    supplementary_user_screenshots:{
      source_page_count:userScreenshots?.source_page_count??0,
      billing_page_count:userScreenshots?.bill_screenshot_pages??0,
      clinical_support_page_count:userScreenshots?.support_screenshot_pages??0,
      document_groups_not_unique_patients:userScreenshots?.source_document_groups??0,
      one_reader_selected_charge_rows_psm3:userScreenshots?.summary?.psm3?.selected_charge_line_matches??null,
      one_reader_selected_charge_rows_expected:userScreenshots?.summary?.psm3?.selected_charge_line_expected??null,
      private_data_external_reuse_approved:false,
      independent_gold_verified:false,
      can_satisfy_real_indian_invoice_acceptance:false,
      role:"UNVERIFIED_RIGHTS_SINGLE_READER_LOCAL_DIAGNOSTIC_ONLY"
    },
    supplementary_mac_vision_local_ocr:{
      source_page_count:localAppleVision?.original_source_page_count??0,
      selected_charge_rows_matched:localAppleVision?.summary?.selected_charge_matches??null,
      selected_charge_rows_expected:localAppleVision?.summary?.selected_charge_expected??null,
      selected_financial_summary_matched:localAppleVision?.summary?.selected_financial_summary_matches??null,
      selected_financial_summary_expected:localAppleVision?.summary?.selected_financial_summary_expected??null,
      frozen_baseline_report_sha256:localAppleVision?.baseline_report_sha256??null,
      single_reader_reference_only:true,
      external_data_use_rights_verified:false,
      can_satisfy_production_acceptance:false,
      role:"OFFLINE_APPLE_VISION_DIAGNOSTIC_ONLY"
    },
    supplementary_sie_hackathon_synthetic:{
      sie_model:sieHackathon?.model??null,
      status:sieHackathon?.status??null,
      hosted_dispatch_count:sieHackathon?.hosted_dispatch_count??0,
      exact_source_rows:sieHackathon?.synthetic_score?.rows_exact_same_line??null,
      expected_source_rows:sieHackathon?.synthetic_score?.rows_expected??null,
      exact_financial_summaries:sieHackathon?.synthetic_score?.financial_fields_exact_same_line??null,
      expected_financial_summaries:sieHackathon?.synthetic_score?.financial_fields_expected??null,
      credits_reported:sieHackathon?.actual_debit_credits??null,
      private_patient_images_transmitted:false,
      apple_vision_required:false,
      original_synthetic_only:true,
      can_satisfy_production_acceptance:false
    },
    supplementary_sie_real_bill_table_crops:{
      status:sieActualCrops?.status??null,
      redacted_cropped_real_bill_pages:sieActualCrops?.crop_count??0,
      hosted_dispatch_count:sieActualCrops?.hosted_dispatch_count??0,
      ocr_provider_model:sieActualCrops?.model??null,
      selected_charge_rows_matched:sieActualCrops?.summary?.sie_rows?.matched??null,
      selected_charge_rows_expected:sieActualCrops?.summary?.sie_rows?.expected??null,
      selected_named_financial_fields_matched:sieActualCrops?.summary?.sie_named_totals?.matched??null,
      selected_named_financial_fields_expected:sieActualCrops?.summary?.sie_named_totals?.expected??null,
      independent_gold_reviewed:false,
      certified_external_processing_rights:false,
      entire_original_patient_images_transmitted:false,
      true_deployment_heldout_accuracy_known:false,
      can_satisfy_production_acceptance:false,
      role:"EXPLORATORY_SIE_OCR_ON_TWO_REVIEWED_DEIDENTIFIED_TABLE_CROPS_NOT_FULL_REAL_PATIENT_HOLDOUT"
    },
    real_hospital_invoice_documents:intake?.documents??0,
    patient_documents_used_in_this_gate:false,
    hosted_inference_dispatched_in_this_gate:false,
    credits_charged_in_this_gate:0
  };
}
function safeRead(file){
  const bytes=fs.readFileSync(path.join(ROOT,file));
  if(bytes.length>8*1024*1024)throw Error("RELEASE_REPORT_UNEXPECTED_SIZE");
  return {sha256:sha(bytes),data:JSON.parse(bytes.toString("utf8"))};
}
function main(){
  const prefix=process.argv[2]||"phase1-production-gate-v1";
  if(!/^phase1-production-gate-v[1-9]\d*$/.test(prefix))
    throw Error("INVALID_PHASE1_GATE_VERSION");
  const dest=path.join(OUTPUT_ROOT,prefix+".json");
  const mdDest=path.join(OUTPUT_ROOT,prefix+".md");
  if(fs.existsSync(dest)||fs.existsSync(mdDest))
    throw Error("REFUSE_TO_OVERWRITE_RELEASE_GATE");
  const manifest=fs.readFileSync(path.join(ROOT,"work/phase5a/holdout-v6/manifest.json"));
  if(sha(manifest)!==PRIOR_MANIFEST_SHA)throw Error("FROZEN_SOURCE_DIGEST_CHANGED");
  const paths={
    synthetic_baseline:"work/phase5a/final-unseen-v6.json",
    hosted:"work/ocr-upgrade/phase1-hosted-cghs-v1.json",
    real_bill_preflight:"work/ocr-upgrade/phase1-real-bill-preflight-v1.json",
    lighton_readonly:"work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json",
    figshare:"work/ocr-upgrade/figshare-27080365-v3/source-audit-v1.json",
    public_bill_examples:"work/ocr-upgrade/phase1-public-bill-examples-v2.json",
    user_private_screenshots:"work/ocr-upgrade/phase1-local-user-bills-v1.json",
    user_native_vision:"work/ocr-upgrade/phase1-local-user-vision-v1.json",
    sie_hackathon_live_synthetic:"work/ocr-upgrade/phase1-sie-hackathon-bill-v2.json",
    sie_redacted_real_bill_tables:"work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.json"
  };
  const contents={};const sources={};
  for(const [key,file]of Object.entries(paths)){
    const result=safeRead(file);
    contents[key]=result.data;
    sources[key]={path:file,sha256:result.sha256};
  }
  let score=null;
  const scoreArg=process.argv[3];
  if(scoreArg){
    if(!/^phase1-real-bill-score-v[1-9]\d*\.json$/.test(scoreArg))
      throw Error("REAL_SCORE_MUST_BE_PINNED_LOCAL_REPORT");
    const r=safeRead("work/ocr-upgrade/"+scoreArg);
    score=r.data;sources.real_bill_offline_score={path:scoreArg,sha256:r.sha256};
  }
  const assessed=evaluatePhase1Evidence({...contents,real_bill_offline_score:score});
  const report={
    generated_at:new Date().toISOString(),
    ...assessed,
    evidence_sources:sources,
    frozen_manifest_sha256:sha(manifest),
    limitations:[
      "Only a genuine consented Indian hospital invoice corpus with independent annotation can support production line-level OCR accuracy",
      "Figshare Karnataka OOPE is licensed published billing data, not source invoice images",
      "Government-published local hospital bill examples are redacted/illustrative samples, not independently adjudicated Indian patient invoices",
      "22 user-provided screenshot pages contain identifiable medical records, overlap encounters, lack independent adjudicated labels and vendor processing permissions; local pilot results are not production OCR certification",
      "Mac Vision local OCR candidate improved selected six-page reference matches, but does not demonstrate 95% real-invoice field F1 or 99% financial correctness",
      "Superlinked SIE Docling primary live synthetic invoice demonstration is not an independently adjudicated real Indian hospital invoice accuracy test",
      "Actual SIE OCR was also run on two visually reviewed charge-table-only crops of real Indian bills. The full original pages were not sent, but source rights and independent labeling are not certified, and these two source groups cannot satisfy population-wide production acceptance",
      "Single CGHS tariff-page OCR scores are not hospital bill line-level measurements",
      "LightOn hosted runtime failed and prior billed credits are unresolved",
      "An automated report can never substitute for qualified independent signoff"
    ]};
  fs.mkdirSync(OUTPUT_ROOT,{recursive:true,mode:0o700});
  fs.writeFileSync(dest,JSON.stringify(report,null,2)+"\n",
    {flag:"wx",mode:0o600,encoding:"utf8"});
  const lines=[
    "# ClaimSathi OCR Phase 1 production-readiness gate",
    "",
    "**Decision: "+report.status+".** Production approved: **NO**.",
    "",
    "This record is read-only: no patient invoice bytes or hosted OCR requests were used.",
    "",
    "## Gate results",
    "",
    "| Gate | Result |","|---|---|",
    ...Object.entries(report.gates).map(([k,v])=>"| "+k+" | "+(v?"PASS":"BLOCKED")+" |"),
    "",
    "Archived synthetic bill-line recall: "+String(report.baseline_synthetic_line_recall??"unavailable"),
    "Genuine Indian hospital invoice files admitted: "+report.real_hospital_invoice_documents,
    "Docling / GLM public CGHS tariff rows: "+
      report.model_findings.docling_cghs_rate_rows+"/25; "+
      report.model_findings.glm_cghs_rate_rows+"/25.",
    "LightOn unresolved prior charge: "+String(report.model_findings.lighton_prior_charge_unknown),
    "",
    "Public hospital-format examples tested locally: "+report.supplementary_public_hospital_bill_examples.document_count+" (not Indian real-patient OCR gold).",
    "User-provided screenshot pages tested locally: "+report.supplementary_user_screenshots.source_page_count+"; provisional groups: "+report.supplementary_user_screenshots.document_groups_not_unique_patients+"; single-reader sampled same-line charge matches PSM3: "+report.supplementary_user_screenshots.one_reader_selected_charge_rows_psm3+"/"+report.supplementary_user_screenshots.one_reader_selected_charge_rows_expected+"; not accepted as a genuine patient OCR holdout.",
    "Mac Vision same-source six-page selected-label amount matches: "+report.supplementary_mac_vision_local_ocr.selected_charge_rows_matched+"/"+report.supplementary_mac_vision_local_ocr.selected_charge_rows_expected+"; financial summary matches: "+report.supplementary_mac_vision_local_ocr.selected_financial_summary_matched+"/"+report.supplementary_mac_vision_local_ocr.selected_financial_summary_expected+". Independent production accuracy remains unmeasured.",
    "SIE-first fictional Indian bill experiment: "+report.supplementary_sie_hackathon_synthetic.exact_source_rows+"/"+report.supplementary_sie_hackathon_synthetic.expected_source_rows+" selected rows, "+report.supplementary_sie_hackathon_synthetic.exact_financial_summaries+"/"+report.supplementary_sie_hackathon_synthetic.expected_financial_summaries+" selected summaries. Real patient data sent: 0. Production inference accuracy remains unmeasured.",
    "SIE cropped real-bill table diagnostic: "+report.supplementary_sie_real_bill_table_crops.redacted_cropped_real_bill_pages+" reviewed table crops, "+report.supplementary_sie_real_bill_table_crops.selected_charge_rows_matched+"/"+report.supplementary_sie_real_bill_table_crops.selected_charge_rows_expected+" selected charge amounts, "+report.supplementary_sie_real_bill_table_crops.selected_named_financial_fields_matched+"/"+report.supplementary_sie_real_bill_table_crops.selected_named_financial_fields_expected+" selected named monetary summaries; not independently adjudicated or a full-document benchmark.",
    "The independent hospital invoice population, accuracy thresholds, contracted vendor authorization and reviewer release signoff are all prerequisites. This is not a production signoff.",
    ""
  ];
  fs.writeFileSync(mdDest,lines.join("\n"),
    {flag:"wx",mode:0o600,encoding:"utf8"});
  console.log("PHASE1_PRODUCTION_READINESS",JSON.stringify({
    status:report.status,production_approved:report.production_approved,
    blocked_gates:report.blocked_by,
    documents:report.real_hospital_invoice_documents,report:dest}));
}
if(require.main===module)try{main()}catch(error){
  console.error("PHASE1_PRODUCTION_GATE_ERROR",
    /^[A-Z0-9_]{4,120}$/.test(error.message||"")?error.message:"RELEASE_GATE_FAILED");
  process.exitCode=1;
}
module.exports={evaluatePhase1Evidence,main};
