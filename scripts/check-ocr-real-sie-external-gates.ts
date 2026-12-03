// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Human-evidence handoff gate for REAL SIE billing-table pilot.
 * Offline and read-only except create-only local status report.
 * Never authorizes paid inference itself. No network, OCR or image upload.
 */
const fs=require("node:fs");
const crypto=require("node:crypto");
const path=require("node:path");
const ROOT=path.resolve(__dirname,"..");
const PRIVATE=path.join(ROOT,"work/ocr-upgrade/real-sie-pilot-v1");
const sha=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
const load=p=>JSON.parse(fs.readFileSync(path.join(PRIVATE,p),"utf8"));
function result(){
 const planBytes=fs.readFileSync(path.join(PRIVATE,"conditional-plan-v1.json"));
 const plan=JSON.parse(planBytes);
 if(plan.status!=="BLOCKED_PENDING_CONDITIONAL_APPROVALS" ||
    plan.cases.length!==2 || plan.max_paid_dispatches!==4 ||
    plan.original_user_authorization.maximum_new_pilot_credits!=="1000.000000")
   throw Error("PLAN_NOT_USER_CONDITIONALLY_APPROVED_OR_WRONG_SCOPE");
 const privacy=load("privacy-clearance-BLANK-v1.json");
 const rights=load("data-rights-BLANK-v1.json");
 const billing=load("provider-billing-BLANK-v1.json");
 const a=load("blind-reviewer-a-BLANK-v1.json");
 const b=load("blind-reviewer-b-BLANK-v1.json");
 const adjudicator=load("blind-adjudicator-BLANK-v1.json");
 const screen=load("technical-screen-v1.json");
 const issues=[];
 const need=(ok,code)=>{if(!ok)issues.push(code)};
 const approvedFiles=(p,label)=>p.status==="APPROVED"&&p.approved===true&&typeof label==="string"&&label.length>5;
 need(privacy.cases.length===2&&privacy.cases.every((s,i)=>
  s.id===plan.cases[i].id&&s.sha256===plan.cases[i].redacted_image_sha256&&
  s.pixel_level_direct_identifiers_absent===true&&
  s.pixel_level_quasi_identifiers_assessed===true&&
  s.metadata_and_hidden_payload_examined===true&&
  s.cleared_for_transmission_to_SIE===true)&&
  approvedFiles(privacy,privacy.reviewer_qualification)&&
  !!privacy.reviewer&&!!privacy.signed_report_sha256,
  "INDEPENDENT_PRIVACY_PIXEL_CLEARANCE_ABSENT");
 need(approvedFiles(rights,rights.authorizing_signatory)&&
  !!rights.data_owner_legal_name&&!!rights.lawful_basis_or_source_licence&&
  rights.allow_transmission_to_named_SIE_vendor===true&&
  !!rights.documented_evidence_file_sha256&&
  rights.international_transfer_and_data_retention_terms_reviewed===true,
  "DATA_OWNER_RIGHTS_AND_SIE_TRANSFER_TERMS_ABSENT");
 need(approvedFiles(billing,billing.provider_billing_reviewer)&&
  billing.prior_failure_settled===true&&
  billing.failed_lighton_final_amount_credits!==null&&
  !!billing.provider_invoice_statement_reference&&
  !!billing.account_credit_check_reference&&
  Number.isFinite(Number(billing.current_usable_balance_credits))&&
  Number(billing.current_usable_balance_credits)>=1000,
  "SIE_BILLING_FAILED_CHARGE_AND_AVAILABLE_CREDITS_NOT_CONFIRMED");
 need(a.status==="COMPLETED"&&b.status==="COMPLETED"&&
  !!a.reviewer_signature&&!!b.reviewer_signature&&
  a.reviewer_legal_name&&b.reviewer_legal_name&&
  a.reviewer_legal_name!==b.reviewer_legal_name,
  "TWO_INDEPENDENT_HUMAN_REVIEWERS_NOT_COMPLETED");
 need(adjudicator.status==="COMPLETED"&&adjudicator.independent_gold_available===true&&
  !!adjudicator.reviewer_signature&&!!adjudicator.read_a_after_locked_sha256&&
  !!adjudicator.read_b_after_locked_sha256&&
  adjudicator.reviewer_legal_name&&adjudicator.reviewer_legal_name!==a.reviewer_legal_name&&
  adjudicator.reviewer_legal_name!==b.reviewer_legal_name,
  "DISTINCT_ADJUDICATION_NOT_COMPLETED");
 need(screen.scanned_exact_images===2&&screen.hosted_upload_count===0&&
  screen.paid_inference_count===0,
  "EXACT_IMAGE_TECHNICAL_PREFLIGHT_NOT_MATCHED");
 for(const c of plan.cases){
  const p=path.join(ROOT,c.filename);
  need(fs.existsSync(p)&&sha(fs.readFileSync(p))===c.redacted_image_sha256,
    "SOURCE_CROP_HASH_MISMATCH");
 }
 return {
  kind:"CLAIMSATHI_REAL_SIE_PILOT_EXTERNAL_GATES_CHECK",
  status:issues.length?"BLOCKED_EXTERNAL_APPROVALS_MISSING":"READY_FOR_MANUAL_EVIDENCE_AUDIT_ONLY",
  plan_sha256:sha(planBytes),user_budget_max_credits:"1000.000000",
  maximum_unique_excerpts:2,maximum_paid_calls:4,
  per_call_quote_cap_credits:"250.000000",
  externally_verified_evidence_not_automatically_proven:true,
  never_automatically_dispatch:true,
  source_data_exported_to_sie:false,
  paid_calls_this_check:0,
  actual_new_usage_this_check_credits:"0.000000",
  production_acceptance:false,
  missing_evidence:issues
 };
}
function main(){
 const x=result(),content=JSON.stringify(x,null,2)+"\n";
 const name=path.join(PRIVATE,"external-gates-preflight-v1.json");
 fs.writeFileSync(name,content,{flag:"wx",mode:0o600});
 console.log(JSON.stringify({status:x.status,missing:x.missing_evidence,
   output_sha256:sha(Buffer.from(content)),new_paid_calls:0}));
}
if(require.main===module){
 try{main()}catch(e){console.error("GATE_CHECK_REFUSED",/^[A-Z0-9_]+$/.test(e.message||"")?e.message:"INTERNAL_GATE_ERROR");process.exitCode=1;}
}
module.exports={result};
