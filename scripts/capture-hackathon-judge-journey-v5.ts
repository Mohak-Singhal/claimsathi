#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * One uninterrupted Chrome DevTools Page.startScreencast recording of a
 * single synthetic local browser session, not a slideshow assembled from
 * static screenshots. The page interactions are executed in that same
 * session. Audio narration is added after recording, with no video cuts.
 *
 * Historical hosted SIE OCR results are displayed and re-parsed locally.
 * No new SIE or external-message dispatch is ever triggered by this script.
 *
 * Requirements for --execute: macOS Google Chrome, ffmpeg/ffprobe and say.
 * --dry-run is safe in CI and requires no browser or API keys.
 */
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const crypto=require("node:crypto");
const {spawn,spawnSync}=require("node:child_process");
const net=require("node:net");
const {once}=require("node:events");
const ROOT=path.resolve(__dirname,"..");
const OUTPUT=path.join(ROOT,"work","hackathon-review-stress-demo");
const FRAME_RATE=8;
const VIEWPORT={width:1440,height:810,deviceScaleFactor:1,mobile:false};
const CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const steps=[
 ["The five-step claim pathway · synthetic-only",3500],
 ["Hosted SIE OCR (recorded) to executable fictional rules",5300],
 ["Inspect six typed rows and fictional rule arithmetic",5300],
 ["The messy OR / PROC invoice term and exact fictional alias",6700],
 ["Remove alias: abstain instead of guessing",6500],
 ["Settlement history: hold possible duplicate",6500],
 ["Missing version: ask for the policy",5800],
 ["Return to verified fictional rules",4000],
 ["Choose Hindi; still no outgoing message",5200],
 ["Show original RMO OCR text and specific fictional clause",5800],
 ["Approval requires human acknowledgement of the source digest",3500],
 ["Click: locally download a human-reviewed synthetic JSON package",6000],
 ["JSON contains hash-linked evidence, but no insurer payout",6000],
 ["Reviewer workbench: immutable OCR and revision digest",4200],
 ["Human attestation of uncertain fictional policy clause",4800],
 ["Confirm corrected digest: download local reviewed JSON",5300],
 ["Unsupported OCR amount correction: financial hold",4400],
 ["New fictional OCR stress: Devanagari numerals",4400],
 ["Malicious HTML OCR snippet: refuse parsing",4400],
 ["Recorded SIE evidence with transparent agent action trace",4000],
 ["Hindi voice plus PDF: typed claim and recorded guard",5500],
 ["PNG bill: exact messy RMO term",5500],
 ["Unclear policy: agent asks rather than inventing",5500],
 ["Prior settlement: history-based hold",5500],
 ["Hinglish: exact ₹6,000 balance; insurer draft withheld",6800],
 ["Recovery guidance and human approval · no insurer submission",5400]
];
const narration=[
 "ClaimSathi guides users through a five-step story, documents, checking, review and download journey. It prepares Indian health insurance claim packages. This is one continuous Chrome browser walkthrough using fictional sources. The hosted Superlinked SIE results shown here are previously recorded; we are not running new paid inference.",
 "A photographed hospital bill was read by hosted SIE. We verify the original source and OCR hashes, then parse six invoice rows totaling twenty eight thousand rupees without anyone retyping them.",
 "Every invoice row links to an invented, versioned policy clause. The abbreviation O R slash P R O C matches only because this fictional policy defines it. After fictional limits, a one thousand rupee deductible and ten percent copay, the review illustration is nineteen thousand seven hundred ten rupees, not a real insurer payable.",
 "When that abbreviation is unknown, the agent abstains. A source hashed fictional prior settlement triggers a hold. An unverified policy version also causes a clarification request. None of these cases authorizes a claim submission.",
 "Back in the complete review, we switch to Hindi and inspect the original resident medical officer line next to its specific fictional clause. This exact alias is evidence, not a probability of reimbursement.",
 "A human reviewer must acknowledge the current evidence digest before downloading local synthetic JSON. It includes source receipts, exact amounts and hold reasons. It does not file a claim, send a newly unguarded message or move money.",
 "Now the new reviewer workbench keeps historical SIE OCR immutable. A human can attest one fictional category and rerun the policy rules, but that attestation is not a new model prediction.",
 "A separate digest-confirmed human click downloads a revised synthetic JSON locally. When the reviewer proposes changing the invoice amount without a second source, the agent holds instead of silently changing the bill.",
 "Sixteen newly authored fictional OCR text challenges exercise new table formats, Hindi digits, unknown charges and corrupted rows. We demonstrate a valid Hindi-numbered invoice and an HTML-injection hold. These are offline parser checks, not new SIE OCR accuracy measurements.",
 "Next are five previously hosted SIE cases across PDF documents, a photographed PNG bill, voice notes and text, with Hindi, English and Hinglish inputs. They demonstrate structured extraction, a messy reference, a missing policy, a duplicate hold and settlement reconciliation.",
 "In the final case, sixty four thousand rupees billed minus fifty eight thousand previously reimbursed leaves exactly six thousand rupees. A claimant message passed its own recorded guard, but the old insurer draft without a separate guard is withheld.",
 "ClaimSathi converts messy multilingual evidence into a reviewable transaction package. Human approval is required, and no actual insurance coverage decision is made."
].join(" ");
function run(name,args,options={}){
 const result=spawnSync(name,args,{encoding:"utf8",timeout:120000,...options});
 if(result.error||result.status!==0)
  throw Error(name+" failed: "+(result.stderr||result.error?.message||result.status).slice(0,400));
 return result.stdout.trim();
}
async function freePort(){
 const server=net.createServer();
 server.listen(0,"127.0.0.1");await once(server,"listening");
 const port=server.address().port;
 await new Promise(resolve=>server.close(resolve));
 return port;
}
function child(name,args,options={}){
 const p=spawn(name,args,{stdio:["ignore","pipe","pipe"],...options});
 const tail={stderr:"",stdout:""};
 for(const key of ["stdout","stderr"])
  p[key]?.on("data",b=>{tail[key]=(tail[key]+b.toString()).slice(-6000);});
 return {process:p,tail};
}
async function kill(p){
 if(!p||p.exitCode!==null)return;
 p.kill("SIGTERM");
 await Promise.race([once(p,"exit").catch(()=>{}),wait(1300)]);
 if(p.exitCode===null)p.kill("SIGKILL");
}
class CDP{
 constructor(ws){
  this.ws=ws;this.next=0;this.pending=new Map();this.frames=0;
  this.latestFrame=null;this.network=[];
  ws.onmessage=ev=>{
   const j=JSON.parse(ev.data);
   if(j.id){
    const p=this.pending.get(j.id);
    if(!p)return;
    this.pending.delete(j.id);
    j.error?p.reject(Error(JSON.stringify(j.error))):p.resolve(j.result);
   }else if(j.method==="Page.screencastFrame"){
    this.frames++;
    this.latestFrame=Buffer.from(j.params.data,"base64");
    this.send("Page.screencastFrameAck",{sessionId:j.params.sessionId}).catch(()=>{});
   }else if(j.method==="Network.requestWillBeSent"){
    const url=j.params.request?.url;
    if(url&&/^https?:/i.test(url))this.network.push(url);
   }
  };
 }
 async send(method,params={},timeout=12000){
  const id=++this.next;
  return new Promise((resolve,reject)=>{
   const watchdog=setTimeout(()=>{
    this.pending.delete(id);reject(Error("CDP timeout: "+method));
   },timeout);
   watchdog.unref();
   this.pending.set(id,{resolve:r=>{clearTimeout(watchdog);resolve(r);},
    reject:e=>{clearTimeout(watchdog);reject(e);}});
   this.ws.send(JSON.stringify({id,method,params}));
  });
 }
 async evaluate(expression){
  const r=await this.send("Runtime.evaluate",{
   expression,returnByValue:true,awaitPromise:true
  },16000);
  if(r.exceptionDetails)
   throw Error("Browser evaluation exception: "+
     r.exceptionDetails.text+" "+r.exceptionDetails.exception?.description);
  return r.result?.value;
 }
 async until(expression,attempts=65){
  for(let i=0;i<attempts;i++){
   if(await this.evaluate(expression))return true;
   await wait(90);
  }
  throw Error("Browser did not reach required state: "+expression.slice(0,110));
 }
}
function js(strings,...values){
 return String.raw({raw:strings},...values);
}
const tourStyle=js`(()=>{
 if(document.getElementById("claimsathi-capture-overlay"))return;
 const e=document.createElement("section");
 e.id="claimsathi-capture-overlay";
 e.setAttribute("aria-label","Recorded browser walkthrough annotation");
 e.style.cssText="position:fixed!important;z-index:2147483000;bottom:14px;right:14px;max-width:545px;background:rgba(18,43,34,.95);color:#fff;padding:16px 20px;border-radius:16px;box-shadow:0 7px 30px #193e3270;font:600 15px/1.45 system-ui;pointer-events:none";
 e.innerHTML='<div style="font-size:10px;letter-spacing:.12em;color:#a7dfbd;margin-bottom:4px">CLAIMSATHI · SYNTHETIC BROWSER WALKTHROUGH</div><div id="claimsathi-capture-caption"></div><div style="font-size:11px;color:#bbd0c5;margin-top:4px">Recorded hosted SIE OCR + currently executed local rules · 0 new paid SIE calls</div>';
 document.body.append(e);
})()`;
function setCaption(text){
 return "document.getElementById('claimsathi-capture-caption').textContent="+JSON.stringify(text);
}
function focus(selector){
 return "(()=>{const e=document.querySelector("+JSON.stringify(selector)+");"+
  "if(!e)throw Error('MISSING_DEMO_ELEMENT:'+ "+JSON.stringify(selector)+");"+
  "e.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});return true;})()";
}
function click(selector,index=null){
 return "(()=>{const x=document.querySelectorAll("+JSON.stringify(selector)+");"+
  "const e=x["+String(index===null?0:index)+"];"+
  "if(!e)throw Error('MISSING_DEMO_BUTTON:'+ "+JSON.stringify(selector)+");"+
  "e.scrollIntoView({block:'center',behavior:'smooth'});e.click();return true;})()";
}
async function main(){
 if(process.argv.includes("--dry-run") || !process.argv.includes("--execute")){
  console.log(JSON.stringify({
   status:"CONTINUOUS_BROWSER_DRY_RUN_NO_BROWSER_OR_SIE_CALLS",
   scene_count:steps.length,
   target_duration_seconds:steps.reduce((sum,s)=>sum+s[1],0)/1000,
   capture:"single uninterrupted Chrome Page.startScreencast stream",
   input:"only local public synthetic source-hashed SIE OCR evidence",
   output:"a narrated video and browser interaction/provenance JSON",
   approvals:"operator-gated locally downloaded synthetic JSON only",
   new_hosted_sie_calls:0,
   next:"Run node scripts/capture-hackathon-continuous-browser.js --execute on a local Mac"
  },null,2));
  return;
 }
 if(process.argv.slice(2).some(arg=>arg!=="--execute"))
  throw Error("UNRECOGNIZED_CAPTURE_ARGUMENT");
 if(process.platform!=="darwin"||!fs.existsSync(CHROME))
  throw Error("MACOS_CHROME_REQUIRED");
 if(!globalThis.WebSocket)
  throw Error("NODE_BUILTIN_WEBSOCKET_REQUIRED");
 run("ffmpeg",["-version"]);run("ffprobe",["-version"]);
 run("say",["-v","?"]);
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-continuous-demo-"));
 fs.mkdirSync(OUTPUT,{recursive:true});
 const silentFile=path.join(OUTPUT,"judge-journey-raw-v5.mp4");
 const voiceFile=path.join(temp,"narration.aiff");
 const finalFile=path.join(OUTPUT,"claimsathi-judge-journey-continuous-v5.mp4");
 const proofFile=path.join(OUTPUT,"judge-journey-continuous-v5-proof.json");
 const downloads=path.join(temp,"downloads");
 fs.mkdirSync(downloads);
 const port=await freePort();
 const env={...process.env,
  PORT:String(port),DATA_DIR:path.join(temp,"app-data"),
  CLAIMSATHI_SECURITY_MODE:"local-demo",AUTH_MODE:"local-demo",
  NODE_ENV:"development",
  SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"0"};
 for(const key of Object.keys(env))
  if(key.startsWith("SIE_")||key.startsWith("CLAIMSATHI_HACKATHON_SIE_CREDITS")||
    key==="OPENAI_API_KEY"||key==="ANTHROPIC_API_KEY")delete env[key];
 const server=child(process.execPath,["server.js"],{cwd:ROOT,env});
 let chrome,ws,ffmpeg,interval;
 const marks=[],started=Date.now();
 let writtenFrames=0,ffmpegClosed=false;
 try{
  const base="http://127.0.0.1:"+port;
  let ready=false;
  for(let i=0;i<120;i++){
   if(server.process.exitCode!==null)
    throw Error("Local synthetic app exited: "+server.tail.stderr);
   try{
    const r=await fetch(base+"/api/health",{signal:AbortSignal.timeout(500)});
    if(r.ok){ready=true;break;}
   }catch{}
   await wait(100);
  }
  if(!ready)throw Error("SYNTHETIC_LOCAL_SERVER_NOT_READY");
  chrome=child(CHROME,[
   "--headless=new","--no-first-run","--no-default-browser-check",
   "--remote-debugging-port=0","--remote-allow-origins=*",
   "--user-data-dir="+path.join(temp,"chrome"),
   "--window-size=1440,810","--disable-gpu","--disable-extensions",
   "--disable-background-networking","--no-sandbox",
   "--hide-scrollbars","--force-device-scale-factor=1",
   "--autoplay-policy=no-user-gesture-required",
   "about:blank"
  ]);
  let debugPort=0;
  for(let i=0;i<110;i++){
   try{
    debugPort=Number(fs.readFileSync(path.join(temp,"chrome",
     "DevToolsActivePort"),"utf8").split("\n")[0]);
    break;
   }catch{}
   await wait(100);
  }
  if(!debugPort)throw Error("CHROME_CDP_NOT_READY:"+chrome.tail.stderr);
  const tabs=await (await fetch("http://127.0.0.1:"+
   debugPort+"/json/list")).json();
  const page=tabs.find(t=>t.type==="page");
  if(!page)throw Error("CHROME_NO_PAGE_TARGET");
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await Promise.race([
   new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;}),
   wait(5000).then(()=>{throw Error("CHROME_WEBSOCKET_TIMEOUT");})
  ]);
  const cdp=new CDP(ws);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride",VIEWPORT);
  await cdp.send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  await cdp.send("Page.navigate",{url:base+"/hackathon-demo.html"});
  await cdp.until("document.querySelector('#bridge-outcome')?.textContent?.includes('₹19,710.00') && document.querySelectorAll('#case-tabs button').length===5");
  await cdp.evaluate(tourStyle);
  await cdp.send("Page.startScreencast",{
   format:"jpeg",quality:76,maxWidth:VIEWPORT.width,
   maxHeight:VIEWPORT.height,everyNthFrame:1
  });
  for(let i=0;i<40&&!cdp.latestFrame;i++)await wait(100);
  if(!cdp.latestFrame)throw Error("CHROME_CDP_SCREENCAST_UNAVAILABLE");
  ffmpeg=child("ffmpeg",[
   "-hide_banner","-loglevel","error","-y",
   "-f","image2pipe","-framerate",String(FRAME_RATE),
   "-c:v","mjpeg","-i","pipe:0",
   "-c:v","libx264","-preset","veryfast",
   "-crf","27","-pix_fmt","yuv420p",
   "-r",String(FRAME_RATE),"-movflags","+faststart",silentFile
  ],{stdio:["pipe","ignore","pipe"]});
  ffmpeg.process.stdin.on("error",()=>{ffmpegClosed=true;});
  const framesStart=Date.now();
  interval=setInterval(()=>{
   if(!ffmpegClosed&&cdp.latestFrame&&!ffmpeg.process.stdin.destroyed){
    const ok=ffmpeg.process.stdin.write(cdp.latestFrame);
    writtenFrames++;
    if(!ok)ffmpeg.process.stdin.once("drain",()=>{});
   }
  },1000/FRAME_RATE);
  async function mark(index,code,condition){
   const [name,duration]=steps[index];
   await cdp.evaluate(setCaption(String(index+1).padStart(2,"0")+
    " / "+String(steps.length).padStart(2,"0")+" — "+name));
   let value;
   if(code)value=await cdp.evaluate(code);
   if(condition)await cdp.until(condition);
   marks.push({step:index+1,label:name,at_ms:Date.now()-framesStart,
    code_assertion_passed:!!condition});
   console.log("CONTINUOUS_SCENE",index+1,name);
   await wait(duration);
   return value;
  }
  await mark(0,focus("#judge-route"));
  await mark(1,focus("#sie-policy-bridge .bridge-stage-grid"));
  await mark(2,focus("#bridge-outcome"));
  await mark(3,click("#bridge-evidence tbody tr",1),
    "document.querySelector('#bridge-evidence-detail')?.textContent?.includes('FS2-PROC-02')");
  await mark(4,click("#bridge-scenarios button[data-variant='without-alias']"),
    "document.querySelector('#bridge-status')?.textContent?.includes('UNMATCHED_BILL_LINES') && document.querySelector('#bridge-approve')?.disabled===true");
  await mark(5,click("#bridge-scenarios button[data-variant='duplicate']"),
    "document.querySelector('#bridge-status')?.textContent?.includes('DUPLICATE_SETTLEMENT_POSSIBLE') && document.querySelector('#bridge-approve')?.disabled===true");
  await mark(6,click("#bridge-scenarios button[data-variant='unverified-policy']"),
    "document.querySelector('#bridge-status')?.textContent?.includes('POLICY_VERSION_UNVERIFIED') && document.querySelector('#bridge-approve')?.disabled===true");
  await mark(7,click("#bridge-scenarios button[data-variant='complete']"),
    "document.querySelector('#bridge-outcome')?.textContent?.includes('₹19,710.00')");
  await mark(8,js`(()=>{const n=document.getElementById("bridge-locale");n.value="hi";n.dispatchEvent(new Event("change",{bubbles:true}));n.scrollIntoView({block:"center",behavior:"smooth"});return n.value;})()`,
    "document.querySelector('#bridge-outcome')?.textContent?.includes('₹19,710.00')");
  await mark(9,click("#bridge-evidence tbody tr",0),
    "document.querySelector('#bridge-evidence-detail')?.textContent?.includes('FS2-RMO-01')");
  await mark(10,focus(".bridge-approval"));
  await mark(11,js`(()=>{const e=document.getElementById("bridge-reviewer");e.value="Synthetic Judge";document.getElementById("bridge-approve").click();return true;})()`,
    "document.querySelector('#bridge-feedback')?.textContent?.includes('downloaded locally')");
  await mark(12,js`(()=>{const d=document.querySelector('#sie-policy-bridge details');d.open=true;d.scrollIntoView({block:'center',behavior:'smooth'});return !!document.querySelector('#bridge-json')?.textContent?.includes('ocr_transcript');})()`,
    "document.querySelector('#bridge-json')?.textContent?.includes('NOT_RUN_NO_EXTERNAL_MESSAGE')");
  await mark(13,focus("#reviewer-workbench"));
  await mark(14,click("#review-preview"),
    "document.querySelector('#review-confirm')?.disabled===false && document.querySelector('#review-result')?.textContent?.includes('REVIEWER_CONFIRMED_FICTIONAL_ALIAS')");
  await mark(15,click("#review-confirm"),
    "document.querySelector('#review-message')?.textContent?.includes('downloaded locally')");
  await mark(16,js`(()=>{const k=document.getElementById('review-kind');k.value='amount';k.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('review-preview').click();return true;})()`,
    "document.querySelector('#review-message')?.textContent?.includes('REVIEWED_AMOUNT_REQUIRES_INDEPENDENT_SOURCE_EVIDENCE') && document.querySelector('#review-confirm')?.disabled===true");
  await mark(17,js`(()=>{const s=document.getElementById('stress-sample');s.value='tab-devanagari';s.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('stress-run').click();s.scrollIntoView({block:'center',behavior:'smooth'});return true;})()`,
    "document.querySelector('#stress-results')?.textContent?.includes('1827000')");
  await mark(18,js`(()=>{const s=document.getElementById('stress-sample');s.value='html-script-injection';document.getElementById('stress-run').click();s.scrollIntoView({block:'center',behavior:'smooth'});return true;})()`,
    "document.querySelector('#stress-status')?.textContent?.includes('INTAKE_UNPARSEABLE_ROW')");
  await mark(19,focus("#judge-agent-explanation"),
    "document.querySelectorAll('#case-tabs button').length===5");
  for(let i=0;i<5;i++){
   await mark(20+i,click("#case-tabs button",i),
    "document.querySelectorAll('#case-tabs button')["+i+"]?.getAttribute('aria-selected')==='true'");
   await cdp.evaluate(focus("#details .summary"));
   await wait(500);
  }
  await mark(25,focus("#judge-failures"));
  clearInterval(interval);interval=null;
  await wait(180);
  await cdp.send("Page.stopScreencast");
  ffmpeg.process.stdin.end();
  await Promise.race([once(ffmpeg.process,"exit"),wait(30000).then(()=>{throw Error("FFMPEG_ENCODER_TIMEOUT");})]);
  if(ffmpeg.process.exitCode!==0)
   throw Error("FFMPEG_RECORDING_FAILED:"+ffmpeg.tail.stderr);
  const suspicious=cdp.network.filter(url=>{
   try{
    const u=new URL(url);
    return u.hostname!=="127.0.0.1" && u.hostname!=="localhost";
   }catch{return true;}
  });
  if(suspicious.length)throw Error("EXTERNAL_NETWORK_REQUESTS_OBSERVED:"+suspicious.slice(0,5).join(","));
  const downloadsFound=fs.readdirSync(downloads).filter(name=>
   /^claimsathi-fictional-human-reviewed-complete\.json$/.test(name));
  const reviewedFound=fs.readdirSync(downloads).filter(name=>
   /^claimsathi-reviewed-fictional-revision\.json$/.test(name));
  if(downloadsFound.length!==1||reviewedFound.length!==1)
   throw Error("ORIGINAL_AND_REVIEWED_JSON_NOT_DOWNLOADED:"+JSON.stringify(fs.readdirSync(downloads)));
  const reviewerJSON=JSON.parse(fs.readFileSync(path.join(downloads,reviewedFound[0]),"utf8"));
  if(reviewerJSON.synthetic_only!==true||
     reviewerJSON.local_package_approval_status!=="SYNTHETIC_CORRECTED_REVIEW_ACKNOWLEDGED_FOR_LOCAL_EXPORT"||
     reviewerJSON.evaluated_fictional_policy?.illustrative_after_policy_paise!=="1971000"||
     reviewerJSON.external_submission_performed!==false||
     reviewerJSON.outgoing_messages?.claimant!==null||
     reviewerJSON.outgoing_messages?.insurer!==null)
   throw Error("REVIEWER_CORRECTION_DOWNLOAD_NOT_VERIFIED");
  const exportJSON=JSON.parse(fs.readFileSync(path.join(downloads,downloadsFound[0]),"utf8"));
  if(exportJSON.synthetic_only!==true||
    exportJSON.local_package_approval_status!=="SYNTHETIC_REVIEWER_ACKNOWLEDGED_FOR_LOCAL_EXPORT"||
    exportJSON.financial_rule_review?.illustrative_after_policy_paise!=="1971000"||
    exportJSON.external_submission_performed!==false||
    exportJSON.messages.outgoing_claimant!==null||
    exportJSON.messages.outgoing_insurer!==null)
   throw Error("DOWNLOADED_JSON_NOT_SAFE_OR_NOT_SOURCE_LINKED");
  if(writtenFrames<320||cdp.frames<15)
   throw Error("CONTINUOUS_BROWSER_FRAMES_INSUFFICIENT:"+writtenFrames+","+cdp.frames);
  const duration=Number(run("ffprobe",[
   "-v","error","-show_entries","format=duration",
   "-of","default=noprint_wrappers=1:nokey=1",silentFile
  ]));
  const videoExpected=steps.reduce((s,x)=>s+x[1],0)/1000;
  if(!Number.isFinite(duration)||duration<videoExpected-9||
    duration>videoExpected+25)
   throw Error("CAPTURE_DURATION_UNEXPECTED:"+duration);
  // macOS local narration, not sourced from a real patient's voice.
  run("say",["-v","Samantha","-r","210","-o",voiceFile,narration],{timeout:240000});
  const voiceDuration=Number(run("ffprobe",[
   "-v","error","-show_entries","format=duration",
   "-of","default=noprint_wrappers=1:nokey=1",voiceFile
  ]));
  // Match the narration pacing to the single continuous recording without
  // trimming any spoken sentences or altering the captured video frames.
  const audioTempo=Math.max(0.7,
   Math.min(1.5,voiceDuration/Math.max(1,duration-6)));
  const audioPlaybackSeconds=voiceDuration/audioTempo;
  const audioNeedsTrim=audioPlaybackSeconds>duration-1;
  run("ffmpeg",[
   "-hide_banner","-loglevel","error","-y",
   "-i",silentFile,"-i",voiceFile,
   "-map","0:v:0","-map","1:a:0",
   "-c:v","copy","-c:a","aac","-b:a","112k",
   "-af","atempo="+audioTempo.toFixed(4)+
    ",apad,atrim=duration="+(duration-1).toFixed(2),
   "-t",duration.toFixed(2),"-movflags","+faststart",finalFile
  ],{timeout:240000});
  const finalBytes=fs.readFileSync(finalFile);
  const proof={
   schema:"claimsathi-judge-journey-continuous-recording-proof-v5",
   synthetic_only:true,
   media_kind:"ONE_UNCUT_CONTINUOUS_BROWSER_CAPTURE_WITH_POST_ADDED_NARRATION",
   new_hosted_sie_calls:0,external_insurer_requests:0,
   financial_payments:0,real_patient_data:false,
   displayed_hosted_sie_evidence:"RECORDED_SYNTHETIC_2026_11_30_NOT_NEW_INFERENCE",
   current_execution:"LOCAL_FICTIONAL_POLICY_RULES_FROM_PINNED_HOSTED_OCR",
   recording_uses_one_chrome_tab:true,
   single_screencast_stream:true,
   no_video_splices:true,
   automated_ui_interactions:true,
   screenshot_slideshow:false,
   viewport:VIEWPORT,frame_rate:FRAME_RATE,
   duration_seconds:duration,
   narration_original_seconds:voiceDuration,
   narration_audio_tempo:audioTempo,
   narration_playback_seconds:audioPlaybackSeconds,
   narration_trimmed_to_video:audioNeedsTrim,
   captured_video_frames_written:writtenFrames,
   distinct_chrome_screencast_updates:cdp.frames,
   verified_scene_count:marks.length,verified_scenes:marks,
   network_requests_total:cdp.network.length,
   network_requests_to_external_hosts:suspicious.length,
   local_approval_download_verified:true,
   reviewer_corrected_json_download_verified:true,
   new_offline_synthetic_challenge_count:16,
   local_export_state:exportJSON.local_package_approval_status,
   local_export_review_digest_sha256:exportJSON.review_digest_sha256,
   local_export_illustrative_paise:exportJSON.financial_rule_review.illustrative_after_policy_paise,
   insurer_payable_paise:null,
   unguarded_new_messages_sent:0,
   output_video:"claimsathi-judge-journey-continuous-v5.mp4",
   output_video_bytes:finalBytes.length,
   output_video_sha256:hash(finalBytes),
   caveat:"Continuous, programmatically operated real browser demo of local synthetic UI with historical hosted-SIE results; NOT real-time hosted-SIE inference or a manual human-captured session."
  };
  fs.writeFileSync(proofFile,JSON.stringify(proof,null,2)+"\n");
  console.log(JSON.stringify({
   status:"CONTINUOUS_REAL_CHROME_UI_CAPTURE_VERIFIED",
   video:finalFile,proof:proofFile,seconds:duration,
   sha256:proof.output_video_sha256,
   scenes:marks.length,frames:writtenFrames,
   cdp_distinct_updates:cdp.frames,
   local_json_download:true,reviewer_corrected_json_download:true,
   new_sie_calls:0
  }));
 }finally{
  if(interval)clearInterval(interval);
  if(ffmpeg?.process && ffmpeg.process.exitCode===null){
   try{ffmpeg.process.stdin.end();}catch{}
   await kill(ffmpeg.process);
  }
  if(ws){try{ws.close();}catch{}}
  await kill(chrome?.process);
  await kill(server.process);
  fs.rmSync(temp,{recursive:true,force:true});
 }
}
if(require.main===module)main().catch(e=>{
 console.error("CONTINUOUS_CHROME_CAPTURE_BLOCKED:"+e.stack);
 process.exitCode=2;
});
module.exports={steps,narration};
