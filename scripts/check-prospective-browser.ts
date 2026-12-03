#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/** Chrome acceptance for the read-only prospective evidence panels. */
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),
 net=require("node:net");
const {spawn}=require("node:child_process");
const root=path.resolve(__dirname,"..");
const chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait=n=>new Promise(ok=>setTimeout(ok,n));
async function port(){
 const s=net.createServer();
 await new Promise(ok=>s.listen(0,"127.0.0.1",ok));
 const n=s.address().port;await new Promise(ok=>s.close(ok));return n;
}
async function kill(proc){
 if(!proc||proc.exitCode!==null)return;
 proc.kill("SIGTERM");
 await Promise.race([new Promise(ok=>proc.once("exit",ok)),wait(1000)]);
 if(proc.exitCode===null)proc.kill("SIGKILL");
}
class CDP{
 constructor(ws){
  this.ws=ws;this.id=0;this.pending=new Map();this.urls=[];
  ws.onmessage=event=>{
   const msg=JSON.parse(event.data);
   if(msg.id){
    const waiter=this.pending.get(msg.id);if(!waiter)return;
    this.pending.delete(msg.id);
    msg.error?waiter.reject(Error(JSON.stringify(msg.error))):waiter.resolve(msg.result);
   }else if(msg.method==="Network.requestWillBeSent")
    this.urls.push(msg.params.request.url);
  };
 }
 send(method,params={}){
  const id=++this.id;
  return new Promise((resolve,reject)=>{
   const t=setTimeout(()=>{this.pending.delete(id);reject(Error(method+" timed out"))},10000);
   this.pending.set(id,{resolve:r=>{clearTimeout(t);resolve(r)},
    reject:e=>{clearTimeout(t);reject(e)}});
   this.ws.send(JSON.stringify({id,method,params}));
  });
 }
 async eval(src){
  const result=await this.send("Runtime.evaluate",{
   expression:src,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error("BROWSER_SCRIPT_EXCEPTION_"+result.exceptionDetails.text);
  return result.result?.value;
 }
 async until(src){
  for(let i=0;i<100;i++){
   if(await this.eval(src))return true;
   await wait(110);
  }
  throw Error("BROWSER_ASSERTION_FAILED_"+src.slice(0,110));
 }
}
async function run(){
 if(process.argv.includes("--dry-run")){
  console.log(JSON.stringify({status:"PROSPECTIVE_BROWSER_PREFLIGHT_ONLY",
   local_images:16,measured_heldout:12,fictional_policy_queries:15,
   independent_public_text_crops:20,new_paid_sie_calls:0}));return;
 }
 if(process.platform!=="darwin"||!fs.existsSync(chrome))
  throw Error("MAC_CHROME_REQUIRED");
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-prospective-"));
 const PORT=await port();
 const env={...process.env,PORT:String(PORT),DATA_DIR:path.join(tmp,"claims"),
  AUTH_MODE:"local-demo",CLAIMSATHI_SECURITY_MODE:"local-demo"};
 for(const k of Object.keys(env))
  if(k.startsWith("SIE_")||k==="OPENAI_API_KEY"||k==="ANTHROPIC_API_KEY")
   delete env[k];
 let server,browser,ws;
 try{
  server=spawn(process.execPath,["server.js"],{cwd:root,env,stdio:"ignore"});
  let okay=false;
  for(let i=0;i<110;i++){
   try{if((await fetch("http://127.0.0.1:"+PORT+"/api/health",
    {signal:AbortSignal.timeout(550)})).ok){okay=true;break;}}
   catch{}
   await wait(95);
  }
  if(!okay)throw Error("LOCAL_SERVER_UNAVAILABLE");
  const profile=path.join(tmp,"chrome");
  browser=spawn(chrome,["--headless=new","--no-first-run",
   "--no-default-browser-check","--disable-gpu",
   "--disable-background-networking",
   "--remote-debugging-port=0","--remote-allow-origins=*",
   "--user-data-dir="+profile,"--window-size=1440,900","about:blank"],{
    stdio:"ignore"
   });
  let debug=0;
  for(let i=0;i<110;i++){
   try{debug=Number(fs.readFileSync(path.join(profile,"DevToolsActivePort"),
    "utf8").split("\n")[0]);break;}catch{}
   await wait(90);
  }
  if(!debug)throw Error("CHROME_DEVTOOLS_UNAVAILABLE");
  const tabs=await(await fetch("http://127.0.0.1:"+debug+"/json/list")).json();
  ws=new WebSocket(tabs.find(t=>t.type==="page").webSocketDebuggerUrl);
  await Promise.race([
   new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no;}),
   wait(5000).then(()=>{throw Error("CDP_CONNECT_TIMEOUT");})
  ]);
  const c=new CDP(ws),steps=[];
  await c.send("Page.enable");await c.send("Runtime.enable");await c.send("Network.enable");
  await c.send("Page.navigate",{url:"http://127.0.0.1:"+PORT+"/hackathon-demo.html"});
  await c.until("document.querySelector('#prospective-image-case')?.options?.length===3 && document.querySelector('#prospective-policy-case')?.options?.length===3");
  await c.until("document.querySelector('#prospective-summary')?.textContent?.includes('11/12') && document.querySelector('#prospective-original-image')?.naturalWidth>0");
  steps.push("FROZEN_FIRSTPASS_COUNTS_AND_ORIGINAL_IMAGE_RENDERED");
  await c.until("document.querySelector('#prospective-image-state')?.textContent?.includes('IMAGE_OCR_TOTAL_MISMATCH') && document.querySelector('#prospective-vision-ocr')?.textContent?.includes('1518 .00')");
  steps.push("REAL_OCR_FAILURE_DISCLOSED_AND_HELD");
  await c.eval("(()=>{const s=document.getElementById('prospective-image-case');s.value='heldout-02-two-column';s.dispatchEvent(new Event('change',{bubbles:true}));return s.value})()");
  await c.until("document.querySelector('#prospective-image-state')?.textContent?.includes('HUMAN_OCR_REVIEW_REQUIRED') && document.querySelector('#prospective-original-image')?.naturalWidth>0");
  steps.push("SUCCESS_IMAGE_SOURCE_VERIFIED_REVIEW_ONLY");
  await c.eval("(()=>{const s=document.getElementById('prospective-policy-case');s.value='B2';s.dispatchEvent(new Event('change',{bubbles:true}));return s.value})()");
  await c.until("document.querySelector('#prospective-policy-evidence')?.textContent?.includes('CONFLICTING_SOURCE_EVIDENCE_HOLD') && document.querySelector('#prospective-policy-evidence')?.textContent?.includes('not reimbursable') && document.querySelector('#prospective-policy-evidence')?.textContent?.includes('eligible')");
  steps.push("CONTRADICTORY_POLICY_CLAUSES_SOURCE_CITED_HELD");
  await c.eval("(()=>{const s=document.getElementById('prospective-policy-case');s.value='N2';s.dispatchEvent(new Event('change',{bubbles:true}));return s.value})()");
  await c.until("document.querySelector('#prospective-policy-evidence')?.textContent?.includes('EVIDENCE_GAP_NO_COVERAGE_ASSUMED')");
  steps.push("WRONG_POLICY_DOCUMENT_SHA_DENIED");
  await c.until("document.querySelector('#prospective-summary')?.textContent?.includes('20 separate CC BY 4.0 public text crops')");
  steps.push("INDEPENDENT_PUBLIC_GENERIC_OCR_LABELED_NOT_MEDICAL");
  // An actual mobile Chrome viewport must keep every judge shortcut reachable.
  // This checks rendered geometry, not merely the existence of CSS selectors.
  await c.send("Emulation.setDeviceMetricsOverride",{
    width:390,height:844,deviceScaleFactor:1,mobile:true
  });
  const mobileNav=await c.eval(`(()=>{
    const nav=document.querySelector(".demo-shortcuts");
    const links=[...nav?.querySelectorAll('a[href^="#"]')||[]];
    const viewport=document.documentElement.clientWidth;
    return {viewport,count:links.length,
      valid:links.every(a=>{
        const target=document.getElementById(a.getAttribute("href").slice(1));
        const box=a.getBoundingClientRect();
        return Boolean(target)&&box.width>40&&box.left>=-1&&box.right<=viewport+1;
      })
    };
  })()`);
  if(mobileNav?.count!==5||!mobileNav.valid)
    throw Error("MOBILE_JUDGE_SHORTCUTS_UNREACHABLE");
  const external=c.urls.filter(x=>{
   try{return !["127.0.0.1","localhost"].includes(new URL(x).hostname)}
   catch{return true}
  });
  if(external.length)throw Error("OFFSITE_PAGE_REQUESTS_DETECTED:"+external.slice(0,3).join(","));
  console.log(JSON.stringify({
   status:"PROSPECTIVE_CHROME_ACCEPTANCE_PASS",
   steps,confirmed:steps.length,external_browser_page_requests:0,
   hosted_sie_calls:0,insurer_submission:false
  },null,2));
 }finally{
  if(ws)try{ws.close()}catch{}
  await kill(browser);await kill(server);
  fs.rmSync(tmp,{recursive:true,force:true});
 }
}
if(require.main===module)run().catch(e=>{
 console.error("PROSPECTIVE_CHROME_ACCEPTANCE_FAILED:"+e.stack);
 process.exitCode=2;
});
