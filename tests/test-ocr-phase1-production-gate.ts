// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {evaluatePhase1Evidence}=require("../scripts/phase1-production-readiness");
const evidence=name=>JSON.parse(fs.readFileSync(path.resolve(PROJECT_ROOT,name)));
const real={source_kind:"GENUINE_INDIAN_ITEMIZED_HOSPITAL_BILLS",
  eligible_for_offline_local_evaluation:false,
  eligible_for_hosted_inference:false,
  documents:0,failures:[
    "GENUINE_CONSENTED_DEIDENTIFIED_CORPUS_NOT_PROVIDED"
  ]};
test("read-only release gate blocks production on real historical source evidence",()=>{
  const actual=evaluatePhase1Evidence({
    synthetic_baseline:evidence("work/phase5a/final-unseen-v6.json"),
    hosted:evidence("work/ocr-upgrade/phase1-hosted-cghs-v1.json"),
    figshare:evidence("work/ocr-upgrade/figshare-27080365-v3/source-audit-v1.json"),
    lighton_readonly:evidence("work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json"),
    real_bill_preflight:evidence("work/ocr-upgrade/phase1-real-bill-preflight-v1.json")
  });
  assert.equal(actual.gates.frozen_synthetic_evidence_consistent,true);
  assert.equal(actual.gates.authentic_public_indian_medical_table_hosted_benchmarked,true);
  assert.equal(actual.gates.published_indian_financial_reference_integrity,true);
  assert.equal(actual.gates.genuine_indian_hospital_bill_images_authorized,false);
  assert.equal(actual.gates.real_hospital_invoice_accuracy_target_met,false);
  assert.equal(actual.gates.prior_failed_model_charge_reconciled,false);
  assert.equal(actual.figshare_contains_original_invoice_images,false);
  assert.equal(actual.production_deployment_allowed,false);
  assert.equal(actual.production_approved,false);
  assert.equal(actual.real_hospital_invoice_documents,0);
  assert.equal(actual.patient_documents_used_in_this_gate,false);
  assert.equal(actual.hosted_inference_dispatched_in_this_gate,false);
});
test("fake perfect CGHS result and authorized expenditure spreadsheet never substitutes for real patient invoices",()=>{
  const e={
    synthetic_baseline:{fixture_count:4,line_item_detection:{
      true_positive:6,false_negative:2,recall:0.75}},
    hosted:{dispatch_count:3,models:[
      {model:"docling:ocr",status:"SUCCESS_UNVERIFIED_OCR",metrics:{exact_complete_rate_rows:25}},
      {model:"zai-org/GLM-OCR",status:"SUCCESS_UNVERIFIED_OCR",metrics:{exact_complete_rate_rows:20}},
      {model:"lightonai/LightOnOCR-2-1B",status:"SUCCESS_UNVERIFIED_OCR"}
    ]},
    public_bill_examples:{sources:[{id:"official_redacted_riverside"},{id:"illustrative_georgia"}],
      independently_annotated:false,real_deidentified_annotated_indian_patient_invoice_count:0},
    figshare:{status:"PUBLIC_ANONYMISED_FINANCIAL_WORKBOOK_INSPECTED_NOT_OCR_SOURCE",
      source_md5_matches_figshare:true,embedded_media_or_documents:0},
    real_bill_preflight:real,
    lighton_readonly:{prior_charge_unknown:false},
    human_reviewer_release:{independent_signoff_verified:true,legal_signoff_verified:true}
  };
  const a=evaluatePhase1Evidence(e);
  assert.equal(a.gates.published_indian_financial_reference_integrity,true);
  assert.equal(a.supplementary_public_hospital_bill_examples.document_count,2);
  assert.equal(a.supplementary_public_hospital_bill_examples.can_satisfy_genuine_indian_hospital_invoice_gate,false);
  assert.equal(a.gates.genuine_indian_hospital_bill_images_authorized,false);
  assert.equal(a.gates.real_hospital_invoice_accuracy_target_met,false);
  assert.equal(a.gates.health_data_processing_vendor_approved,false);
  assert.equal(a.production_approved,false);
  assert.ok(a.blocked_by.includes("real_hospital_invoice_accuracy_target_met"));
  assert.ok(a.blocked_by.includes("independent_gold_invoice_annotations_verified"));
});
test("missing evidence cannot accidentally approve any production gate",()=>{
  const a=evaluatePhase1Evidence({});
  assert.equal(a.production_approved,false);
  assert.equal(a.production_deployment_allowed,false);
  assert.equal(a.status,"PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING");
  assert.ok(a.blocked_by.length>=10);
  assert.equal(a.real_hospital_invoice_documents,0);
  assert.equal(a.baseline_synthetic_line_recall,null);
});

