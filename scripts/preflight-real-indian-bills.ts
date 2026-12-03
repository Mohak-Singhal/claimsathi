// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Zero inference, zero patient-data export. A manifest is supplied only after
 * lawful local authorization/deidentification and independent annotation.
 *
 * Usage:
 *  node scripts/preflight-real-indian-bills.js
 *  node scripts/preflight-real-indian-bills.js work/private-indian-ocr/manifest.json phase1-real-bill-preflight-v2
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {validateSourceManifest,scoreLockedPredictions}=require("../src/ocr-real-corpus-acceptance");
const ROOT=path.resolve(__dirname,"..");
const outputRoot=path.join(ROOT,"work/ocr-upgrade");
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
const basename="phase1-real-bill-preflight-v1";
function main(){
  const args=process.argv.slice(2);
  if(args.length>2)throw Error("USAGE_MANIFEST_AND_OPTIONAL_VERSION");
  const name=args[1]||basename;
  if(!/^phase1-real-bill-preflight-v[1-9]\d*$/.test(name))
    throw Error("INVALID_PREFLIGHT_OUTPUT_NAME");
  const reportPath=path.join(outputRoot,name+".json");
  if(fs.existsSync(reportPath))throw Error("NEVER_OVERWRITE_EXISTING_PREFLIGHT_REPORT");
  const manifestLocation=args[0]?path.resolve(ROOT,args[0]):null;
  const safeRoot=path.join(ROOT,"work");
  if(manifestLocation&&(!manifestLocation.startsWith(safeRoot+path.sep)||
      !manifestLocation.endsWith(".json")))
    throw Error("MANIFEST_MUST_BE_LOCAL_PRIVATE_WORK_JSON");
  let result,manifestDigest=null;
  if(!manifestLocation){
    result={status:"BLOCKED_NO_REAL_INDIAN_HOSPITAL_BILL_CORPUS",
      acceptance_passed:false,
      eligible_for_offline_local_evaluation:false,
      eligible_for_hosted_inference:false,
      blockers:["GENUINE_CONSENTED_DEIDENTIFIED_CORPUS_NOT_PROVIDED",
        "INDEPENDENT_DUAL_ANNOTATIONS_NOT_PROVIDED",
        "HOSTED_VENDOR_PROCESSING_PERMISSION_NOT_PROVIDED"],
      operator_action:"Use the private manifest template in docs/ocr-indian-hospital-bill-corpus-intake.md"};
  }else{
    const real=fs.realpathSync(manifestLocation);
    const workReal=fs.realpathSync(safeRoot);
    const rel=path.relative(workReal,real);
    if(rel===".."||rel.startsWith(".."+path.sep)||path.isAbsolute(rel))
      throw Error("MANIFEST_REALPATH_OUTSIDE_WORK");
    const bytes=fs.readFileSync(real);
    if(bytes.length>2*1024*1024||bytes.length===0)
      throw Error("MANIFEST_TOO_LARGE_OR_EMPTY");
    manifestDigest=hash(bytes);
    const manifest=JSON.parse(bytes);
    result=validateSourceManifest(manifest,path.dirname(real));
    result.acceptance_passed=false;
    result.status=result.eligible_for_offline_local_evaluation?
      "INTAKE_READY_FOR_INDEPENDENT_HUMAN_REVIEW_NOT_APPROVED":
      "REAL_CORPUS_INTAKE_BLOCKED";
    // This command is a source/rights preflight. OCR is deliberately not run.
    result.hosted_inference_attempted=false;
  }
  const report={kind:"PHASE1_INDIAN_HOSPITAL_BILL_PRIVACY_AND_EVIDENCE_PREFLIGHT",
    run_at:new Date().toISOString(),
    manifest_sha256:manifestDigest,
    classification:"METADATA_ONLY_NO_PATIENT_DATA_OR_INFERENCE",
    ...result};
  fs.mkdirSync(outputRoot,{recursive:true,mode:0o700});
  fs.writeFileSync(reportPath,JSON.stringify(report,null,2)+"\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("PHASE1_INDIAN_CORPUS_PREFLIGHT",JSON.stringify({
    status:report.status,documents:report.documents??0,
    blockers:report.blockers||report.failures||[],
    hosted_inference_attempted:false,output:reportPath}));
}
if(require.main===module)try{main()}catch(e){
  console.error("PHASE1_INDIAN_CORPUS_PREFLIGHT_FAILED",
    /^[A-Z0-9_]+$/.test(e.message||"")?e.message:"INVALID_INPUT_OR_MANIFEST");
  process.exitCode=1;
}
module.exports={main};