// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Read-only, create-only real-bill OCR pilot PRECONDITION planner.
 * Never loads SIE SDK, never sends images, never charges credits, never
 * certifies human privacy/rights/billing approvals from source filenames.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const ROOT = path.resolve(__dirname, "..");
const SOURCE_DIR = path.join(ROOT, "work/ocr-upgrade/real-corpus-staging-v2");
const OUTPUT_DIR = path.join(ROOT, "work/ocr-upgrade/real-sie-pilot-v1");
const EXPECTED_IDS = ["finance-excerpt-01", "finance-excerpt-04"];
const CREDIT_CAP = 1000;
const PER_CALL_CAP = 250;
const MAX_CALLS = 4;
const MODELS = ["docling:ocr", "zai-org/GLM-OCR"];
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
const read = p => JSON.parse(fs.readFileSync(p, "utf8"));
function plan() {
  const intakePath = path.join(SOURCE_DIR, "intake-v1.json");
  const preflightPath = path.join(SOURCE_DIR, "preflight-v11.json");
  const priorBillingPath = path.join(ROOT, "work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json");
  const original = fs.readFileSync(intakePath);
  const intake = JSON.parse(original);
  const preflight = read(preflightPath);
  const history = read(priorBillingPath);
  if (intake.corpus_kind !== "REAL_HOSPITAL_DOCUMENTS_USER_SUPPLIED" ||
      intake.source_directory_count !== 22 ||
      preflight.local_source_integrity !== "PASS" ||
      preflight.manifest_sha256 !== sha(original) ||
      preflight.paid_inference_dispatches !== 0 ||
      intake.hosted_paid_inference_authorized !== false)
    throw Error("INTAKE_IDENTITY_OR_LOCAL_INTEGRITY_NOT_VERIFIED");
  if (PER_CALL_CAP * MAX_CALLS > CREDIT_CAP || MAX_CALLS !== EXPECTED_IDS.length * MODELS.length)
    throw Error("BUDGET_RESERVATION_EXCEEDS_USER_CAP");
  const sourceCases = [];
  for (const id of EXPECTED_IDS) {
    const entry = intake.excerpts.find(x => x.id === id);
    if (!entry || entry.eligible_for_hosted_upload !== false ||
        !/^finance-excerpt-\d{2}\.png$/.test(entry.path) ||
        !Array.isArray(entry.dimensions) ||
        entry.deidentification_status !==
          "MINIMUM_NECESSARY_CROP_REQUIRES_INDEPENDENT_VISUAL_SIGNOFF")
      throw Error("CANDIDATE_MUST_REMAIN_NOT_APPROVED");
    const filepath = path.join(SOURCE_DIR, entry.path);
    if (fs.lstatSync(filepath).isSymbolicLink() ||
        fs.realpathSync(path.dirname(filepath)) !== fs.realpathSync(SOURCE_DIR))
      throw Error("UNSAFE_SOURCE_PATH");
    const bytes = fs.readFileSync(filepath);
    if (sha(bytes) !== entry.sha256 || !bytes.subarray(0,8).equals(
        Buffer.from("89504e470d0a1a0a", "hex")))
      throw Error("CANDIDATE_IMAGE_MISMATCH");
    sourceCases.push({
      id, episode_group: entry.episode_group,
      source_kind: entry.source_type,
      source_screenshot_sha256: entry.source_sha256,
      redacted_image_sha256: entry.sha256,
      filename: path.relative(ROOT, filepath),
      image_dimensions: entry.dimensions,
      privacy_review_status: "PENDING_INDEPENDENT_SIGNOFF",
      documented_source_rights_status: "PENDING",
      inference_allowed: false
    });
  }
  if (new Set(sourceCases.map(x => x.episode_group)).size !== sourceCases.length)
    throw Error("PILOT_EPISODES_NOT_DISTINCT");
  const blockers = [
    "QUALIFIED_INDEPENDENT_PIXEL_LEVEL_PRIVACY_CLEARANCE_NOT_RECORDED",
    "SOURCE_DATA_RIGHTS_AND_SIE_VENDOR_TERMS_NOT_DOCUMENTED",
    "PREVIOUS_LIGHTON_FAILED_DISPATCH_CHARGE_NOT_RECONCILED",
    "PROVIDER_ACCOUNT_BILLING_AND_AVAILABLE_CREDITS_NOT_INDEPENDENTLY_VERIFIED",
    "TWO_REVIEWER_GOLD_ANNOTATIONS_NOT_PROVIDED"
  ];
  if (history.prior_charge_unknown !== true ||
      history.prior_live_result !== "HOSTED_DISPATCH_ERROR_BILLING_UNKNOWN")
    throw Error("HISTORICAL_CHARGE_EVIDENCE_CHANGED_MANUAL_REVIEW_REQUIRED");
  return {
    schema_version:"1.0",
    kind:"CLAIMSATHI_REAL_BILL_HOSTED_SIE_TWO_EXCERPT_PILOT",
    status:"BLOCKED_PENDING_CONDITIONAL_APPROVALS",
    instructions:"PLAN_ONLY_NO_QUOTE_NO_UPLOAD_NO_EXTRACT",
    original_user_authorization:{
      approval_type:"CONDITIONAL_SIE_PAID_OCR_LIMIT",
      maximum_new_pilot_credits:String(CREDIT_CAP)+".000000",
      maximum_distinct_approved_excerpts:2,
      conditional_on:[
        "independent_privacy_clearance",
        "documented_source_data_rights_and_vendor_handling_terms",
        "provider_billing_checked_and_unsettled_prior_charge_reconciled"
      ]
    },
    source_manifest_sha256:sha(original),
    source_preflight_sha256:sha(fs.readFileSync(preflightPath)),
    cases:sourceCases,
    model_ids:MODELS,
    max_paid_dispatches:MAX_CALLS,
    max_paid_dispatches_per_excerpt:MODELS.length,
    per_call_quote_cap_credits:String(PER_CALL_CAP)+".000000",
    aggregate_credit_reservation_cap_credits:String(CREDIT_CAP)+".000000",
    no_hidden_retry:true, no_fallback:true,
    quote_each_exact_crop_before_dispatch:true,
    refuse_without_independent_signed_evidence:true,
    refuse_when_provider_final_billing_unknown:true,
    stop_if_quote_exceeds_per_call_or_total_cap:true,
    keep_original_images_local:true,
    disable_logging_raw_provider_ocr_and_phi:true,
    no_automatic_monetary_acceptance:true,
    existing_prior_hosted_real_crops_not_selected:["p04","p07"],
    historical_lighton_charge_status:"UNKNOWN_NOT_SETTLED",
    documentary_references_to_be_filled_by_humans: {
      privacy_clearance_report_sha256:null,
      qualified_privacy_reviewer_identity:null,
      permitted_source_rights_evidence_sha256:null,
      permitted_processing_scope_evidence_sha256:null,
      sie_vendor_terms_review_sha256:null,
      lighton_charge_settlement_evidence_sha256:null,
      provider_account_credit_check_reference:null,
      independent_gold_adjudication_reference:null
    },
    blockers,
    privacy_approved:false,
    rights_approved:false,
    provider_billing_reconciled:false,
    paid_execution_authorized_now:false,
    dispatch_count:0,
    actual_charged_credits:"0.000000",
    actual_ocr_accuracy:"NOT_MEASURED",
    note:"User-authorized spending ceiling is NOT attestation that any prerequisite has passed; this file is not an executable approval token."
  };
}
function save() {
  const out = plan();
  fs.mkdirSync(OUTPUT_DIR, {recursive:true,mode:0o700});
  const p=path.join(OUTPUT_DIR,"conditional-plan-v1.json");
  const payload=Buffer.from(JSON.stringify(out,null,2)+"\n");
  fs.writeFileSync(p,payload,{flag:"wx",mode:0o600});
  console.log(JSON.stringify({status:out.status,
    plan_sha256:sha(payload),chosen_excerpts:out.cases.map(x=>x.id),
    max_authorized_credits:out.original_user_authorization.maximum_new_pilot_credits,
    blocker_count:out.blockers.length,
    paid_calls:0, hosted_uploads:0}));
}
if (require.main===module) {
  try {save()}catch(e){console.error("PILOT_PLAN_REFUSED",/^[A-Z0-9_]+$/.test(e.message)?e.message:"UNEXPECTED_ERROR");process.exitCode=1;}
}
module.exports={plan,sha,MAX_CALLS,PER_CALL_CAP,CREDIT_CAP,EXPECTED_IDS};
