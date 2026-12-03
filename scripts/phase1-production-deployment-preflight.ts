// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/*
 * Offline, privacy-preserving production deployment preflight.
 * It NEVER loads .env.local, logs secret values, transmits documents, invokes
 * SIE models, starts the server, grants release, or modifies source evidence.
 * Strict mode intentionally exits nonzero until every gate is independently
 * satisfied and the deployment environment is configured.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const {assertSecurityMode}=require("../src/security-foundation");
const {sieCredentialReady}=require("../src/sie-credential");
const {parseCredits}=require("../src/sie-budget-controller");
const {reviewSIEProductionEnv}=require("../src/sie-production-config");
const ROOT=path.resolve(__dirname,"..");
const OUTPUT=path.join(ROOT,"work/ocr-upgrade");
function sha(bytes){return crypto.createHash("sha256").update(bytes).digest("hex");}
function genuineHttps(url){
  try{const x=new URL(url);return x.protocol==="https:"&&
    Boolean(x.hostname)&&!x.username&&!x.password&&!x.hash;}
  catch{return false;}
}
function sieSpendingCapsValid(env) {
  try {
    const caps=["CALL","USER","TENANT","GLOBAL"].map(k=>
      parseCredits(env["CLAIMSATHI_SIE_"+k+"_MAX_CREDITS"]));
    return caps.every(x=>x>0n)&&caps[0]<=caps[1]&&caps[1]<=caps[2]&&caps[2]<=caps[3];
  }catch {return false;}
}
function checkDeploymentEnv(env, secureValidator=assertSecurityMode) {
  const gates={
    production_node_environment:env.NODE_ENV==="production",
    authenticated_oidc_mode:env.AUTH_MODE==="oidc",
    synthetic_network_demo_disabled:env.CLAIMSATHI_ALLOW_NETWORK_DEMO!=="true",
    authenticated_https_public_origin:genuineHttps(env.CLAIMSATHI_PUBLIC_ORIGIN),
    official_sie_provider_endpoint:env.SIE_BASE_URL==="https://api.superlinked.com",
    sie_api_key_supplied:sieCredentialReady(env),
    sie_dedicated_capacity_only:env.SIE_OCR_RETRY_RELAY_ALLOWED!=="1",
    sie_centralized_call_user_tenant_global_caps:sieSpendingCapsValid(env),
    sie_production_configuration_complete:
      reviewSIEProductionEnv(env).status==="CONFIG_PRECHECK_PASS_NOT_RELEASE_APPROVAL",
    hosted_ocr_price_cap_present:typeof env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS==="string"&&
      /^(?:[1-9]\d?|1\d\d|200)$/.test(env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS),
    hosted_pdf_ocr_price_cap_present:typeof env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS==="string"&&
      /^(?:[1-9]\d?|1\d\d|200)$/.test(env.SIE_OCR_PDF_MAX_ESTIMATED_CREDITS),
    unquoted_pdf_raster_review_disabled:env.SIE_PDF_RASTER_REVIEW!=="1",
    explicit_retention_and_consent_review:env.CLAIMSATHI_RETENTION_REVIEWED==="true"&&
      env.CLAIMSATHI_CONSENT_COPY_REVIEWED==="true"&&
      Boolean(env.CLAIMSATHI_RETENTION_POLICY_ID)&&
      Number.isSafeInteger(Number(env.CLAIMSATHI_RETENTION_DAYS))&&
      Number(env.CLAIMSATHI_RETENTION_DAYS)>0&&
      Boolean(env.CLAIMSATHI_CONSENT_COPY_VERSION)
  };
  try{
    const validated=secureValidator(env);
    gates.secure_storage_keys_tls_oidc_secrets_and_retention_pass_startup_check=
      validated?.mode==="oidc";
  }catch{
    gates.secure_storage_keys_tls_oidc_secrets_and_retention_pass_startup_check=false;
  }
  return gates;
}
function checkDeploymentAssets(root=ROOT, execute=(cmd,args)=>{
  const result=spawnSync(cmd,args,{cwd:root,timeout:5000,encoding:"utf8",
    stdio:["ignore","pipe","pipe"]});
  return result.status===0;
}) {
 const file=path.join(root,"docker-compose.production.yml");
 const compose=fs.existsSync(file)?fs.readFileSync(file,"utf8"):"";
 // Validate only the existence and security posture of the template.
 // A valid template is NOT proof that any production server is deployed.
 const secureTemplate=Boolean(compose&&
   /NODE_ENV:\s*["']?production["']?/i.test(compose)&&
   /AUTH_MODE:\s*["']?oidc["']?/i.test(compose)&&
   /CLAIMSATHI_ALLOW_NETWORK_DEMO:\s*["']?false["']?/i.test(compose)&&
   /127\.0\.0\.1:/.test(compose)&&
   /CLAIMSATHI_STORAGE_KEY_FILE:/.test(compose)&&
   /CLAIMSATHI_AUDIT_KEY_FILE:/.test(compose)&&
   /CLAIMSATHI_TLS_KEY_FILE:/.test(compose)&&
   /OIDC_CLIENT_SECRET_FILE:/.test(compose)&&
   /SIE_API_KEY_FILE:/.test(compose)&&
   /CLAIMSATHI_SIE_CALL_MAX_CREDITS:/.test(compose)&&
   /CLAIMSATHI_SIE_USER_MAX_CREDITS:/.test(compose)&&
   /CLAIMSATHI_SIE_TENANT_MAX_CREDITS:/.test(compose)&&
   /CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS:/.test(compose)&&
   !/^\s*SIE_API_KEY:\s*/m.test(compose));
 return {
  docker_engine_operational:execute("docker",["info","--format","{{.ServerVersion}}"]),
  production_compose_template_secure_not_a_live_deployment:secureTemplate,
  pinned_production_runtime_artifacts_exist:
    ["Dockerfile","docker-compose.yml","docker-compose.production.yml",
      "package-lock.json"].every(f=>fs.existsSync(path.join(root,f)))
 };
}
function assessPreflight({env,gate,gateSha,dockerChecks}) {
  if(!gate||typeof gate!=="object")throw Error("PRODUCTION_GATE_EVIDENCE_REQUIRED");
  const settings=checkDeploymentEnv(env);
  const evidence={
    independent_release_gate_approved:gate.production_approved===true&&
      gate.production_deployment_allowed===true&&
      gate.status==="PRODUCTION_RELEASE_APPROVED",
    independent_corpus_and_financial_accuracy_verified:
      gate.gates?.genuine_indian_hospital_bill_images_authorized===true&&
      gate.gates?.independent_gold_invoice_annotations_verified===true&&
      gate.gates?.real_hospital_invoice_accuracy_target_met===true,
    third_party_processing_privacy_and_billing_approved:
      gate.gates?.health_data_processing_vendor_approved===true&&
      gate.gates?.provider_billing_cost_limits_approved===true&&
      gate.gates?.prior_failed_model_charge_reconciled===true&&
      gate.gates?.privacy_independent_release_review_signed===true,
    deployed_ocr_reliability_and_independent_signoff_verified:
      gate.gates?.deployed_ocr_model_reliability_validated_on_real_bills===true&&
      gate.gates?.human_final_production_signoff_verified===true
  };
  const groups={...settings,...evidence,...dockerChecks};
  return {
    kind:"OFFLINE_PRODUCTION_DEPLOYMENT_PREFLIGHT",
    status:Object.values(groups).every(Boolean)?
      "READY_FOR_FINAL_OPERATOR_APPROVAL_NO_DEPLOYMENT_EXECUTED":
      "PRODUCTION_DEPLOYMENT_BLOCKED",
    deployment_started:false,
    hosted_sie_calls:0,
    patient_data_processed:false,
    secrets_saved_or_logged:false,
    immutable_release_gate_sha256:gateSha,
    release_gate_status:gate.status||null,
    release_gate_currently_approved:gate.production_approved===true,
    checks:groups,
    blocked_checks:Object.entries(groups).filter(([,ok])=>!ok).map(([key])=>key),
    attention:"This mechanical preflight cannot grant consent, provider agreement, independent reviewer approval, production deployment verification, or production release."
  };
}
function main(){
 const version=process.argv[2]||"phase1-production-deployment-preflight-v1";
 const gateVersion=process.argv[3]||"phase1-production-gate-v7";
 if(!/^phase1-production-deployment-preflight-v[1-9]\d*$/.test(version)||
   !/^phase1-production-gate-v[1-9]\d*$/.test(gateVersion)||
   process.argv.length>4)throw Error("INVALID_PRODUCTION_PREFLIGHT_VERSION");
 const filename=path.join(OUTPUT,version+".json");
 const md=path.join(OUTPUT,version+".md");
 if(fs.existsSync(filename)||fs.existsSync(md))
   throw Error("REFUSE_TO_OVERWRITE_PRODUCTION_PREFLIGHT");
 // Latest frozen gate must be deliberately named; the preflight never
 // synthesizes signatures or substitutes unreviewed evidence.
 const gatePath=path.join(OUTPUT,gateVersion+".json");
 const gateRaw=fs.readFileSync(gatePath);
 const result=assessPreflight({
  env:process.env,gate:JSON.parse(gateRaw),gateSha:sha(gateRaw),
  dockerChecks:checkDeploymentAssets()
 });
 result.generated_at=new Date().toISOString();
 result.release_gate_path="work/ocr-upgrade/"+gateVersion+".json";
 fs.mkdirSync(OUTPUT,{recursive:true,mode:0o700});
 fs.writeFileSync(filename,JSON.stringify(result,null,2)+"\n",
   {flag:"wx",mode:0o600,encoding:"utf8"});
 const lines=[
  "# ClaimSathi offline production deployment preflight","",
  "**"+result.status+"**. No deployment or hosted inference occurred.","",
  "| Production safeguard | Verified |","|---|---|",
  ...Object.entries(result.checks).map(([k,v])=>"| "+k+" | "+(v?"PASS":"BLOCKED")+" |"),
  "",
  "Cited immutable evidence gate SHA-256: "+result.immutable_release_gate_sha256,
  "Release gate: "+result.release_gate_status,
  "",
  "This report contains no secret, patient invoice, patient name, image or OCR text.",
  "Missing operator decisions, permissions, live runtime validation and reviewer",
  "signatures cannot be completed automatically by a model or code script.",""
 ];
 fs.writeFileSync(md,lines.join("\n"),{flag:"wx",mode:0o600,encoding:"utf8"});
 console.log("PRODUCTION_PREFLIGHT",JSON.stringify({
   status:result.status,blocked_checks:result.blocked_checks.length,
   release_gate_status:result.release_gate_status,
   report:"work/ocr-upgrade/"+version+".json",
   deployment_started:false,hosted_sie_calls:0}));
 if(result.status!=="READY_FOR_FINAL_OPERATOR_APPROVAL_NO_DEPLOYMENT_EXECUTED")
   process.exitCode=2;
}
if(require.main===module)try{main()}catch(e){
 console.error("PRODUCTION_PREFLIGHT_FAILED",/^[A-Z0-9_]{6,120}$/.test(e.message||"")?
   e.message:"PREFLIGHT_EVALUATION_ERROR");
 process.exitCode=2;
}
module.exports={checkDeploymentEnv,checkDeploymentAssets,assessPreflight,genuineHttps};
