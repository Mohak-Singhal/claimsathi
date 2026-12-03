#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/* Browser-proof standalone static upload, no backend/API/hosted inference. */
const fs=require("node:fs");
const path=require("node:path");
const http=require("node:http");
const os=require("node:os");
const net=require("node:net");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const {setTimeout:sleep}=require("node:timers/promises");
const crypto=require("node:crypto");
const ROOT=path.resolve(__dirname,"..");
const chrome=process.env.CLAIMSATHI_CHROME||
 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const hash=x=>crypto.createHash("sha256").update(x).digest("hex");
async function port(){
 const s=net.createServer();s.listen(0,"127.0.0.1");await once(s,"listening");
 const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function until(fn,label){
 let last;
 for(let i=0;i<160;i++){
  try{const value=await fn();if(value)return value;}catch(e){last=e;}
  await sleep(100);
 }
 throw Error("STATIC_JUDGE_BROWSER_TIMEOUT_"+label+":"+(last?.message||"no result"));
}
function latestBundle(){
 const base=path.join(ROOT,"work");
 const dirs=fs.readdirSync(base).filter(x=>x.startsWith("judge-static-https-ready-")&&
  fs.existsSync(path.join(base,x,"manifest.json"))).sort();
 if(!dirs.length)throw Error("STATIC_JUDGE_PACKAGE_NOT_PREPARED");
 const dir=path.join(base,dirs.at(-1));
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json")));
 if(manifest.schema!=="CLAIMSATHI_STATIC_JUDGE_BUNDLE_V1"||
   manifest.synthetic_only!==true||manifest.public_deployed!==false)
  throw Error("STATIC_JUDGE_MANIFEST_INVALID");
 for(const item of manifest.files){
  const f=path.join(dir,item.name);
  if(!/^[A-Za-z0-9_.-]+$/.test(item.name)||!fs.existsSync(f)||
   hash(fs.readFileSync(f))!==item.sha256)
   throw Error("STATIC_JUDGE_FILE_DIGEST_MISMATCH");
 }
 return {dir,manifest};
}
async function run(){
 if(!fs.existsSync(chrome))throw Error("STATIC_JUDGE_CHROME_NOT_AVAILABLE");
 if(typeof WebSocket!=="function")throw Error("STATIC_JUDGE_NODE_WEBSOCKET_REQUIRED");
 const {dir,manifest}=latestBundle(),sitePort=await port(),debugPort=await port();
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-static-judge-"));
 let requests=0,external=[],ws=null,proc=null,server=null;
 try{
  const known=new Set(["index.html",...manifest.files.map(x=>x.name)]);
  server=http.createServer((req,res)=>{
   const url=new URL(req.url,"http://127.0.0.1");
   if(url.pathname.startsWith("/api/")){requests++;res.writeHead(404);res.end();return;}
   const basename=url.pathname==="/"? "index.html":decodeURIComponent(url.pathname.slice(1));
   if(!known.has(basename)||!fs.existsSync(path.join(dir,basename))){
    res.writeHead(404);res.end();return;
   }
   const types={".html":"text/html;charset=utf-8",".js":"application/javascript",
    ".css":"text/css",".json":"application/json",".mp4":"video/mp4"};
   res.writeHead(200,{"content-type":types[path.extname(basename)]||"text/plain",
    "cache-control":"no-store","x-content-type-options":"nosniff"});
   fs.createReadStream(path.join(dir,basename)).pipe(res);
  });
  server.listen(sitePort,"127.0.0.1");await once(server,"listening");
  proc=spawn(chrome,["--headless=new","--no-first-run",
    "--no-default-browser-check","--disable-background-networking",
    "--disable-extensions","--disable-features=Translate,MediaRouter",
    "--hide-scrollbars","--window-size=1440,920",
    "--remote-allow-origins=*","--remote-debugging-port="+debugPort,
    "--user-data-dir="+path.join(tmp,"chrome"),"about:blank"],
    {stdio:"ignore"});
  const page=await until(async()=>{
   const response=await fetch("http://127.0.0.1:"+debugPort+"/json/list");
   const tabs=await response.json();return tabs.find(x=>x.type==="page");
  },"CDP");
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
   ws.addEventListener("open",resolve,{once:true});
   ws.addEventListener("error",reject,{once:true});
  });
  let seq=0;const pending=new Map();
  ws.onmessage=event=>{
   let row;try{row=JSON.parse(String(event.data));}catch{return;}
   if(row.method==="Network.requestWillBeSent"){
    const url=row.params.request?.url;
    if(url&&/^https?:/.test(url)&&!url.startsWith("http://127.0.0.1:"+sitePort+"/"))
     external.push(url);
   }
   if(row.id&&pending.has(row.id)){
    const r=pending.get(row.id);pending.delete(row.id);
    row.error?r.reject(Error(row.error.message)):r.resolve(row.result);
   }
  };
  async function cmd(method,params={}){
   const id=++seq;
   return new Promise((resolve,reject)=>{
    pending.set(id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
    setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(Error("CDP_TIMEOUT_"+method));}},10000).unref();
   });
  }
  async function ev(source){
   const result=await cmd("Runtime.evaluate",{expression:source,
    returnByValue:true,awaitPromise:true});
   if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||
     result.exceptionDetails.text);
   return result.result?.value;
  }
  await cmd("Page.enable");await cmd("Runtime.enable");await cmd("Network.enable");
  await cmd("Page.navigate",{url:"http://127.0.0.1:"+sitePort+"/"});
  await until(async()=>await ev('document.querySelectorAll("#case-tabs button").length===5'),"CASES");
  await until(async()=>await ev('document.querySelector("#pdf-recovery-status")?.textContent.includes("0 SIE calls")'),"PDF_REPLAY");
  if(!await ev('document.querySelector("#pdf-recovery-results").textContent.includes("600000 paise")'))
   throw Error("STATIC_JUDGE_PDF_SETTLEMENT_REPLAY_MISSING");
  if(!await ev('document.querySelector("#pdf-recovery-results").textContent.includes("DUPLICATE-HISTORY-EXACT-01")'))
   throw Error("STATIC_JUDGE_PDF_DUPLICATE_REPLAY_MISSING");
  if(!await ev('document.querySelector("#pdf-recovery-results").textContent.includes("64,000.00")&&document.querySelector("#pdf-recovery-results").textContent.includes("58,000.00")'))
   throw Error("STATIC_JUDGE_PDF_SOURCE_FIELDS_MISSING");
  if(!await ev('document.querySelector("#run-status").textContent.includes("verified public synthetic snapshot")'))
   throw Error("STATIC_JUDGE_HISTORICAL_DISCLOSURE_MISSING");
  if(!await ev('document.querySelectorAll("#judge-agent-trace li").length===6'))
   throw Error("STATIC_JUDGE_TRACE_INCOMPLETE");
  await ev('document.querySelectorAll("[data-judge-case-index]")[3].click()');
  if(!await ev('document.querySelectorAll("#case-tabs button")[4].getAttribute("aria-selected")==="true"'))
   throw Error("STATIC_JUDGE_CASE_NAVIGATION_FAILED");
  if(!await ev('document.querySelector("#details").textContent.includes("Insurer draft held")'))
   throw Error("STATIC_JUDGE_UNGUARDED_DRAFT_NOT_WITHHELD");
  await cmd("Emulation.setDeviceMetricsOverride",{width:390,height:844,
   deviceScaleFactor:1,mobile:true});
  const mobile=await ev(`(()=>{
   const w=document.documentElement.clientWidth;
   const nodes=[...document.querySelectorAll(".judge-flow li,.judge-failure-grid article,.judge-trace-step")];
   return nodes.length>=14&&nodes.every(n=>{
    const r=n.getBoundingClientRect();return r.left>=-1&&r.right<=w+1&&r.width>80;
   });
  })()`);
  if(!mobile)throw Error("STATIC_JUDGE_MOBILE_LAYOUT_FAILED");
  if(requests!==0||external.length)throw Error("STATIC_JUDGE_EXTERNAL_OR_API_REQUESTS");
  return {status:"STATIC_JUDGE_REAL_CHROME_PASS",
   cases:5,agent_checkpoints:6,historical_insurer_draft_withheld:true,
   viewport_390px_passed:true,offsite_requests:external.length,
   api_requests:requests,assets:manifest.files.length,hosted_sie_calls:0,
   public_deployment:false};
 }finally{
  try{ws?.close();}catch{}
  try{proc?.kill("SIGTERM");}catch{}
  try{server?.close();}catch{}
  await sleep(250);
  if(proc&&proc.exitCode===null)try{proc.kill("SIGKILL");}catch{}
  fs.rmSync(tmp,{recursive:true,force:true});
 }
}
if(require.main===module){
 run().then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{
  console.error("STATIC_JUDGE_BROWSER_CHECK_FAILED",e.message);
  process.exitCode=2;
 });
}
module.exports={latestBundle,run};
