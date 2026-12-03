// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {assertSecurityMode}=require("../src/security-foundation");
const {MODEL_CONFIG}=require("../src/sie-production-config");
const {checkDeploymentEnv,checkDeploymentAssets,assessPreflight,genuineHttps}
  =require("../scripts/phase1-production-deployment-preflight");

test("production startup refuses unauthenticated demo configuration",()=>{
 for(const env of [
  {NODE_ENV:"production"},
  {NODE_ENV:"production",AUTH_MODE:"local-demo"},
  {NODE_ENV:"production",AUTH_MODE:"local-demo",CLAIMSATHI_ALLOW_NETWORK_DEMO:"true"}
 ])assert.throws(()=>assertSecurityMode(env),/PRODUCTION_MODE_BLOCKED/);
 assert.equal(assertSecurityMode({NODE_ENV:"test",AUTH_MODE:"local-demo"}).mode,"local-demo");
});
test("production startup refuses the demo network exposure even if AUTH_MODE=oidc",()=>{
 const env={NODE_ENV:"production",AUTH_MODE:"oidc",CLAIMSATHI_ALLOW_NETWORK_DEMO:"true"};
 assert.throws(()=>assertSecurityMode(env),/PRODUCTION_MODE_BLOCKED/);
 assert.throws(()=>assertSecurityMode({NODE_ENV:"production",AUTH_MODE:"oidc"}),
   /SECURE_MODE_BLOCKED/);
});
test("production preflight validates HTTPS origins and protected SIE credentials",()=>{
 assert.equal(genuineHttps("https://claims.example.in"),true);
 for(const x of ["http://claims.example.in","https://user:secret@claims.example.in",
  "https://claims.example.in/#x","not-an-origin","file:///etc/passwd"])
  assert.equal(genuineHttps(x),false);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-preflight-"));
 const filename=path.join(dir,"sie-key");
 fs.writeFileSync(filename,"should-not-be-in-output\n",{mode:0o600});
 try {
  const env={
   ...MODEL_CONFIG,
   NODE_ENV:"production",AUTH_MODE:"oidc",
   SIE_OCR_RETRY_RELAY_ALLOWED:"0",
   CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"true",
   CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:"FICTIONAL_TEST_SIGNOFF_ONLY",
   SIE_BASE_URL:"https://api.superlinked.com",
   SIE_API_KEY_FILE:filename,
   CLAIMSATHI_SIE_CALL_MAX_CREDITS:"250",
   CLAIMSATHI_SIE_USER_MAX_CREDITS:"500",
   CLAIMSATHI_SIE_TENANT_MAX_CREDITS:"750",
   CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS:"1000",
   SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"200",
   SIE_OCR_PDF_MAX_ESTIMATED_CREDITS:"200",
   SIE_PDF_RASTER_REVIEW:"0",
   CLAIMSATHI_PUBLIC_ORIGIN:"https://claims.example.in",
   CLAIMSATHI_RETENTION_REVIEWED:"true",
   CLAIMSATHI_CONSENT_COPY_REVIEWED:"true",
   CLAIMSATHI_RETENTION_POLICY_ID:"approved-policy-version",
   CLAIMSATHI_RETENTION_DAYS:"30",
   CLAIMSATHI_CONSENT_COPY_VERSION:"approved-copy-version"
  };
  let validatorCalled=false;
  const settings=checkDeploymentEnv(env,config=>{
   validatorCalled=true;assert.equal(config.SIE_API_KEY_FILE,filename);
   return {mode:"oidc"};
  });
  assert.equal(validatorCalled,true);
  assert.ok(Object.values(settings).every(Boolean));
  assert.doesNotMatch(JSON.stringify(settings),/should-not-be-in-output/);
  assert.equal(checkDeploymentEnv({...env,SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"300"},
    ()=>({mode:"oidc"})).hosted_ocr_price_cap_present,false);
  assert.equal(checkDeploymentEnv({...env,SIE_OCR_RETRY_RELAY_ALLOWED:"1"},
    ()=>({mode:"oidc"})).sie_dedicated_capacity_only,false);
  assert.equal(checkDeploymentEnv({...env,CLAIMSATHI_SIE_CALL_MAX_CREDITS:"99999"},
    ()=>({mode:"oidc"})).sie_centralized_call_user_tenant_global_caps,false);
  assert.equal(checkDeploymentEnv({...env,CLAIMSATHI_SIE_USER_MAX_CREDITS:""},
    ()=>({mode:"oidc"})).sie_centralized_call_user_tenant_global_caps,false);
  assert.equal(checkDeploymentEnv({...env,SIE_API_KEY:"inline-secret"},
    ()=>({mode:"oidc"})).sie_api_key_supplied,false);
  assert.equal(checkDeploymentEnv({...env,CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"false"},
    ()=>({mode:"oidc"})).sie_production_configuration_complete,false);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
test("secure production Compose template exists, without falsely claiming a deployment",()=>{
 const result=checkDeploymentAssets(PROJECT_ROOT,()=>false);
 assert.equal(result.docker_engine_operational,false);
 assert.equal(result.production_compose_template_secure_not_a_live_deployment,true);
 assert.equal(result.pinned_production_runtime_artifacts_exist,true);
 const compose=fs.readFileSync(path.join(PROJECT_ROOT,"docker-compose.production.yml"),"utf8");
 assert.match(compose,/NODE_ENV: "production"/);
 assert.match(compose,/AUTH_MODE: "oidc"/);
 assert.match(compose,/CLAIMSATHI_ALLOW_NETWORK_DEMO: "false"/);
 assert.ok(compose.includes("127.0.0.1:"));
 assert.match(compose,/SIE_API_KEY_FILE: \/run\/claimsathi-secrets\/sie-api-key/);
 assert.match(compose,/CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED: \$\{CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:-false\}/);
 assert.match(compose,/CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:/);
 assert.doesNotMatch(compose,/^\s*SIE_API_KEY:/m);
 assert.doesNotMatch(compose,/SIE_API_KEY: [A-Za-z0-9_-]{24,}/);
});
test("production preflight cannot turn missing independent evidence into approval",()=>{
 const gate={
  status:"PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING",
  production_approved:false,production_deployment_allowed:false,
  gates:{genuine_indian_hospital_bill_images_authorized:false,
    independent_gold_invoice_annotations_verified:false,
    real_hospital_invoice_accuracy_target_met:false,
    health_data_processing_vendor_approved:false,
    provider_billing_cost_limits_approved:false,
    prior_failed_model_charge_reconciled:false,
    privacy_independent_release_review_signed:false,
    deployed_ocr_model_reliability_validated_on_real_bills:false,
    human_final_production_signoff_verified:false}
 };
 const output=assessPreflight({
  env:{NODE_ENV:"test",AUTH_MODE:"local-demo"},
  gate,gateSha:"a".repeat(64),
  dockerChecks:{docker_engine_operational:false,
    production_compose_template_secure_not_a_live_deployment:false,
    pinned_production_runtime_artifacts_exist:true}
 });
 assert.equal(output.status,"PRODUCTION_DEPLOYMENT_BLOCKED");
 assert.equal(output.deployment_started,false);
 assert.equal(output.hosted_sie_calls,0);
 assert.equal(output.patient_data_processed,false);
 assert.equal(output.release_gate_currently_approved,false);
 assert.equal(output.secrets_saved_or_logged,false);
 assert.ok(output.blocked_checks.includes("independent_release_gate_approved"));
 assert.ok(output.blocked_checks.includes("independent_corpus_and_financial_accuracy_verified"));
 assert.ok(output.blocked_checks.includes("docker_engine_operational"));
});
test("production CI includes the dedicated secure-mode regression suite",()=>{
 const ci=fs.readFileSync(path.join(PROJECT_ROOT,".github/workflows/ci.yml"),"utf8");
 assert.match(ci,/npm run security:verify/);
 assert.match(ci,/npm run check/);
 assert.match(ci,/npm run test:portable/);
 assert.match(ci,/docker compose config --quiet/);
});

test("CI excludes only evidence-dependent suites requiring ignored local work files",()=>{
 const {portableCommand,EXCLUDED}=require("../scripts/run-portable-tests");
 const p=require("../package.json");
 const result=portableCommand(p.scripts);
 assert.equal(EXCLUDED.length,5);
 assert.deepEqual(new Set(result.excluded),new Set(EXCLUDED));
 assert.ok(result.test_count>=55);
 assert.ok(result.args.includes("tests/test-phase1-production-deployment-preflight.js"));
 assert.ok(result.args.includes("tests/test-ocr-phase1-provider-availability.js"));
 assert.ok(result.args.includes("tests/test-security-foundation.js"));
 assert.ok(!result.args.some(x=>EXCLUDED.includes(x)));
});
test("empty real-world release evidence cannot pass portable production gate",()=>{
 const {evaluatePhase1Evidence}=require("../scripts/phase1-production-readiness");
 const result=evaluatePhase1Evidence({});
 assert.equal(result.production_approved,false);
 assert.equal(result.production_deployment_allowed,false);
 assert.equal(result.status,"PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING");
 assert.ok(result.blocked_by.includes("real_hospital_invoice_accuracy_target_met"));
 assert.ok(result.blocked_by.includes("independent_gold_invoice_annotations_verified"));
});
