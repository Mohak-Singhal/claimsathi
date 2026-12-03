// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline-only scorer. Requires a previously frozen, authorized, blinded and
// adjudicated private hospital invoice dataset. No OCR inference, no cloud.
const fs=require("node:fs"),path=require("node:path"),
  crypto=require("node:crypto");
const {scoreLockedPredictions}=require("../src/ocr-real-corpus-acceptance");
const ROOT=path.resolve(__dirname,".."),WORK=path.join(ROOT,"work"),
  OUTPUT=path.join(WORK,"ocr-upgrade");
function privateJson(file,maxBytes=4*1024*1024){
  const target=path.resolve(ROOT,file),trueWork=fs.realpathSync(WORK);
  const real=fs.realpathSync(target),rel=path.relative(trueWork,real);
  if(!rel||rel===".."||rel.startsWith(".."+path.sep)||
      path.isAbsolute(rel)||!real.endsWith(".json"))throw Error("PRIVATE_JSON_NOT_UNDER_WORK");
  const bytes=fs.readFileSync(real);
  if(bytes.length<1||bytes.length>maxBytes)throw Error("PRIVATE_JSON_SIZE_INVALID");
  return {path:real,bytes,data:JSON.parse(bytes)};
}
function main(){
  const args=process.argv.slice(2);
  if(args.length!==3)throw Error("USAGE_MANIFEST_PREDICTIONS_OUTPUT_VERSION");
  const [manifestPath,predictionsPath,version]=args;
  if(!/^phase1-real-bill-score-v[1-9]\d*$/.test(version))
    throw Error("INVALID_REAL_BILL_SCORE_VERSION");
  const output=path.join(OUTPUT,version+".json");
  if(fs.existsSync(output))throw Error("REFUSE_TO_OVERWRITE_REAL_BILL_SCORE");
  const manifest=privateJson(manifestPath);
  const predictions=privateJson(predictionsPath,12*1024*1024);
  const result=scoreLockedPredictions(manifest.data,predictions.data,
    {root:path.dirname(manifest.path)});
  const report={kind:"REAL_INDIAN_BILL_LOCAL_ONLY_LOCKED_SCORING",
    model_inference_dispatched:false,
    original_source_images_exported:false,
    no_patient_names_or_line_descriptions_serialized:true,
    manifest_sha256:crypto.createHash("sha256").update(manifest.bytes).digest("hex"),
    prediction_sha256:crypto.createHash("sha256").update(predictions.bytes).digest("hex"),
    run_at:new Date().toISOString(),...result,
    production_approved:false};
  fs.mkdirSync(OUTPUT,{recursive:true,mode:0o700});
  fs.writeFileSync(output,JSON.stringify(report,null,2)+"\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("PHASE1_REAL_INDIAN_BILL_OFFLINE_SCORING",JSON.stringify({
    status:report.status,docs:report.documents||0,
    intake:report.intake?.status||"BLOCKED",
    production_approved:false,output}));
}
if(require.main===module)try{main()}catch(e){
  console.error("PHASE1_REAL_BILL_SCORING_FAILED",
    /^[A-Z0-9_]+$/.test(e.message||"")?e.message:"PRIVATE_DATA_OR_SCHEMA_INVALID");
  process.exitCode=1;
}
module.exports={main};
