// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {createSIEProvider}=require("../src/sie-provider");
function withProductionCredential(action) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-prod-"));
 const file=path.join(root,"sie-api-key");
 fs.writeFileSync(file,"unit-test-sie-key-123456\n",{mode:0o600});
 try {
  return action(hostedEnv({NODE_ENV:"production",SIE_API_KEY:undefined,
   SIE_API_KEY_FILE:file}));
 } finally {fs.rmSync(root,{recursive:true,force:true});}
}
const png=(w=1600,h=750)=>{
 const b=Buffer.alloc(24);
 Buffer.from("89504e470d0a1a0a","hex").copy(b);
 b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b;
};
function client({credits="186.000000",error=null}={}){
 const calls=[];
 const mock={
  calls,
  async getModel(model){calls.push(["catalog",model]);return {state:"available",inputs:["image"]};},
  async estimate(endpoint,body){calls.push(["estimate",endpoint,body.params]);
    return {estimated_credits_decimal:credits,rate_book_version:"test-price-book"};},
  async extract(model,_item,opts){calls.push(["extract",model,opts]);
    if(error)throw error;
    return {data:{text:"Fictional billing text"},request:{
      id:"local-test",creditsDebitedDecimal:credits,rateBookVersion:"test-price-book"}};
  }
 };
 return mock;
}
const hostedEnv=(more={})=>({
 SIE_BASE_URL:"https://api.superlinked.com",
 SIE_API_KEY:"only-a-unit-test-key",...more
});
test("hosted default uses SIE Docling only, after model check and quote",async()=>{
 const mock=client();
 const provider=createSIEProvider({env:hostedEnv(),client:mock});
 const result=await provider.ocrImage(png(),"png");
 assert.equal(result.model,"docling:ocr");
 assert.equal(result.text,"Fictional billing text");
 assert.deepEqual(mock.calls.map(x=>x[0]),["catalog","estimate","extract"]);
 assert.equal(mock.calls[0][1],"docling:ocr");
 assert.equal(mock.calls[2][1],"docling:ocr");
 assert.deepEqual(mock.calls[2][2],{labels:[]});
 assert.equal(result.quote.estimated_credits,"186.000000");
 assert.equal(result.quote.max_credits,"200.000000");
 assert.equal(result.usage.credits_debited,"186.000000");
 assert.equal(result.requires_source_review,true);
});
test("provisioning failure never auto-calls another SIE model or retries",async()=>{
 const error=Error("provider unavailable");error.name="ProvisioningError";
 const mock=client({error});
 const provider=createSIEProvider({env:hostedEnv(),client:mock});
 await assert.rejects(provider.ocrImage(png(),"png"),e=>e.name==="ProvisioningError");
 assert.deepEqual(mock.calls.map(x=>x[0]),["catalog","estimate","extract"]);
 assert.equal(mock.calls.filter(x=>x[0]==="extract").length,1);
});
test("an explicitly pinned GLM path stays SIE-first with model-specific options",async()=>{
 const mock=client({credits:"25.000000"});
 const provider=createSIEProvider({
   env:hostedEnv({SIE_OCR_IMAGE_MODEL:"zai-org/GLM-OCR"}),client:mock
 });
 const result=await provider.ocrImage(png(),"png");
 assert.equal(result.model,"zai-org/GLM-OCR");
 assert.equal(result.quote.estimated_credits,"25.000000");
 assert.deepEqual(mock.calls[2][2],{labels:[],adapterOptions:{task:"<OCR>"}});
 assert.equal(mock.calls.filter(x=>x[0]==="extract").length,1);
});
test("over-budget quotes fail closed before any paid request",async()=>{
 const mock=client({credits:"200.000001"});
 const provider=createSIEProvider({env:hostedEnv(),client:mock});
 await assert.rejects(provider.ocrImage(png(),"png"),/SIE_OCR_IMAGE_ESTIMATED_CREDITS_OVER_CAP/);
 assert.deepEqual(mock.calls.map(x=>x[0]),["catalog","estimate"]);
});
test("bad, missing or unpriced quotes never initiate paid extraction",async()=>{
 for(const credits of ["?",null,"not-a-number"]){
  const mock=client({credits});
  const provider=createSIEProvider({env:hostedEnv(),client:mock});
  await assert.rejects(provider.ocrImage(png(),"png"),/SIE_OCR_QUOTE_UNAVAILABLE/);
  assert.equal(mock.calls.filter(x=>x[0]==="extract").length,0);
 }
});
test("credit cap is bounded, explicit and validated before dispatch",async()=>{
 for(const value of ["0","251","-1","invalid"]){
  const mock=client();
  const provider=createSIEProvider({
    env:hostedEnv({SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:value}),client:mock
  });
  await assert.rejects(provider.ocrImage(png(),"png"),/SIE_OCR_/);
  assert.equal(mock.calls.filter(x=>x[0]==="extract").length,0);
 }
});
test("poor quality screenshot held locally before catalogue, estimate, or dispatch",async()=>{
 const mock=client();
 const provider=createSIEProvider({env:hostedEnv(),client:mock});
 const result=await provider.ocrImage(png(180,85),"png");
 assert.equal(result.quality_hold.status,"RESCAN_REQUIRED");
 assert.equal(result.text,"");
 assert.equal(result.usage,null);
 assert.equal(mock.calls.length,0);
});
test("non-hosted explicit SIE endpoint remains a single model call without remote quote",async()=>{
 const mock={calls:[],async extract(model,data,options){
  this.calls.push({model,options});return {data:{text:"Local SIE response"}};
 }};
 const provider=createSIEProvider({env:{
  SIE_BASE_URL:"http://127.0.0.1:8080",
  SIE_OCR_IMAGE_MODEL:"docling:ocr"
 },client:mock});
 const response=await provider.ocrImage(png(),"png");
 assert.equal(response.text,"Local SIE response");
 assert.equal(response.model,"docling:ocr");
 assert.equal(mock.calls.length,1);
});

