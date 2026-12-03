#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/*
 * Read-only release candidate preflight. No network or paid SIE, no secrets,
 * no deployment. Deliberately separates a locally reproducible judge package
 * from unverified public HTTPS hosting and organizer submission.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const ROOT=path.resolve(__dirname,"..");
const read=file=>fs.readFileSync(path.join(ROOT,file),"utf8");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const safe=(relative)=>{
 const p=path.join(ROOT,relative);
 if(!p.startsWith(ROOT+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())
  throw Error("JUDGE_PREFLIGHT_REQUIRED_FILE_MISSING");
 return fs.readFileSync(p);
};
function run(){
 const checks=[];
 function verify(name,ok,info){
  checks.push({name,status:ok?"PASS":"FAIL",detail:info||null});
 }
 const home=read("public/index.html");
 const judge=read("public/hackathon-demo.html");
 const css=read("public/styles.css");
 const js=read("public/app.js");
 const compose=read("docker-compose.yml");
 const docker=read("Dockerfile");
 const recorded=JSON.parse(read("public/hackathon-recorded-evidence.json"));
 const pdfReplay=JSON.parse(read("public/hackathon-pdf-offline-evidence.json"));
 verify("recorded_fictional_case_snapshot",
  recorded.schema==="claimsathi-hackathon-submission-evidence-v1"&&
   recorded.synthetic_only===true&&recorded.cases?.length===5&&
   recorded.acceptance_checks?.pass===47&&recorded.acceptance_checks?.total===47&&
   recorded.legacy_insurer_drafts_withheld===1,
  "Historical recorded SIE only; never presented as fresh hosted inference.");
 verify("clear_five_stage_claim_journey",
  home.includes('id="journey-progress"')&&home.includes('id="journey-steps"')&&
   home.includes('src="/claim-journey.js" defer')&&
   home.includes('id="recovery-guidance"')&&
   home.includes('id="agent-activity"')&&
   js.includes("ClaimSathiJourney?.render(c)")&&
   css.includes(".journey-stage.current"),
  "Five stages, real state, source-backed activity and recovery instructions.");
 verify("language_and_consent_fallback",
  home.includes('data-start-locale="hi"')&&
   home.includes('data-start-locale="hinglish"')&&
   home.includes('data-start-locale="en"')&&
   home.includes('id="speech-consent"')&&
   home.includes('id="voice-typed-form"')&&
   js.includes('$("#sie-consent").checked')&&
   home.includes("Use browser live transcription"),
  "Hindi/Hinglish/English. Microphone consent; typing available.");
 verify("judge_fast_path_and_failure_gallery",
  judge.includes('id="judge-route"')&&
   judge.includes('id="judge-agent-trace"')&&
   judge.includes('id="judge-failures"')&&
   judge.includes("RECORDED HISTORICAL EVIDENCE")&&
   judge.includes("No insurer submission or payment occurs here."),
  "Interactive judge evidence is truthful about historical inference.");
 verify("source_grounded_offline_pdf_recovery",
  judge.includes('id="pdf-recovery"')&&
   judge.includes("The historical hosted rubric remains 40/48 BLOCKED")&&
   pdfReplay.schema==="claimsathi-hackathon-pdf-offline-evidence-v1"&&
   pdfReplay.synthetic_only===true&&pdfReplay.inference_calls===0&&
   pdfReplay.hosted_inference_replayed===false&&
   pdfReplay.historical_live_rubric?.passed===40&&
   pdfReplay.historical_live_rubric?.total===48&&
   pdfReplay.all_scenario_checks_pass===true,
  "Case 4/5 local replay is hash-bound, zero-inference, and separate from the unchanged historical live score.");
 verify("default_container_bound_to_localhost",
  compose.includes('127.0.0.1:${CLAIMSATHI_HOST_PORT:-3000}:3000')&&
   docker.includes("COPY public ./public")&&
   docker.includes("COPY src/ ./src/")&&fs.existsSync(path.join(ROOT,"src/hosted-pdf-raster-primary.js")),
  "Synthetic container remains loopback-only by default; this is NOT public HTTPS.");
 verify("public_directory_has_no_env_or_key_files",
  !fs.readdirSync(path.join(ROOT,"public")).some(n=>
   /^\.env(?:\.|$)/.test(n)||/\.(pem|key|p12|pfx)$/i.test(n)),
  "No direct credential files should be served from the web root.");
 verify("private_bill_sources_not_embedded_in_html",
  !/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(home+judge),
  "No embedded private keys; synthetic snapshots intentionally public.");
 const videoDir=path.join(ROOT,"work/hackathon-review-stress-demo");
 const video=path.join(videoDir,"claimsathi-judge-journey-continuous-v5.mp4");
 const proofFile=path.join(videoDir,"judge-journey-continuous-v5-proof.json");
 let videoProof={status:"PENDING_FRESH_VIDEO",video_present:false};
 if(fs.existsSync(video)&&fs.existsSync(proofFile)){
  const proof=JSON.parse(fs.readFileSync(proofFile));
  const b=fs.readFileSync(video);
  const same=proof.synthetic_only===true&&proof.new_hosted_sie_calls===0&&
    proof.no_video_splices===true&&proof.network_requests_to_external_hosts===0&&
    proof.output_video_bytes===b.length&&proof.output_video_sha256===sha(b)&&
    proof.output_video==="claimsathi-judge-journey-continuous-v5.mp4";
  videoProof={status:same?"VERIFIED_LOCAL_VIDEO":"INVALID_VIDEO_DIGEST",
    video_present:true,seconds:proof.duration_seconds||null,
    scenes:proof.verified_scene_count||null,sha256:same?sha(b):null};
  verify("fresh_video_digest",same,
   "Single-session Chrome walkthrough; no real hosted SIE calls in the recording.");
 }
 const ready=checks.every(r=>r.status==="PASS");
 return {schema:"CLAIMSATHI_HACKATHON_JUDGE_PREFLIGHT_V1",
  synthetic_only:true,local_status:ready?"LOCAL_PACKAGE_CHECKS_PASS":"LOCAL_PACKAGE_BLOCKED",
  checks,video:videoProof,source_snapshot_sha256:sha(safe("public/hackathon-recorded-evidence.json")),
  deployment:{public_https_site_verified:false,dns_and_tls_configured:false,
   remote_secrets_configured:false,external_sie_spending_budget_approved:false,
   result:"NOT_DEPLOYED_BY_PREFLIGHT"},
  organizer:{registered_by_team:"USER_CONFIRMED",final_upload_completed:false,
   eligibility_of_preexisting_code_unverified:true},
  disclaimer:"Checks local deterministic package and optional local video only; not public availability, clinical accuracy or insurer authorization."};
}
if(require.main===module)try{
 const result=run();console.log(JSON.stringify(result,null,2));
 if(result.local_status!=="LOCAL_PACKAGE_CHECKS_PASS")process.exitCode=2;
}catch(e){console.error("JUDGE_PREFLIGHT_ERROR",/^[A-Z0-9_]+$/.test(e?.message||"")?
 e.message:"READ_ONLY_PREFLIGHT_FAILED");process.exitCode=2;}
module.exports={run};
