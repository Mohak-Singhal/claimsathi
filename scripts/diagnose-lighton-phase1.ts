// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// No hosted OCR dispatch. Authenticated metadata + nonbillable estimate only.
// This cannot establish runtime capacity or resolve a previously unknown debit.
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const {SIEClient}=require("@superlinked/sie-sdk");
const root=path.resolve(__dirname,"..");
const work=path.join(root,"work/ocr-upgrade");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const EXPECTED_IMAGE="104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5";
async function main(){
  const out=path.join(work,"phase1-lighton-readonly-recheck-v1.json");
  if(fs.existsSync(out))throw Error("REFUSING_DIAGNOSTIC_OVERWRITE");
  const original=JSON.parse(fs.readFileSync(path.join(work,"phase1-hosted-cghs-v1.json"),"utf8"));
  const failed=original.models.find(x=>x.model==="lightonai/LightOnOCR-2-1B");
  if(!failed||failed.status!=="HOSTED_DISPATCH_ERROR_BILLING_UNKNOWN"||
      failed.error_name!=="ProvisioningError")
    throw Error("EXPECTED_PREVIOUS_PROVISIONING_FAILURE_NOT_FOUND");
  if(!process.env.SIE_API_KEY&&fs.existsSync(path.join(root,".env.local")))
    process.loadEnvFile(path.join(root,".env.local"));
  if(!process.env.SIE_API_KEY||(process.env.SIE_BASE_URL||"https://api.superlinked.com")!=="https://api.superlinked.com")
    throw Error("OFFICIAL_HOSTED_CREDENTIAL_REQUIRED");
  const source=path.join(work,"indian-cghs-2025.pdf");
  const tmp=path.join(work,"phase1-lighton-recheck-source");
  try{
    execFileSync("pdftoppm",["-f","8","-l","8","-r","180",
      "-singlefile","-png",source,tmp],{timeout:35000});
    const image=fs.readFileSync(tmp+".png");
    if(sha(image)!==EXPECTED_IMAGE)throw Error("SOURCE_RASTER_CHANGED");
    const c=new SIEClient("https://api.superlinked.com",{apiKey:process.env.SIE_API_KEY,timeoutMs:18000});
    const m=await c.getModel("lightonai/LightOnOCR-2-1B");
    const q=await c.estimate("/v1/extract/lightonai%2FLightOnOCR-2-1B",{
      items:[{images:[{data:image.toString("base64"),format:"png"}]}],
      params:{labels:[],options:{task:"<OCR>"}}
    });
    const result={
      kind:"LIGHTON_OCR_NO_INFERENCE_RECHECK",
      checked_at:new Date().toISOString(),
      image_sha256:EXPECTED_IMAGE,
      model:"lightonai/LightOnOCR-2-1B",
      catalog_state:m.state,model_revision:m.revision,
      listed_profiles:Object.keys(m.profiles||{}),
      listed_image_input:m.inputs?.includes("image")===true,
      quote_estimated_credits_decimal:String(q.estimated_credits_decimal??q.estimated_credits),
      quote_ratebook:q.rate_book_version,
      prior_live_result:failed.status,
      prior_error_class:failed.error_name,
      prior_charge_unknown:failed.billed_credits_decimal==null,
      new_inference_calls:0,
      new_charges:"0",
      runtime_provisioning_recovered:"NOT_TESTED",
      readiness:"CATALOGUE_AND_ESTIMATE_AVAILABLE_RUNTIME_PROVISIONING_NOT_VERIFIED",
      operator_instruction:"Do not auto-retry an unsettled request. If a replacement is needed, pin SIE_OCR_IMAGE_MODEL to a previously tested candidate only with an approved budget; recheck accuracy on actual Indian bills."
    };
    fs.writeFileSync(out,JSON.stringify(result,null,2)+"\n",
      {encoding:"utf8",flag:"wx",mode:0o600});
    console.log("PHASE1_LIGHTON_READONLY",JSON.stringify({
      status:result.readiness,quoted_credits:result.quote_estimated_credits_decimal,
      previous_billing_unknown:result.prior_charge_unknown,
      new_inference_calls:0,output:out}));
    await c.close();
  }finally{fs.rmSync(tmp+".png",{force:true});}
}
if(require.main===module)main().catch(e=>{
  console.error("PHASE1_LIGHTON_DIAGNOSTIC_ERROR",
    /^[A-Z0-9_]+$/.test(e.message||"")?e.message:"METADATA_OR_QUOTE_UNAVAILABLE");
  process.exitCode=1;
});
module.exports={main};