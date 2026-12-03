// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const os=require("node:os");
const fs=require("node:fs");
const path=require("node:path");
const {reviewSIEProductionEnv,MODEL_CONFIG}=require("../src/sie-production-config");
const {probe,makeQuote,QUOTES}=require("../scripts/sie-production-readonly-canary");
const {budgetedSIEClient}=require("../src/sie-budget-controller");
const {createSIEProvider}=require("../src/sie-provider");
function readyEnvironment(overrides={}){
 return {...MODEL_CONFIG,
  NODE_ENV:"production",AUTH_MODE:"oidc",
  SIE_BASE_URL:"https://api.superlinked.com",
  SIE_API_KEY_FILE:"/absolute/mock/secret-file",
  SIE_OCR_RETRY_RELAY_ALLOWED:"0",
  SIE_PDF_RASTER_REVIEW:"0",
  CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"true",
  CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:"FICTIONAL_TEST_APPROVAL_REFERENCE",
  CLAIMSATHI_SIE_CALL_MAX_CREDITS:"200",
  CLAIMSATHI_SIE_USER_MAX_CREDITS:"400",
  CLAIMSATHI_SIE_TENANT_MAX_CREDITS:"600",
  CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS:"800",
  SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"200",
  SIE_OCR_PDF_MAX_ESTIMATED_CREDITS:"200",
  ...overrides};
}
const review=env=>reviewSIEProductionEnv(env,{checkCredential:()=>true});
test("complete mocked configuration passes precheck without granting production release",()=>{
 const result=review(readyEnvironment());
 assert.equal(result.status,"CONFIG_PRECHECK_PASS_NOT_RELEASE_APPROVAL");
 assert.equal(result.blocked_checks.length,0);
 assert.equal(result.production_release_approved,false);
 assert.equal(result.deployment_performed,false);
 assert.equal(result.paid_sie_calls,0);
});
test("missing real authorization and production spending caps are blocked",()=>{
 const result=reviewSIEProductionEnv(process.env,{checkCredential:()=>false});
 assert.equal(result.status,"PRODUCTION_SIE_CONFIGURATION_BLOCKED");
 assert.ok(result.blocked_checks.includes("protected_sie_key_file"));
 assert.ok(result.blocked_checks.includes("operator_live_dispatch_enabled"));
 assert.ok(result.blocked_checks.includes("cumulative_credit_caps_supplied"));
 assert.equal(result.production_release_approved,false);
});
test("rejects missing/signoff spoof, unsafe relay, inline API key and unpinned model",()=>{
 const cases=[
  [{SIE_OCR_RETRY_RELAY_ALLOWED:"1"},"forbid_relay_explicit"],
  [{SIE_API_KEY:"private-secret"},"no_inline_sie_key"],
  [{SIE_GUARD_MODEL:"Qwen/unknown"},"app_serving_models_explicitly_pinned"],
  [{SIE_OCR_RETRY_MODEL:"zai-org/GLM-OCR"},"optional_paid_features_disabled"],
  [{SIE_PDF_RASTER_REVIEW:"1"},"no_unpriced_pdf_raster"],
  [{CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"false"},"operator_live_dispatch_enabled"],
  [{CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:""},"no_historical_pilot_budget_reuse_claim"],
  [{CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:"old-two-crop-pilot"},"no_historical_pilot_budget_reuse_claim"],
  [{CLAIMSATHI_SIE_CALL_MAX_CREDITS:"199.999999"},"ocr_image_and_pdf_caps_fit_dispatch"],
  [{CLAIMSATHI_SIE_USER_MAX_CREDITS:"100"},"credit_caps_ordered"],
  [{CLAIMSATHI_SIE_CALL_MAX_CREDITS:"0"},"cumulative_credit_caps_supplied"],
  [{CLAIMSATHI_SIE_CALL_MAX_CREDITS:"4e4"},"cumulative_credit_caps_supplied"]
 ];
 for(const [changes,check] of cases){
  const report=review(readyEnvironment(changes));
  assert.equal(report.status,"PRODUCTION_SIE_CONFIGURATION_BLOCKED",JSON.stringify(changes));
  assert.ok(report.blocked_checks.includes(check),check);
 }
});
test("audit reports no keys, credentials or unapproved financial values",()=>{
 const env=readyEnvironment({SIE_API_KEY:"DO_NOT_LOG_SECRET_VALUE",
  CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS:"740.000001",
  CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:"PRIVATE_ACCOUNT_RECORD"});
 const output=JSON.stringify(review(env));
 for(const raw of ["DO_NOT_LOG_SECRET_VALUE","740.000001","PRIVATE_ACCOUNT_RECORD"]){
  assert.ok(!output.includes(raw));
 }
});
test("read-only canary uses getModel/estimate only; model state never proves dedicated serving",async()=>{
 const calls=[];
 const fake={
  async getModel(model){
   calls.push("getModel");
   return {state:"available",inputs:["text","image"],outputs:["text","json"]};
  },
  async estimate(endpoint,body){
   calls.push("estimate");
   assert.ok(endpoint.startsWith("/v1/"));
   assert.ok(body);
   return {estimated_credits_decimal:"10.000000",rate_book_version:"fictional-book"};
  },
  async extract(){throw Error("inference forbidden");},
  async encode(){throw Error("inference forbidden");},
  async score(){throw Error("inference forbidden");},
  async chatCompletions(){throw Error("inference forbidden");}
 };
 const report=await probe(fake,{base64Image:"c3ludGhldGljLXBpeGVscw=="});
 assert.equal(report.model_checks.length,6);
 assert.equal(report.synthetic_quote_checks.length,5);
 assert.ok(report.synthetic_quote_checks.every(c=>c.quote_received));
 assert.equal(report.paid_inference_calls,0);
 assert.equal(report.dedicated_capacity_confirmed,false);
 assert.equal(report.medical_inputs_sent,false);
 assert.equal(calls.filter(x=>x==="getModel").length,6);
 assert.equal(calls.filter(x=>x==="estimate").length,5);
 assert.ok(QUOTES.every(q=>report.synthetic_quote_checks.some(x=>x.id===q.id)));
});
test("canary reports quote/capability failures without inventing availability",async()=>{
 const fake={
  async getModel(){throw Error("TEST_OFFLINE");},
  async estimate(){throw Error("TEST_QUOTE_UNAVAILABLE");}
 };
 const report=await probe(fake,{base64Image:"ZmFrZQ=="});
 assert.ok(report.model_checks.every(x=>x.catalog_state==="unverified"));
 assert.ok(report.synthetic_quote_checks.every(x=>x.quote_received===false));
 assert.equal(report.dedicated_capacity_confirmed,false);
});
test("estimate builder uses only fictional text and caller supplied image payload",()=>{
 const input="ZmFrZS1wbmc=";
 const quote=makeQuote(QUOTES[0],input);
 assert.equal(quote.endpoint,"/v1/extract/docling%3Aocr");
 assert.equal(quote.request.items[0].images[0].data,input);
 assert.equal(quote.request.items[0].images[0].format,"png");
 const chat=makeQuote(QUOTES.find(x=>x.operation==="chat"),input);
 assert.equal(chat.endpoint,"/v1/chat/completions");
 assert.match(JSON.stringify(chat.request),/fictional/);
});
test("production-dispatch gate blocks even quotes before medical data is sent",async()=>{
 let providerCalls=0;
 const mock={async extract(){providerCalls++},async estimate(){providerCalls++}};
 const guarded=budgetedSIEClient(mock,{}, {dispatchEnabled:false});
 await assert.rejects(guarded.extract("docling:ocr",{images:["SENSITIVE_EXAMPLE"]}),
  /SIE_PRODUCTION_DISPATCH_NOT_APPROVED/);
 assert.throws(()=>guarded.estimate("/v1/extract/docling%3Aocr",
  {items:[{text:"SENSITIVE_EXAMPLE"}]}),
  /SIE_PRODUCTION_DISPATCH_NOT_APPROVED/);
 assert.equal(providerCalls,0);
});
test("actual file-backed secret configuration requires external protected evidence",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-production-profile-"));
 const f=path.join(dir,"sie-api-key");
 try{
  fs.writeFileSync(f,"test-only-sie-not-a-real-key\n",{mode:0o600});
  const env=readyEnvironment({SIE_API_KEY_FILE:f});
  assert.equal(reviewSIEProductionEnv(env).status,"CONFIG_PRECHECK_PASS_NOT_RELEASE_APPROVAL");
  fs.chmodSync(f,0o644);
  assert.ok(reviewSIEProductionEnv(env).blocked_checks.includes("protected_sie_key_file"));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test("real production provider keeps OCR nonbillable and undispatched until enabled",async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-production-off-"));
 const keyPath=path.join(dir,"sie-api-key");
 fs.writeFileSync(keyPath,"fictional-secret-only-2345\n",{mode:0o600});
 let quotes=0,paid=0;
 const client={
  async getModel(){return {state:"available",inputs:["image"]};},
  async estimate(){quotes++;throw Error("QUOTE_MUST_NOT_LEAVE_SERVER");},
  async extract(){paid++;throw Error("PAID_MUST_NOT_RUN");},
  async close(){}
 };
 try{
  const env=readyEnvironment({
   SIE_API_KEY_FILE:keyPath,
   CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"false"
  });
  const provider=createSIEProvider({env,client,
   auditKey:Buffer.alloc(32,1),ledgerDirectory:path.join(dir,"ledger")});
  const png=Buffer.alloc(24);
  Buffer.from("89504e470d0a1a0a","hex").copy(png);
  png.writeUInt32BE(1600,16);
  png.writeUInt32BE(750,20);
  await assert.rejects(provider.ocrImage(png,"png"),
   /SIE_PRODUCTION_DISPATCH_NOT_APPROVED/);
  assert.equal(quotes,0);
  assert.equal(paid,0);
  await provider.close();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test("existing local SIE key imports only into protected ignored-style file and is idempotent",()=>{
 const {prepareSIEKeyFile}=require("../scripts/prepare-sie-key-file");
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-key-bridge-"));
 const secret="FICTIONAL_UNIT_TEST_SIE_KEY_NOT_REAL";
 try{
  fs.mkdirSync(path.join(root,"work"));
  fs.writeFileSync(path.join(root,".env.local"),
   "SIE_BASE_URL=https://api.superlinked.com\nSIE_API_KEY="+secret+"\n",
   {mode:0o600});
  const first=prepareSIEKeyFile(root);
  assert.equal(first.created_now,true);
  assert.equal(first.production_account_approved,false);
  const stat=fs.lstatSync(first.credential_file);
  assert.equal(stat.mode&0o077,0);
  assert.equal(fs.readFileSync(first.credential_file,"utf8").trim(),secret);
  assert.equal(JSON.stringify(first).includes(secret),false);
  const second=prepareSIEKeyFile(root);
  assert.equal(second.created_now,false);
  assert.equal(second.provider_calls,0);
  fs.writeFileSync(first.credential_file,"DIFFERENT_TEST_KEY\n",{mode:0o600});
  assert.throws(()=>prepareSIEKeyFile(root),/SIE_PROTECTED_KEY_ALREADY_DIFFERS/);
  assert.equal(fs.readFileSync(first.credential_file,"utf8").trim(),"DIFFERENT_TEST_KEY");
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test("SIE key bridge refuses insecure source, source endpoint and output permissions",()=>{
 const {prepareSIEKeyFile}=require("../scripts/prepare-sie-key-file");
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-key-bridge-reject-"));
 const original=path.join(root,".env.local");
 try{
  fs.mkdirSync(path.join(root,"work"));
  fs.writeFileSync(original,
   "SIE_BASE_URL=https://api.superlinked.com\nSIE_API_KEY=FAKE_SECURE_TEST_KEY\n",
   {mode:0o644});
  assert.throws(()=>prepareSIEKeyFile(root),/SIE_CONFIG_FILE_INSECURE_OR_NOT_REGULAR/);
  fs.chmodSync(original,0o600);
  fs.writeFileSync(original,
   "SIE_BASE_URL=http://not-sie.example\nSIE_API_KEY=FAKE_SECURE_TEST_KEY\n",
   {mode:0o600});
  assert.throws(()=>prepareSIEKeyFile(root),/SIE_SOURCE_OFFICIAL_ENDPOINT_REQUIRED/);
  fs.writeFileSync(original,
   "SIE_BASE_URL=https://api.superlinked.com\nSIE_API_KEY=FAKE_SECURE_TEST_KEY\n",
   {mode:0o600});
  const location=prepareSIEKeyFile(root).credential_file;
  fs.chmodSync(location,0o644);
  assert.throws(()=>prepareSIEKeyFile(root),
   /SIE_CREDENTIAL_FILE_PERMISSIONS_OR_SIZE_INVALID/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
