#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Operator-only optional billable ONE-image hosted SIE OCR bridge.
 *
 * Dry-run by default. Paid run requires BOTH explicit CLI --execute and
 * independent env CLAIMSATHI_HACKATHON_SIE_CREDITS_APPROVED exact phrase.
 * MAX cap is applied to the provider's preflight getModel+estimate call.
 *
 * NEVER uploads real medical records: the only source is pinned fictional PNG.
 */
const path=require("node:path");
const fs=require("node:fs");
const crypto=require("node:crypto");
const root=path.resolve(__dirname,"..");
const argv=process.argv.slice(2);
const execute=argv.includes("--execute");
const capArg=argv.find(x=>x.startsWith("--max-credits="));
const localeArg=argv.find(x=>x.startsWith("--locale="));
const cap=capArg?.slice("--max-credits=".length);
const locale=localeArg?.slice("--locale=".length)||"en";
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
async function main(){
 if(!execute){
  console.log(JSON.stringify({
   status:"DRY_RUN_NO_SIE_CALLS",
   source:"pinned fictional PNG only",
   runnable_subsequent_path:"recorded hosted OCR → typed bill → fictional policy rules",
   payment_authorization:"SEPARATE EXPLICIT OPERATOR APPROVAL REQUIRED",
   intended_new_calls:0,
   note:"A paid run needs --execute, --max-credits=..., and the exact account approval environment variable. This has NOT run paid inference."
  }));
  return;
 }
 // Fail before creating an SDK client or reading an API key.
 if(process.env.CLAIMSATHI_HACKATHON_SIE_CREDITS_APPROVED!==
   "I_APPROVE_ONE_SYNTHETIC_SIE_OCR_CALL")
  throw Error("HACKATHON_PAID_DISPATCH_NOT_APPROVED");
 if(argv.some(x=>!x.match(/^--(?:execute|max-credits=[0-9.]+|locale=(?:en|hi|hinglish))$/)))
  throw Error("HACKATHON_UNKNOWN_FLAG");
 if(!cap||!["en","hi","hinglish"].includes(locale))
  throw Error("HACKATHON_SPEND_CAP_OR_LOCALE_REQUIRED");
 const {micro,runOnce}=require("../src/hackathon-authorized-sie-run");
 const value=micro(cap);
 if(value<1n||value>250000000n)
  throw Error("HACKATHON_CREDIT_CAP_NOT_WITHIN_APPROVED_BOUNDS");
 if(!process.env.SIE_API_KEY && fs.existsSync(path.join(root,".env.local")) &&
   typeof process.loadEnvFile==="function")
  process.loadEnvFile(path.join(root,".env.local"));
 if(!process.env.SIE_API_KEY)throw Error("HACKATHON_SIE_API_KEY_NOT_CONFIGURED");
 if(process.env.SIE_BASE_URL!=="https://api.superlinked.com")
  throw Error("HACKATHON_OFFICIAL_SIE_HOST_REQUIRED");
 // This cap is consumed by provider.ocrImage's quoted getModel+estimate gate.
 process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=cap;
 // No guard call: new claimant draft is still held until separately quoted
 // and approved. Never conflate OCR budget with guard+translation budget.
 const {createSIEProvider}=require("../src/sie-provider");
 const provider=createSIEProvider();
 const dir=path.join(root,"work","hackathon-authorized-hosted-sie");
 try{
  const result=await runOnce({
   provider,capCredits:cap,locale,
   approval:process.env.CLAIMSATHI_HACKATHON_SIE_CREDITS_APPROVED,
   onOcrResult:async observation=>{
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const raw=JSON.stringify(observation,null,2)+"\n";
    const receipt=crypto.randomUUID();
    const target=path.join(dir,"raw-ocr-"+receipt+".json");
    fs.writeFileSync(target,raw,{mode:0o600,flag:"wx"});
    console.log(JSON.stringify({status:"SYNTHETIC_HOSTED_OCR_RECEIPT_SAVED",
      private_path:target,sha256:sha(Buffer.from(raw)),
      provider_request_id:observation.usage?.request_id||null,
      model:observation.model,estimated_credits:observation.quote?.estimated_credits||null,
      billable_attempt_possible:true}));
   }
  });
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const target=path.join(dir,"one-ocr-"+new Date().toISOString().replace(/[:.]/g,"-")+".json");
  const safe=JSON.stringify(result,null,2)+"\n";
  fs.writeFileSync(target,safe,{mode:0o600,flag:"wx"});
  console.log(JSON.stringify({
   status:"HOSTED_SIE_ONE_SYNTHETIC_IMAGE_OCR_EXECUTED",
   file:target,file_sha256:sha(Buffer.from(safe)),
   model:result.sie_receipts.model_names,
   estimated_credits:result.sie_quote.estimated_credits,
   usage_request_ids:result.sie_receipts.request_ids,
   claim_submission:false,money_moved:false,
   message_delivered:false,guard_new_message:"NOT_RUN"
  }));
 }finally{await provider.close();}
}
if(require.main===module)main().catch(e=>{
 console.error(JSON.stringify({
  status:e.hackathon_hosted_ocr_dispatched?
   "HOSTED_OCR_DISPATCHED_BUT_DOWNSTREAM_EVALUATION_BLOCKED":
   "HOSTED_SIE_CALL_NOT_CONFIRMED",
  error:e.message,
  possible_billable_ocr_call:e.hackathon_hosted_ocr_dispatched===true,
  provider_request_id:e.hackathon_hosted_request_id||null,
  message_delivered:false,financial_commitment:false
 }));
 process.exitCode=2;
});
module.exports={main};