test("user screenshot evidence remains supplementary even with Indian bills and selected amounts",()=>{
  const a=evaluatePhase1Evidence({
    user_private_screenshots:evidence("work/ocr-upgrade/phase1-local-user-bills-v1.json")
  });
  assert.equal(a.supplementary_user_screenshots.source_page_count,22);
  assert.equal(a.supplementary_user_screenshots.billing_page_count,13);
  assert.equal(a.supplementary_user_screenshots.clinical_support_page_count,9);
  assert.equal(a.supplementary_user_screenshots.one_reader_selected_charge_rows_psm3,37);
  assert.equal(a.supplementary_user_screenshots.can_satisfy_real_indian_invoice_acceptance,false);
  assert.equal(a.production_approved,false);
  assert.equal(a.production_deployment_allowed,false);
  assert.equal(a.real_hospital_invoice_documents,0);
});

test("Apple Vision local improvement stays supplementary and cannot authorize release",()=>{
  const a=evaluatePhase1Evidence({
    user_private_screenshots:evidence("work/ocr-upgrade/phase1-local-user-bills-v1.json"),
    user_native_vision:evidence("work/ocr-upgrade/phase1-local-user-vision-v1.json")
  });
  assert.equal(a.supplementary_mac_vision_local_ocr.source_page_count,22);
  assert.equal(a.supplementary_mac_vision_local_ocr.selected_charge_rows_matched,46);
  assert.equal(a.supplementary_mac_vision_local_ocr.selected_charge_rows_expected,57);
  assert.equal(a.supplementary_mac_vision_local_ocr.selected_financial_summary_matched,17);
  assert.equal(a.supplementary_mac_vision_local_ocr.selected_financial_summary_expected,25);
  assert.equal(a.supplementary_mac_vision_local_ocr.can_satisfy_production_acceptance,false);
  assert.equal(a.gates.real_hospital_invoice_accuracy_target_met,false);
  assert.equal(a.production_approved,false);
  assert.equal(a.production_deployment_allowed,false);
});

test("SIE-first successful hosted fictional invoice is recognized but not production certified",()=>{
 const a=evaluatePhase1Evidence({
   sie_hackathon_live_synthetic:evidence("work/ocr-upgrade/phase1-sie-hackathon-bill-v2.json")
 });
 assert.equal(a.supplementary_sie_hackathon_synthetic.sie_model,"docling:ocr");
 assert.equal(a.supplementary_sie_hackathon_synthetic.hosted_dispatch_count,1);
 assert.equal(a.supplementary_sie_hackathon_synthetic.exact_source_rows,8);
 assert.equal(a.supplementary_sie_hackathon_synthetic.expected_source_rows,8);
 assert.equal(a.supplementary_sie_hackathon_synthetic.exact_financial_summaries,6);
 assert.equal(a.supplementary_sie_hackathon_synthetic.expected_financial_summaries,6);
 assert.equal(a.supplementary_sie_hackathon_synthetic.apple_vision_required,false);
 assert.equal(a.supplementary_sie_hackathon_synthetic.can_satisfy_production_acceptance,false);
 assert.equal(a.production_approved,false);
 assert.equal(a.gates.real_hospital_invoice_accuracy_target_met,false);
});

test("SIE on two genuinely sourced redacted Indian hospital billing tables does not clear release",()=>{
 const e=evidence("work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.json");
 const a=evaluatePhase1Evidence({
   sie_redacted_real_bill_tables:e
 });
 assert.equal(a.supplementary_sie_real_bill_table_crops.redacted_cropped_real_bill_pages,2);
 assert.equal(a.supplementary_sie_real_bill_table_crops.ocr_provider_model,"docling:ocr");
 assert.equal(a.supplementary_sie_real_bill_table_crops.hosted_dispatch_count,2);
 assert.equal(a.supplementary_sie_real_bill_table_crops.selected_charge_rows_matched,16);
 assert.equal(a.supplementary_sie_real_bill_table_crops.selected_charge_rows_expected,26);
 assert.equal(a.supplementary_sie_real_bill_table_crops.selected_named_financial_fields_matched,7);
 assert.equal(a.supplementary_sie_real_bill_table_crops.selected_named_financial_fields_expected,10);
 assert.equal(a.supplementary_sie_real_bill_table_crops.entire_original_patient_images_transmitted,false);
 assert.equal(a.supplementary_sie_real_bill_table_crops.can_satisfy_production_acceptance,false);
 assert.equal(a.gates.real_hospital_invoice_accuracy_target_met,false);
 assert.equal(a.production_approved,false);
 assert.equal(a.production_deployment_allowed,false);
});
