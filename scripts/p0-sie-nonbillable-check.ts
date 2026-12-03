#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/*
 * Read-only SIE P0 catalog / quotation probe.
 * Never calls client.extract, client.chatCompletions or any inference endpoint.
 * Only fictional administrative text; no patient data, no payment authorization.
 */
const fs=require("node:fs"),path=require("node:path");
const {SIEClient}=require("@superlinked/sie-sdk");
const {LABELS}=require("../src/sie-expense-classifier");
const {safeDecisionPayload}=require("../src/privacy-screen");
const MAX_CHARS=10000;
function loadEnvironment(file=path.join(__dirname,"..",".env.local")){
 if(!fs.existsSync(file))return {};
 const st=fs.lstatSync(file);
 if(!st.isFile()||st.isSymbolicLink()||(st.mode&0o077)!==0)
   throw Error("SIE_CONFIG_FILE_INSECURE_OR_NOT_REGULAR");
 const out={};
 for(const line of fs.readFileSync(file,"utf8").split(/\r?\n/)){
  const match=line.match(/^\s*(SIE_BASE_URL|SIE_API_KEY)\s*=\s*(.*?)\s*$/);
  if(match)out[match[1]]=match[2].replace(/^["']|["']$/g,"");
 }
 return out;
}
const checks=[
 {key:"expense_classification",model:"knowledgator/gliclass-instruct-large-v1.0",
  endpoint:"/v1/extract/knowledgator%2Fgliclass-instruct-large-v1.0",
  body:{items:[{text:"Fictional X-ray chest charge"}],params:{labels:[...LABELS],options:{threshold:0}}},
  required_input:"text",required_output:"json"},
 {key:"readiness_decide",model:"fastino/GLiNER2.5-Decide",
  endpoint:"/v1/extract/fastino%2FGLiNER2.5-Decide",
  body:{items:[{text:JSON.stringify(safeDecisionPayload(["bill_missing","policy_schedule_missing"]))}],
    params:{labels:["needs_manual_review","request_missing_documents","unknown"],options:{threshold:0}}},
  required_input:"text",required_output:"json"}
];
function checkResult(meta,quote,check){
 const available=meta?.state==="available"&&
   Array.isArray(meta.inputs)&&meta.inputs.includes(check.required_input)&&
   Array.isArray(meta.outputs)&&meta.outputs.includes(check.required_output);
 const raw=quote?.estimated_credits_decimal??quote?.estimated_credits;
 const valid=typeof raw==="string"&&/^(0|[1-9]\d{0,8})(?:\.\d{1,6})?$/.test(raw)&&Number(raw)>0;
 return {key:check.key,model:check.model,model_available:available,
  nonbillable_quote_valid:valid,estimated_credits:valid?raw:null,
  rate_book_version:typeof quote?.rate_book_version==="string"?quote.rate_book_version:null,
  paid_inference_performed:false,ready_for_paid_test:false,
  blocker:!available?"MODEL_NOT_AVAILABLE":!valid?"CREDIT_QUOTE_UNAVAILABLE":"EXPLICIT_BUDGET_AND_PROCESSING_AUTHORIZATION_REQUIRED"};
}
async function probe(client,descriptors=checks){
 const results=[];
 for(const check of descriptors){
  let meta,quote;
  try{
   meta=await client.getModel(check.model);
   if(meta?.state==="available"&&meta.inputs?.includes(check.required_input)&&meta.outputs?.includes(check.required_output))
     quote=await client.estimate(check.endpoint,check.body);
   results.push(checkResult(meta,quote,check));
  }catch{
   results.push({key:check.key,model:check.model,model_available:false,
    nonbillable_quote_valid:false,estimated_credits:null,rate_book_version:null,
    paid_inference_performed:false,ready_for_paid_test:false,blocker:"CATALOG_OR_ESTIMATE_UNAVAILABLE"});
  }
 }
 return {kind:"CLAIMSATHI_P0_NONBILLABLE_SIE_CHECK_V1",
   checked_at:new Date().toISOString(),synthetic_only:true,
   remote_operations:["getModel","estimate"],
   paid_inference_calls:0,patient_data_transmitted:false,
   authorization_granted:false,results};
}
async function main(){
 if(process.argv.length>2)throw Error("NO_COMMAND_LINE_SECRETS_OR_ARGS_ALLOWED");
 const config=loadEnvironment();
 if(!config.SIE_API_KEY||!config.SIE_BASE_URL)
   throw Error("SIE_LOCAL_CONNECTION_NOT_CONFIGURED");
 const parsed=new URL(config.SIE_BASE_URL);
 if(parsed.protocol!=="https:"||parsed.hostname!=="api.superlinked.com"||parsed.username||parsed.password)
   throw Error("SIE_ENDPOINT_UNEXPECTED");
 const client=new SIEClient(config.SIE_BASE_URL,{apiKey:config.SIE_API_KEY,timeoutMs:12000});
 const report=await probe(client);
 // Only models, price quotes and flags. No keys or source document text.
 const json=JSON.stringify(report);
 if(json.length>MAX_CHARS)throw Error("READINESS_REPORT_TOO_LARGE");
 console.log(json);
}
if(require.main===module)main().catch(e=>{console.error("SIE_NONBILLABLE_CHECK_UNAVAILABLE",e.code||e.name||"ERROR");process.exitCode=2;});
module.exports={loadEnvironment,checkResult,probe,checks};
