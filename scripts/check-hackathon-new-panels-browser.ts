#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/** Real Chrome DevTools acceptance for the synthetic reviewer + 16-case lab.
 * Never sends patient data or SIE requests; browser limited to random localhost.
 * Not included in CI node tests because Chrome availability is platform-specific.
 */
const fs=require("node:fs");
const net=require("node:net");
const os=require("node:os");
const path=require("node:path");
const {spawn}=require("node:child_process");
const root=path.join(__dirname,"..");
const CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const pause=n=>new Promise(ok=>setTimeout(ok,n));
async function port(){
 const s=net.createServer();
 await new Promise(ok=>s.listen(0,"127.0.0.1",ok));
 const v=s.address().port;await new Promise(ok=>s.close(ok));return v;
}
async function kill(p){
 if(!p||p.exitCode!==null)return;
 p.kill("SIGTERM");await Promise.race([
  new Promise(ok=>p.once("exit",ok)),
  pause(1000)
 ]);
 if(p.exitCode===null)p.kill("SIGKILL");
}
class CDP{
 constructor(ws){
  this.ws=ws;this.id=0;this.waiters=new Map();this.urls=[];
  ws.onmessage=event=>{
   const msg=JSON.parse(event.data);
   if(msg.id){
    const waiter=this.waiters.get(msg.id);if(!waiter)return;
    this.waiters.delete(msg.id);
    msg.error?waiter.reject(Error(JSON.stringify(msg.error))):waiter.resolve(msg.result);
   }else if(msg.method==="Network.requestWillBeSent"){
    this.urls.push(msg.params.request.url);
   }
  };
 }
 async cmd(method,params={}){
  const id=++this.id;
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{this.waiters.delete(id);reject(Error("CDP_TIMEOUT_"+method));},9000);
   this.waiters.set(id,{resolve:r=>{clearTimeout(timeout);resolve(r);},
    reject:e=>{clearTimeout(timeout);reject(e);}});
   this.ws.send(JSON.stringify({id,method,params}));
  });
 }
 async js(expression){
  const output=await this.cmd("Runtime.evaluate",{
   expression,returnByValue:true,awaitPromise:true});
  if(output.exceptionDetails)
   throw Error("BROWSER_JS_EXCEPTION_"+output.exceptionDetails.text);
  return output.result?.value;
 }
 async until(expression){
  for(let i=0;i<100;i++){
   if(await this.js(expression))return true;
   await pause(100);
  }
  throw Error("BROWSER_EXPECTATION_FAILED_"+expression.slice(0,100));
 }
}
async function main(){
 if(process.argv.includes("--dry-run")){
  console.log(JSON.stringify({status:"NO_BROWSER_NO_SIE_DRY_RUN",
   cases:16,review_workflow:true,payments:0,new_hosted_sie_calls:0}));return;
 }
 if(process.platform!=="darwin"||!fs.existsSync(CHROME))
  throw Error("MAC_CHROME_REQUIRED_FOR_BROWSER_ACCEPTANCE");
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-review-browser-"));
 const downloads=path.join(temp,"downloads");fs.mkdirSync(downloads);
 const serverPort=await port();
 const env={...process.env,PORT:String(serverPort),DATA_DIR:path.join(temp,"data"),
  AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo"};
 for(const key of Object.keys(env)){
  if(key.startsWith("SIE_")||key.startsWith("CLAIMSATHI_HACKATHON_SIE_")||
   key==="OPENAI_API_KEY"||key==="ANTHROPIC_API_KEY")delete env[key];
 }
 let server,chrome,ws;
 try{
  server=spawn(process.execPath,["server.js"],{cwd:root,env,stdio:"ignore"});
  let ready=false;
  for(let i=0;i<100;i++){
   try{
    if((await fetch("http://127.0.0.1:"+serverPort+"/api/health",
     {signal:AbortSignal.timeout(500)})).ok){ready=true;break;}
   }catch{}
   await pause(90);
  }
  if(!ready)throw Error("LOCAL_SYNTHETIC_SERVER_START_FAILED");
  const profile=path.join(temp,"chrome");
  chrome=spawn(CHROME,[
   "--headless=new","--no-first-run","--no-default-browser-check",
   "--disable-gpu","--disable-background-networking",
   "--remote-debugging-port=0","--remote-allow-origins=*",
   "--user-data-dir="+profile,"--window-size=1440,900",
   "about:blank"
  ],{stdio:"ignore"});
  let debug=0;
  for(let i=0;i<100;i++){
   try{debug=Number(fs.readFileSync(path.join(profile,"DevToolsActivePort"),"utf8").split("\n")[0]);break;}
   catch{}
   await pause(90);
  }
  if(!debug)throw Error("CHROME_NOT_READY");
  const tabs=await (await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
  ws=new WebSocket(tabs.find(x=>x.type==="page").webSocketDebuggerUrl);
  await Promise.race([
   new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;}),
   pause(5000).then(()=>{throw Error("CDP_CONNECT_TIMEOUT");})
  ]);
  const c=new CDP(ws);
  await c.cmd("Page.enable");
  await c.cmd("Runtime.enable");
  await c.cmd("Network.enable");
  await c.cmd("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads});
  await c.cmd("Page.navigate",{url:"http://127.0.0.1:"+serverPort+"/hackathon-demo.html"});
  await c.until("document.querySelector('#stress-sample')?.options?.length===16");
  await c.until("document.querySelector('#review-preview') && document.querySelector('#review-confirm')?.disabled===true");
  const report=[];
  async function action(label,script,condition){
   await c.js(script);
   await c.until(condition);
   report.push(label);
  }
  await action("CATEGORY_PREVIEW_RERUNS_FICTIONAL_RULES",
   "document.getElementById('review-preview').click()",
   "document.getElementById('review-confirm')?.disabled===false && document.getElementById('review-result')?.textContent?.includes('1971000')");
  await action("AMOUNT_CORRECTION_IS_HELD",
   "(()=>{const k=document.getElementById('review-kind');k.value='amount';k.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('review-preview').click()})()",
   "document.getElementById('review-message')?.textContent?.includes('REVIEWED_AMOUNT_REQUIRES_INDEPENDENT_SOURCE_EVIDENCE') && document.getElementById('review-confirm')?.disabled===true");
  await action("DUPLICATE_HOLD_CANNOT_APPROVE",
   "(()=>{const k=document.getElementById('review-kind');k.value='category';k.dispatchEvent(new Event('input',{bubbles:true}));const v=document.getElementById('review-scenario');v.value='duplicate';v.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('review-preview').click()})()",
   "document.getElementById('review-message')?.textContent?.includes('REVIEW_CANNOT_OVERRIDE_VERIFIED_POLICY_ALIAS') && document.getElementById('review-confirm')?.disabled===true");
  await action("HINDI_DIGIT_SYNTHETIC_OCR_PARSED",
   "(()=>{const s=document.getElementById('stress-sample');s.value='tab-devanagari';s.dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('stress-run').click()})()",
   "document.getElementById('stress-results')?.textContent?.includes('1827000') && document.getElementById('stress-status')?.textContent?.includes('FICTIONAL_RULES_APPLIED')");
  await action("HTML_SCRIPT_INPUT_IS_REJECTED",
   "(()=>{const s=document.getElementById('stress-sample');s.value='html-script-injection';document.getElementById('stress-run').click()})()",
   "document.getElementById('stress-status')?.textContent?.includes('INTAKE_UNPARSEABLE_ROW')");
  await action("REVIEW_REQUIRES_FRESH_DIGEST_AFTER_EDIT",
   "(()=>{const v=document.getElementById('review-scenario');v.value='without-alias';v.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('review-preview').click()})()",
   "document.getElementById('review-confirm')?.disabled===false");
  await action("HUMAN_ATTESTED_REVIEW_DOWNLOADS_LOCAL_JSON",
   "document.getElementById('review-confirm').click()",
   "document.getElementById('review-message')?.textContent?.includes('downloaded locally')");
  let files=[];
  for(let i=0;i<40;i++){
   files=fs.readdirSync(downloads).filter(x=>x.endsWith(".json"));
   if(files.length)break;
   await pause(100);
  }
  if(files.length!==1)throw Error("REVIEWER_JSON_DOWNLOAD_NOT_OBSERVED");
  const downloaded=JSON.parse(fs.readFileSync(path.join(downloads,files[0]),"utf8"));
  if(downloaded.synthetic_only!==true ||
   downloaded.local_package_approval_status!=="SYNTHETIC_CORRECTED_REVIEW_ACKNOWLEDGED_FOR_LOCAL_EXPORT"||
   downloaded.evaluated_fictional_policy.illustrative_after_policy_paise!=="1971000"||
   downloaded.new_hosted_sie_calls!==0||
   downloaded.external_submission_performed!==false||
   downloaded.outgoing_messages.claimant!==null)
   throw Error("DOWNLOADED_REVIEW_JSON_IS_UNSAFE");
  const external=c.urls.filter(url=>{
   try{return !["127.0.0.1","localhost"].includes(new URL(url).hostname)}
   catch{return true}
  });
  if(external.length)throw Error("UNEXPECTED_EXTERNAL_BROWSER_REQUESTS");
  console.log(JSON.stringify({
   status:"REVIEW_AND_STRESS_REAL_CHROME_PASS",
   actions:report,new_hosted_sie_calls:0,external_page_requests:external.length,
   synthetic_download_verified:true
  },null,2));
 }finally{
  if(ws)try{ws.close()}catch{}
  await kill(chrome);
  await kill(server);
  fs.rmSync(temp,{recursive:true,force:true});
 }
}
if(require.main===module)main().catch(e=>{
 console.error("REVIEWER_BROWSER_ACCEPTANCE_FAIL:"+e.stack);
 process.exitCode=2;
});
