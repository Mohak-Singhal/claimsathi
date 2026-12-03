// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs/promises"),path=require("node:path"),os=require("node:os"),
  crypto=require("node:crypto"),{execFile}=require("node:child_process"),
  {promisify}=require("node:util");
const {scoreHostedCghs}=require("./score-hosted-cghs");
const exec=promisify(execFile);
const root=path.resolve(__dirname,"../work/ocr-upgrade");
const pdf=path.join(root,"indian-cghs-2025.pdf");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const PDF_SHA="85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf";
const PNG_SHA="104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5";
async function run(){
  if(sha(await fs.readFile(pdf))!==PDF_SHA)throw Error("OFFICIAL_SOURCE_CHANGED");
  const dest=path.join(root,"phase1-local-controls-v1.json");
  if(await fs.stat(dest).then(()=>true,()=>false))throw Error("REFUSE_BENCHMARK_OVERWRITE");
  const temp=await fs.mkdtemp(path.join(os.tmpdir(),"claimsathi-controls-"));
  try{
    await fs.chmod(temp,0o700);
    const raster=path.join(temp,"source");
    await exec("pdftoppm",["-f","8","-l","8","-r","180",
      "-singlefile","-png",pdf,raster],{timeout:35000});
    const png=await fs.readFile(raster+".png");
    if(sha(png)!==PNG_SHA)throw Error("SAME_SOURCE_IMAGE_REQUIRED");
    const results={};
    const {stdout:native}=await exec("pdftotext",
      ["-f","8","-l","8","-layout",pdf,"-"],{timeout:15000});
    results.native_pdf_text_layer={input_is_raster_image:false,mode:"native",
      text_sha256:sha(native),metrics:scoreHostedCghs(native),
      actual_provider_charged_credits:"0"};
    for(const psm of [3,6,11]){
      const started=Date.now();
      const {stdout:text}=await exec("tesseract",[raster+".png","stdout",
        "--psm",String(psm),"-l","eng"],{timeout:40000});
      results["tesseract_psm_"+psm]={input_is_raster_image:true,
        image_sha256:PNG_SHA,mode:psm,
        latency_ms:Date.now()-started,text_sha256:sha(text),
        metrics:scoreHostedCghs(text),
        actual_provider_charged_credits:"0"};
      console.log("PHASE1_LOCAL_CONTROL",psm,
        results["tesseract_psm_"+psm].metrics.exact_complete_rate_rows+"/25");
    }
    await fs.writeFile(dest,JSON.stringify({
      kind:"SAME_IMAGE_LOCAL_OCR_CONTROLS_NOT_HOSPITAL_BILL",
      public_source_sha256:PDF_SHA,source_page:8,model_image_sha256:PNG_SHA,
      raster_dpi:180,labels_independently_adjudicated:false,
      source_is_real_government_medical_tariff:true,
      patient_data_present:false,
      hosted_calls:0,results
    },null,2)+"\n",{flag:"wx",mode:0o600});
    console.log("PHASE1_LOCAL_CONTROL_SAVED",dest);
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
if(require.main===module)run().catch(e=>{console.error(
  "PHASE1_LOCAL_CONTROL_FAILED",/^[A-Z_]+$/.test(e.message||"")?e.message:"UNKNOWN");
  process.exitCode=1});
module.exports={run};