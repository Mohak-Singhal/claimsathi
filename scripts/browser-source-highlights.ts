// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Real local Chrome + PDF.js integration. Synthetic PDF/PNG only. No SIE calls.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const net=require("node:net");
const {spawn}=require("node:child_process");
const {once}=require("node:events");
const {setTimeout:sleep}=require("node:timers/promises");
const {PDFDocument,degrees}=require("pdf-lib");
const sharp=require("sharp");
async function port(){const l=net.createServer();l.listen(0,"127.0.0.1");await once(l,"listening");const p=l.address().port;await new Promise(r=>l.close(r));return p;}
async function until(fn,label,ms=25000){const t=Date.now();let err;while(Date.now()-t<ms){try{const x=await fn();if(x)return x;}catch(e){err=e;}await sleep(90);}throw Error("Timeout: "+label+(err?" "+err.message:""));}
function connect(ws){let id=0;const pending=new Map();ws.addEventListener("message",e=>{let o;try{o=JSON.parse(String(e.data));}catch{return;}const x=pending.get(o.id);if(x){pending.delete(o.id);o.error?x.reject(Error(o.error.message)):x.resolve(o.result);}});return (method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));});}
async function main(){
  const chromePath=process.env.CLAIMSATHI_CHROME || (process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":"/usr/bin/google-chrome");
  if(!fs.existsSync(chromePath)) throw Error("Chrome not installed");
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-source-browser-"));
  const dataDir=path.join(temp,"data");fs.mkdirSync(dataDir);
  const webPort=await port(),devPort=await port();
  const env={...process.env,AUTH_MODE:"local-demo",PORT:String(webPort),DATA_DIR:dataDir};delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
  const app=spawn(process.execPath,["server.js"],{cwd:path.resolve(__dirname,".."),env,stdio:["ignore","ignore","pipe"]});
  const chrome=spawn(chromePath,["--headless=new","--no-sandbox","--disable-background-networking","--disable-extensions","--no-first-run",
    `--remote-debugging-port=${devPort}`,"--remote-allow-origins=*",`--user-data-dir=${path.join(temp,"profile")}`,"about:blank"],{stdio:["ignore","ignore","pipe"]});
  let appErr="",chromeErr="",ws;
  app.stderr.on("data",b=>appErr+=String(b).slice(-1500));
  chrome.stderr.on("data",b=>chromeErr+=String(b).slice(-1500));
  try {
    const base="http://127.0.0.1:"+webPort;
    await until(async()=>{const r=await fetch(base+"/api/health");return r.ok;},"server");
    const tab=await until(async()=>{
      const tabs=await fetch(`http://127.0.0.1:${devPort}/json/list`).then(r=>r.json());
      return tabs.find(x=>x.type==="page"&&x.webSocketDebuggerUrl);
    },"Chrome");
    ws=new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
    const cdp=connect(ws);
    await cdp("Page.enable");await cdp("Runtime.enable");
    await cdp("Page.navigate",{url:base+"/"});
    async function evaluate(expression){const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error("Browser JS: "+JSON.stringify(r.exceptionDetails));return r.result?.value;}
    await until(()=>evaluate("document.readyState==='complete' && typeof window.claimsathiSource?.showSource==='function'"),"source viewer JS ready");
    async function post(route,body){const r=await fetch(base+route,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});assert.equal(r.status,route==="/api/claims"?201:201);return r.json();}
    const claim=await post("/api/claims",{locale:"en"});
    const syntheticPdf=await PDFDocument.create();
    const page=syntheticPdf.addPage([400,600]);page.drawText("SYNTHETIC NO-PATIENT BILL",{x:40,y:495,size:18});
    const rotatedPage=syntheticPdf.addPage([400,600]);
    rotatedPage.setRotation(degrees(90));
    rotatedPage.drawText("SYNTHETIC ROTATED BILL PAGE",{x:40,y:495,size:16});
    const pdf=Buffer.from(await syntheticPdf.save());
    const pdfDoc=await post("/api/claims/"+claim.id+"/documents",{name:"synthetic-highlight.pdf",mime_type:"application/pdf",kind:"hospital_bill",data_base64:pdf.toString("base64")});
    const {rasterizePdfPages}=require("../src/phase5a-pdf-raster");
    const ras=await rasterizePdfPages(pdf,{pages:[1,2]});
    const pdfMeta=await sharp(ras.images[0].bytes).metadata();
    const pdfGeometry={document_id:pdfDoc.id,source_sha256:pdfDoc.sha256,physical_page:1,
      bbox_format:"xyxy",units:"pixels",origin:"top-left",
      bbox:[Math.round(pdfMeta.width*.1),Math.round(pdfMeta.height*.1),Math.round(pdfMeta.width*.4),Math.round(pdfMeta.height*.2)],
      source_width:pdfMeta.width,source_height:pdfMeta.height,
      pdf_raster_already_rotated:true,pdf_rotation_degrees:0};
    const rotatedMeta=await sharp(ras.images[1].bytes).metadata();
    const rotatedGeometry={document_id:pdfDoc.id,source_sha256:pdfDoc.sha256,physical_page:2,
      bbox_format:"xyxy",units:"pixels",origin:"top-left",
      bbox:[Math.round(rotatedMeta.width*.1),Math.round(rotatedMeta.height*.1),
        Math.round(rotatedMeta.width*.4),Math.round(rotatedMeta.height*.2)],
      source_width:rotatedMeta.width,source_height:rotatedMeta.height,
      pdf_raster_already_rotated:true,pdf_rotation_degrees:90};
    async function show(doc,geometry,zoom,sourcePage=1){
      const params={doc:{id:doc.id,sha256:doc.sha256,mime_type:doc.mime_type},claimId:claim.id,page:sourcePage,zoom,geometry};
      return evaluate(`(async()=>{
        if(!window.__claimsathiOverlayCheck){
          const root=document.createElement('section');root.id='overlay-acceptance';
          const frame=document.createElement('div');frame.className='source-viewer-frame';
          const note=document.createElement('p');root.append(note,frame);document.body.append(root);
          window.__claimsathiOverlayCheck={frame,note};}
        const ui=window.__claimsathiOverlayCheck;
        const result=await window.claimsathiSource.showSource({...${JSON.stringify(params)},frame:ui.frame,note:ui.note});
        const box=ui.frame.querySelector('.source-trusted-highlight');
        const canvas=ui.frame.querySelector('canvas');
        const img=ui.frame.querySelector('img');
        const media=canvas||img;
        const boxRect=box?.getBoundingClientRect(),mediaRect=media?.getBoundingClientRect();
        return { highlighted:result.highlighted,canvas:Boolean(canvas),image:Boolean(img),
          left:box?.style.left??null,top:box?.style.top??null,
          visibleLeftRatio:boxRect&&mediaRect ?
            (boxRect.left-mediaRect.left)/mediaRect.width : null,
          canvasWidth:canvas?.width??null,note:ui.note.textContent.slice(0,200) };
      })()`);
    }
    const rendered=await show(pdfDoc,pdfGeometry,100);
    assert.equal(rendered.highlighted,true,"real PDF.js page must display verified raster coordinates");
    assert.equal(rendered.canvas,true);
    assert.ok(rendered.canvasWidth>200);
    assert.ok(Math.abs(parseFloat(rendered.left)-10)<1);
    const zoomed=await show(pdfDoc,pdfGeometry,200);
    assert.equal(zoomed.highlighted,true);
    assert.ok(zoomed.canvasWidth>rendered.canvasWidth);
    assert.equal(zoomed.left,rendered.left,"relative source position survives zoom");
    assert.ok(Math.abs(zoomed.visibleLeftRatio-.1)<.01);
    const rotated=await show(pdfDoc,rotatedGeometry,100,2);
    assert.equal(rotated.highlighted,true,"physical PDF page 2 with 90-degree rotation must highlight");
    assert.equal(rotated.canvas,true);
    assert.ok(Math.abs(rotated.visibleLeftRatio-.1)<.01);
    await cdp("Emulation.setDeviceMetricsOverride",{
      width:390,height:844,deviceScaleFactor:2,mobile:true});
    const mobile=await show(pdfDoc,rotatedGeometry,100,2);
    assert.equal(mobile.highlighted,true,"responsive PDF page 2 keeps verified overlay");
    assert.ok(Math.abs(mobile.visibleLeftRatio-.1)<.01);
    await cdp("Emulation.clearDeviceMetricsOverride");
    const image=await sharp({create:{width:400,height:300,channels:3,background:{r:230,g:245,b:240}}}).png().toBuffer();
    const imageDoc=await post("/api/claims/"+claim.id+"/documents",{name:"synthetic-highlight.png",mime_type:"image/png",kind:"hospital_bill",data_base64:image.toString("base64")});
    const imageGeometry={document_id:imageDoc.id,source_sha256:imageDoc.sha256,physical_page:1,
      bbox_format:"xyxy",units:"pixels",origin:"top-left",
      bbox:[40,60,150,110],source_width:400,source_height:300};
    const imageResult=await show(imageDoc,imageGeometry,100);
    assert.equal(imageResult.highlighted,true);
    assert.equal(imageResult.image,true);
    assert.equal(imageResult.left,"10%");
    assert.ok(Math.abs(imageResult.visibleLeftRatio-.1)<.01);
    const screenshot=await cdp("Page.captureScreenshot",{format:"png"});
    const evidence=path.resolve(__dirname,"../work/ocr-phase56-source-overlay.png");
    fs.mkdirSync(path.dirname(evidence),{recursive:true});
    fs.writeFileSync(evidence,Buffer.from(screenshot.data,"base64"),{mode:0o600});
    const fallback=await show(imageDoc,null,100);
    assert.equal(fallback.highlighted,false);
    assert.match(fallback.note,/Precise highlight unavailable/);
    const corrupted=await show(imageDoc,{...imageGeometry,source_sha256:"f".repeat(64)},100);
    assert.equal(corrupted.highlighted,false);
    console.log("SOURCE_HIGHLIGHT_BROWSER_PASS: PDF.js canvas, rotated physical PDF page, zoom and responsive pixel alignment, PNG overlay, untrusted-coordinate fallbacks");
    console.log("SOURCE_HIGHLIGHT_SCREENSHOT:",evidence);
  } catch(e){throw Error(e.message+"\nServer stderr: "+appErr.slice(-1200)+"\nChrome stderr: "+chromeErr.slice(-1200));}
  finally {try{ws?.close();}catch{}for(const child of [app,chrome]){child.kill("SIGTERM");}
    await sleep(400);for(const child of [app,chrome])if(child.exitCode===null)child.kill("SIGKILL");
    fs.rmSync(temp,{recursive:true,force:true});}
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e.stack||e);process.exit(1);});