const fakePdf=()=>Buffer.from("%PDF-1.7\n% Synthetic one-page fixture without patient data\n");
function pdfMock({credits="186.000000",error=null}={}){
 const calls=[];
 return {
  calls,
  async getModel(model){calls.push(["catalog",model]);return {state:"available",inputs:["document","image"]};},
  async estimate(endpoint,body){
   calls.push(["estimate",endpoint,body.items?.[0]?.document?.format]);
   return {estimated_credits_decimal:credits,rate_book_version:"fictional-price-catalog"};},
  async extract(model,data,options){
   calls.push(["extract",model,data.document?.format,options]);
   if(error)throw error;
   return {data:{markdown:"| Amount | INR 500.00 |"},
    request:{creditsDebitedDecimal:credits,id:"fictional-request"}};
  }
 };
}
test("hosted SIE PDF OCR requires model availability and quote before one paid request",async()=>{
 const mock=pdfMock();
 const provider=createSIEProvider({
  env:hostedEnv({SIE_OCR_PDF_MAX_ESTIMATED_CREDITS:"200"}),client:mock
 });
 const result=await provider.ocrPdf(fakePdf());
 assert.equal(result.model,"docling:ocr");
 assert.deepEqual(mock.calls.map(x=>x[0]),["catalog","estimate","extract"]);
 assert.deepEqual(mock.calls[1].slice(1),["/v1/extract/docling%3Aocr","pdf"]);
 assert.equal(result.quote.estimated_credits,"186.000000");
 assert.equal(result.usage.credits_debited,"186.000000");
 assert.equal(result.requires_source_review,true);
});
test("hosted PDF rejects unaffordable or unknown quote before dispatch",async()=>{
 for(const credits of ["200.000001","?",null]){
  const mock=pdfMock({credits});
  const provider=createSIEProvider({env:hostedEnv(),client:mock});
  await assert.rejects(provider.ocrPdf(fakePdf()),/SIE_OCR_/);
  assert.deepEqual(mock.calls.map(x=>x[0]),["catalog","estimate"]);
 }
});
test("hosted PDF explicitly rejects unquoted second OCR raster pass before any request",async()=>{
 const mock=pdfMock();
 const provider=createSIEProvider({env:hostedEnv({SIE_PDF_RASTER_REVIEW:"1"}),client:mock});
 await assert.rejects(provider.ocrPdf(fakePdf()),/SIE_HOSTED_PDF_RASTER_REVIEW_UNQUOTED_DISABLED/);
 assert.equal(mock.calls.length,0);
});
test("hosted PDF rejects invalid credit cap and unsupported model catalog",async()=>{
 const m1=pdfMock();
 const provider=createSIEProvider({env:hostedEnv({
  SIE_OCR_PDF_MAX_ESTIMATED_CREDITS:"251"}),client:m1});
 await assert.rejects(provider.ocrPdf(fakePdf()),/SIE_OCR_PDF_CREDIT_CAP_INVALID/);
 assert.equal(m1.calls.length,0);
 const m2=pdfMock();
 m2.getModel=async()=>({state:"available",inputs:["image"]});
 const provider2=createSIEProvider({env:hostedEnv(),client:m2});
 await assert.rejects(provider2.ocrPdf(fakePdf()),/SIE_OCR_MODEL_NOT_AVAILABLE_FOR_PDF/);
 assert.equal(m2.calls.filter(x=>x[0]==="extract").length,0);
});

