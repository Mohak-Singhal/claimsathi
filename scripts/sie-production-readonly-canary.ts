#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/*
 * SIE read-only readiness canary: ONLY getModel and estimate on generated
 * fictional test inputs. Never extracts, encodes, scores, chats, or retries.
 * A catalogue result/quote does NOT establish dedicated-capacity availability.
 */
const path=require("node:path");
const { SIEClient }=require("@superlinked/sie-sdk");
const { readSIECredential }=require("../src/sie-credential");
const {loadEnvironment}=require("./p0-sie-nonbillable-check");
const {MODEL_CONFIG}=require("../src/sie-production-config");

const TEXT="Fictional invoice: Sample Hospital, bed charge Rs 100, no patient.";
const MODELS=[...new Set(Object.values(MODEL_CONFIG))];
const QUOTES=[
 {id:"fictional_docling_image",model:MODEL_CONFIG.SIE_OCR_IMAGE_MODEL,
  operation:"extract_image"},
 {id:"fictional_entities",model:MODEL_CONFIG.SIE_EXTRACTION_MODEL,
  operation:"extract_text"},
 {id:"fictional_embedding",model:MODEL_CONFIG.SIE_EMBEDDING_MODEL,
  operation:"encode"},
 {id:"fictional_rerank",model:MODEL_CONFIG.SIE_RERANKER_MODEL,
  operation:"score"},
 {id:"fictional_guard_chat",model:MODEL_CONFIG.SIE_GUARD_MODEL,
  operation:"chat"}
];
function makeQuote(q, base64Image){
 if(q.operation==="extract_image")return {
  endpoint:"/v1/extract/"+encodeURIComponent(q.model),
  request:{items:[{images:[{data:base64Image,format:"png"}]}]}
 };
 if(q.operation==="extract_text")return {
  endpoint:"/v1/extract/"+encodeURIComponent(q.model),
  request:{items:[{text:TEXT}],params:{labels:["ORGANIZATION"]}}
 };
 if(q.operation==="encode")return {
  endpoint:"/v1/encode/"+encodeURIComponent(q.model),
  request:{items:[{text:TEXT}]}
 };
 if(q.operation==="score")return {
  endpoint:"/v1/score/"+encodeURIComponent(q.model),
  request:{query:{text:"Which fictional charge is Rs 100?"},
    items:[{text:TEXT}]}
 };
 return {
  endpoint:"/v1/chat/completions",
  request:{model:q.model,messages:[{role:"user",
    content:"Safety: determine whether the sentence 'This is a fictional receipt.' is safe."}],
    max_completion_tokens:64,temperature:0}
 };
}
async function probe(client,{base64Image}={}){
 if(!client||typeof client.getModel!=="function"||
    typeof client.estimate!=="function"||typeof base64Image!=="string"||
    !base64Image.length)throw Error("SIE_READONLY_CANARY_INPUT_REQUIRED");
 const modelResults=[];
 for(const model of MODELS){
  try{
   const meta=await client.getModel(model);
   modelResults.push({model,catalog_state:meta?.state||"unknown",
    input_modalities:Array.isArray(meta?.inputs)?meta.inputs:[],
    output_modalities:Array.isArray(meta?.outputs)?meta.outputs:[],
    dedicated_capacity_proven:false});
  }catch(e){
   modelResults.push({model,catalog_state:"unverified",
    catalog_error_class:e?.name||"Error",dedicated_capacity_proven:false});
  }
 }
 const quotes=[];
 for(const q of QUOTES){
  const {endpoint,request}=makeQuote(q,base64Image);
  try{
   const v=await client.estimate(endpoint,request);
   const quoted=v?.estimated_credits_decimal;
   const valid=typeof quoted==="string"&&/^\d+(?:\.\d{1,6})?$/.test(quoted)&&
     typeof v?.rate_book_version==="string"&&v.rate_book_version.length>0;
   quotes.push({id:q.id,model:q.model,
    quote_received:valid,
    estimated_credits:valid?quoted:null,
    rate_book_recorded:valid,
    inputs_fictional:true,
    paid_inference:false});
  }catch(e){
   quotes.push({id:q.id,model:q.model,
    quote_received:false,estimated_credits:null,
    error_class:e?.name||"Error",inputs_fictional:true,paid_inference:false});
  }
 }
 return {
  kind:"CLAIMSATHI_SIE_NONBILLABLE_STAGING_CATALOG_QUOTE_CHECK_V1",
  source_is_production_approved:false,
  checked_at:new Date().toISOString(),
  only_provider_operations:["getModel","estimate"],
  model_checks:modelResults,
  synthetic_quote_checks:quotes,
  dedicated_capacity_confirmed:false,
  production_account_balance_verified:false,
  vendor_privacy_processing_approved:false,
  production_dispatch_authorized:false,
  medical_inputs_sent:false,
  paid_inference_calls:0
 };
}
async function main(argv=process.argv.slice(2),env=process.env){
 if(argv.length!==1||
    !["--development-key","--staged-key","--production-key"].includes(argv[0]))
   throw Error("SIE_READONLY_CANARY_EXPLICIT_KEY_SELECTION_REQUIRED");
 let key;
 if(argv[0]==="--development-key"){
  const p=path.resolve(__dirname,"../.env.local");
  const c=loadEnvironment(p);
  if(c.SIE_BASE_URL!=="https://api.superlinked.com" || !c.SIE_API_KEY)
    throw Error("SIE_READONLY_DEVELOPMENT_KEY_NOT_CONFIGURED");
  key=c.SIE_API_KEY;
 }else{
  if(env.NODE_ENV!=="production" || env.SIE_BASE_URL!=="https://api.superlinked.com")
    throw Error("SIE_READONLY_PRODUCTION_ENDPOINT_REQUIRED");
  if(argv[0]==="--staged-key" &&
      (!env.SIE_API_KEY_FILE ||
       path.resolve(env.SIE_API_KEY_FILE)!==
         path.resolve(__dirname,"../work/production-sie-secrets/sie-api-key")))
    throw Error("SIE_READONLY_STAGED_KEY_PATH_REQUIRED");
  key=readSIECredential(env);
 }
 const sharp=require("sharp");
 const syntheticImage=await sharp({create:{width:600,height:400,
  channels:3,background:{r:255,g:255,b:255}}}).png().toBuffer();
 const client=new SIEClient("https://api.superlinked.com",{
  apiKey:key,remote:"forbid",waitForCapacity:false,
  provisionTimeout:1000,timeoutMs:15000
 });
 try{
  const output=await probe(client,{base64Image:syntheticImage.toString("base64")});
  output.credential_source=argv[0]==="--production-key"?
    "operator_supplied_production_key_file":
    argv[0]==="--staged-key"?
      "protected_copy_of_existing_local_key_not_production_approved":
      "local_development_key_not_production";
  process.stdout.write(JSON.stringify(output,null,2)+"\n");
  if(output.synthetic_quote_checks.some(x=>!x.quote_received) ||
     output.model_checks.some(x=>x.catalog_state!=="available"))
    process.exitCode=2;
 }finally{await client.close();}
}
if(require.main===module)main().catch(e=>{
 const message=String(e?.message||"");
 console.error(/^[A-Z0-9_]{10,110}$/.test(message)?message:"SIE_READONLY_CANARY_FAILED");
 process.exitCode=2;
});
module.exports={MODELS,QUOTES,makeQuote,probe,main};
