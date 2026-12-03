#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/* Standalone fictional-evidence bundle. NO live backend and no inference. */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const ROOT=path.resolve(__dirname,"..");
const OUTROOT=path.join(ROOT,"work");
const VIDEO="claimsathi-judge-journey-continuous-v5.mp4";
const SOURCES=Object.freeze([
 ["public/judge-static.html","index.html"],
 ["public/hackathon-demo.css","hackathon-demo.css"],
 ["public/hackathon-demo.js","hackathon-demo.js"],
 ["public/hackathon-recorded-evidence.json","hackathon-recorded-evidence.json"],
 ["public/hackathon-pdf-offline-evidence.json","hackathon-pdf-offline-evidence.json"]
]);
const sha=buffer=>crypto.createHash("sha256").update(buffer).digest("hex");
function validate(){
 const snapshot=JSON.parse(fs.readFileSync(path.join(ROOT,
   "public/hackathon-recorded-evidence.json"),"utf8"));
 if(snapshot.schema!=="claimsathi-hackathon-submission-evidence-v1"||
  snapshot.synthetic_only!==true||snapshot.cases?.length!==5||
  snapshot.acceptance_checks?.pass!==47||
  snapshot.legacy_insurer_drafts_withheld!==1)
  throw Error("STATIC_JUDGE_SNAPSHOT_INVALID");
 const pdfReplay=JSON.parse(fs.readFileSync(path.join(ROOT,
   "public/hackathon-pdf-offline-evidence.json"),"utf8"));
 if(pdfReplay.schema!=="claimsathi-hackathon-pdf-offline-evidence-v1"||
  pdfReplay.synthetic_only!==true||pdfReplay.inference_calls!==0||
  pdfReplay.hosted_inference_replayed!==false||
  pdfReplay.historical_live_rubric?.passed!==40||
  pdfReplay.historical_live_rubric?.total!==48||
  pdfReplay.cases?.length!==2||!pdfReplay.all_scenario_checks_pass)
  throw Error("STATIC_JUDGE_OFFLINE_PDF_EVIDENCE_INVALID");
 const root=path.join(ROOT,"work/hackathon-review-stress-demo");
 const video=path.join(root,VIDEO);
 const proofPath=path.join(root,"judge-journey-continuous-v5-proof.json");
 if(!fs.existsSync(video)||!fs.existsSync(proofPath))
  throw Error("STATIC_JUDGE_VERIFIED_VIDEO_REQUIRED");
 const bytes=fs.readFileSync(video),proof=JSON.parse(fs.readFileSync(proofPath,"utf8"));
 if(proof.synthetic_only!==true||proof.new_hosted_sie_calls!==0||
   proof.no_video_splices!==true||proof.network_requests_to_external_hosts!==0||
   proof.output_video!==VIDEO||proof.output_video_sha256!==sha(bytes)||
   proof.output_video_bytes!==bytes.length||proof.verified_scene_count!==26||
   proof.local_approval_download_verified!==true)
  throw Error("STATIC_JUDGE_VIDEO_DIGEST_MISMATCH");
 for(const [source] of SOURCES)
  if(!fs.statSync(path.join(ROOT,source)).isFile())
   throw Error("STATIC_JUDGE_REQUIRED_PUBLIC_SOURCE_MISSING");
 return {video,video_bytes:bytes.length,video_sha256:sha(bytes)};
}
function makeBundle(){
 const video=validate();
 const stamp=new Date().toISOString().replace(/[.:]/g,"-");
 const dir=path.join(OUTROOT,"judge-static-https-ready-"+stamp);
 fs.mkdirSync(dir,{mode:0o700,recursive:false});
 const manifest={schema:"CLAIMSATHI_STATIC_JUDGE_BUNDLE_V1",
  generated_at:new Date().toISOString(),synthetic_only:true,
  mode:"STATIC_VERIFIED_HISTORICAL_SIE_EVIDENCE",
  backend_included:false,hosted_sie_calls:0,real_patient_data:false,
  automatic_insurer_submission:false,public_deployed:false,
  hosted_https_verified:false,files:[]};
 for(const [source,dest] of SOURCES){
  const bytes=fs.readFileSync(path.join(ROOT,source));
  if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|sk-proj-[A-Za-z0-9_-]{12,}/.
    test(bytes.toString("utf8")))throw Error("STATIC_JUDGE_SOURCE_CONTAINS_SENSITIVE_TOKEN");
  const target=path.join(dir,dest);
  fs.writeFileSync(target,bytes,{flag:"wx",mode:0o600});
  manifest.files.push({name:dest,bytes:bytes.length,sha256:sha(bytes)});
 }
 const videoBytes=fs.readFileSync(video.video);
 fs.writeFileSync(path.join(dir,VIDEO),videoBytes,{flag:"wx",mode:0o600});
 manifest.files.push({name:VIDEO,bytes:videoBytes.length,sha256:video.video_sha256});
 const readme=`ClaimSathi static judge demo — synthetic-only, historical evidence
\nHost the contents of this directory on a standard HTTPS static web host.
Open index.html. No Node server, API key, runtime environment or SIE calls.
Do NOT present this as live SIE inference, public authenticated ClaimSathi,
medical accuracy validation, insurer coverage, or a real reimbursement service.
The original historical insurer query is WITHHELD; no unguarded text is sent.
The new 26-scene narrated recording shows Chrome local synthetic interactions,
and uses historical hosted OCR snapshots, not fresh hosted inference.
For full live synthetic processing, use the separately secured repository demo.
Verify SHA-256 checksums in manifest.json before uploading. Never upload .env,
work/private OCR receipts, uploaded actual patient records, or admin keys.
This package is prepared locally only. No hosting or submission occurred.
`;
 fs.writeFileSync(path.join(dir,"README.txt"),readme,{flag:"wx",mode:0o600});
 manifest.files.push({name:"README.txt",bytes:Buffer.byteLength(readme),
  sha256:sha(Buffer.from(readme))});
 fs.writeFileSync(path.join(dir,"manifest.json"),
  JSON.stringify(manifest,null,2)+"\n",{flag:"wx",mode:0o600});
 const zip=dir+".zip";
 const archive=spawnSync("/usr/bin/zip",
  ["-q","-X","-r",zip,path.basename(dir)],
  {cwd:OUTROOT,encoding:"utf8",timeout:30000});
 if(archive.status!==0)throw Error("STATIC_JUDGE_ZIP_FAILED");
 return {status:"STATIC_JUDGE_BUNDLE_READY_NOT_DEPLOYED",
  directory:dir,zip,zip_bytes:fs.statSync(zip).size,
  files:manifest.files.length,video_sha256:video.video_sha256,
  public_url:null,contains_hosted_api_key:false};
}
if(require.main===module){
 const arg=process.argv[2];
 if(arg==="--dry-run"){
  console.log(JSON.stringify({status:"DRY_RUN_NO_WRITE_NO_SIE_CALLS",
   intended_assets:[...SOURCES.map(x=>x[1]),VIDEO,"README.txt","manifest.json"],
   public_deployment:false}));
 }else if(arg==="--execute"){
  try{console.log(JSON.stringify(makeBundle(),null,2));}
  catch(e){console.error("STATIC_JUDGE_PACKAGE_FAILED",
   /^[A-Z0-9_]+$/.test(e.message)?e.message:"PACKAGING_ERROR");process.exitCode=2;}
 }else{console.error("STATIC_JUDGE_EXPLICIT_MODE_REQUIRED");process.exitCode=2;}
}
module.exports={SOURCES,validate,makeBundle};