test("production SIE transport pins all model calls to dedicated capacity", () => {
 withProductionCredential(env=>{
  const { productionSIETransport } = require("../src/sie-provider");
  const config = productionSIETransport(env, env.SIE_BASE_URL);
  assert.equal(config.hosted, true);
  assert.equal(config.primaryRemote, "forbid");
  assert.equal(config.retryRemote, "forbid");
  assert.equal(config.primaryWaitForCapacity, false);
  const settings = [];
  class MockSIEClient {
   constructor(baseUrl, options) { settings.push({ baseUrl, options }); }
  }
  const provider = createSIEProvider({
   env, clientConstructor: MockSIEClient, budgetController:{}
  });
  assert.equal(provider.configured, true);
  assert.equal(settings.length, 2, "primary and retry must be separate protected clients");
  assert.ok(settings.every(x => x.baseUrl === "https://api.superlinked.com"));
  assert.ok(settings.every(x => x.options.remote === "forbid"));
  assert.ok(settings.every(x => x.options.apiKey === "unit-test-sie-key-123456"));
  assert.equal(settings[0].options.waitForCapacity, false);
  assert.equal(settings[0].options.provisionTimeout,1000);
  assert.equal(settings[1].options.waitForCapacity, false);
  assert.equal(settings[1].options.provisionTimeout, 1000);
 });
});

test("production SIE transport refuses missing file, unofficial endpoint, and relay override", () => {
 withProductionCredential(prod=>{
  for (const override of [
   { SIE_API_KEY_FILE: undefined },
   { SIE_API_KEY: "ambiguous-inline-key" },
   { SIE_BASE_URL: "http://127.0.0.1:8080" },
   { SIE_BASE_URL: "http://api.superlinked.com" },
   { SIE_BASE_URL: "https://api.superlinked.com/other" }
  ]) {
   assert.throws(() => createSIEProvider({ env: { ...prod, ...override } }),
     /PRODUCTION_SIE_|SIE_CREDENTIAL_SOURCE_AMBIGUOUS/);
  }
  assert.throws(() => createSIEProvider({
   env: { ...prod, SIE_OCR_RETRY_RELAY_ALLOWED: "1" }
  }), /PRODUCTION_SIE_RELAY_OVERRIDE_FORBIDDEN/);
 });
});

test("hackathon non-production SIE model serving remains backward compatible", () => {
 const { productionSIETransport } = require("../src/sie-provider");
 const env = hostedEnv({ NODE_ENV: "test" });
 const config = productionSIETransport(env, env.SIE_BASE_URL);
 assert.equal(config.primaryRemote, undefined);
 assert.equal(config.retryRemote, "forbid");
 assert.equal(config.primaryWaitForCapacity, true);
 assert.equal(productionSIETransport({
  ...env, SIE_OCR_RETRY_RELAY_ALLOWED: "1"
 }, env.SIE_BASE_URL).retryRemote, undefined);
});

test("production SIE credential file rejects world-readable, symlinked and ambiguous keys", () => {
 const { readSIECredential, sieCredentialReady } = require("../src/sie-credential");
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-secret-policy-"));
 const file=path.join(folder,"key");
 const link=path.join(folder,"alias");
 try {
  fs.writeFileSync(file,"synthetic-test-credential-4567\n",{mode:0o600});
  const env={NODE_ENV:"production",SIE_API_KEY_FILE:file};
  assert.equal(readSIECredential(env),"synthetic-test-credential-4567");
  assert.equal(sieCredentialReady(env),true);
  assert.equal(sieCredentialReady({...env,SIE_API_KEY:"inline-different"}),false);
  assert.throws(()=>readSIECredential({...env,SIE_API_KEY:"inline-different"}),
    /SIE_CREDENTIAL_SOURCE_AMBIGUOUS/);
  fs.chmodSync(file,0o644);
  assert.equal(sieCredentialReady(env),false);
  assert.throws(()=>readSIECredential(env),
    /SIE_CREDENTIAL_FILE_PERMISSIONS_OR_SIZE_INVALID/);
  fs.chmodSync(file,0o600);
  fs.symlinkSync(file,link);
  assert.equal(sieCredentialReady({...env,SIE_API_KEY_FILE:link}),false);
  assert.equal(sieCredentialReady({...env,SIE_API_KEY_FILE:"relative-file"}),false);
  assert.equal(sieCredentialReady({NODE_ENV:"production",SIE_API_KEY:"inline-only"}),false);
  assert.equal(readSIECredential({NODE_ENV:"test",SIE_API_KEY:"dev-only-test"}),"dev-only-test");
 } finally {fs.rmSync(folder,{recursive:true,force:true});}
});

test("provider shutdown releases both independent SIE client transports", async () => {
 let closed=0;
 class MockSIEClient {
  async close() { closed += 1; }
 }
 const provider=createSIEProvider({
  env:hostedEnv({NODE_ENV:"test"}),clientConstructor:MockSIEClient
 });
 await provider.close();
 assert.equal(closed,2);
});
