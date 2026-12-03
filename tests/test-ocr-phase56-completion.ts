// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { PDFDocument, degrees } = require("pdf-lib");
const sharp = require("sharp");
const { canonicalSourceRegion } = require("../src/ocr-source-preview");
const { cropSourceRegion } = require("../src/ocr-image-crop");
const { rasterizePdfPages } = require("../src/phase5a-pdf-raster");
const { resolveRetryTargetPages, executeRetryPlan,
  analyzeRetryNeed, defaultBudget, STRATEGY } = require("../src/ocr-retry");
const { createSIEProvider } = require("../src/sie-provider");
const { sourceHighlightRect } = require("../public/source-highlight");
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const DOC = "11111111-1111-1111-1111-111111111111";
const SHA = "a".repeat(64);
const dims = { documentId: DOC, sha256: SHA, physicalPage: 1,
  sourceWidth: 400, sourceHeight: 300, margin: 0 };
const geometry = (bbox, more = {}) => ({
  document_id: DOC, source_sha256: SHA, physical_page: 1,
  bbox_format: "xyxy", units: "pixels", origin: "top-left",
  source_width: 400, source_height: 300, bbox, ...more });
function verifyBox(g, opt = {}) {
  return canonicalSourceRegion({ ...dims, geometry: g, ...opt });
}

test("explicit formats xyxy, xywh, normalized and bottom-left map to the same pixels", () => {
  const boxes = [
    geometry([120,80,220,170]),
    geometry([120,80,100,90], { bbox_format: "xywh" }),
    geometry([.3, 80/300, .55, 170/300], { units: "normalized" }),
    geometry([120,130,220,220], { origin: "bottom-left" })
  ];
  for (const g of boxes) {
    const rect = verifyBox(g);
    assert.equal(rect.ok, true);
    assert.deepEqual([rect.x,rect.y,rect.width,rect.height], [120,80,100,90]);
    assert.equal(rect.source_sha256, SHA);
  }
});

test("bad geometry, ambiguous convention, wrong page, wrong hash and mirror orientation fail closed", () => {
  assert.equal(verifyBox(null).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { bbox_format: null })).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { physical_page: 2 })).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { source_sha256: "b".repeat(64) })).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { source_height: 100 })).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { bbox: [1,2,Number.NaN,100] })).ok, false);
  assert.equal(verifyBox(geometry([120,80,120,170])).ok, false);
  assert.equal(verifyBox(geometry([0,0,400,300]), { maxPixels:1000 }).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170]), { exifOrientation:2 }).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { bbox: [2,2,1,1] })).ok, false);
  assert.equal(verifyBox(geometry([120,80,220,170], { bbox_format:"xywh", bbox: [1,1,-8,4] })).ok, false);
});

test("EXIF 90°,180°,270° transforms use the oriented pixel plane", () => {
  for (const [orientation, expected] of [
    [3,[180,130,100,90]], [6,[130,120,90,100]], [8,[80,180,90,100]]]) {
    const region = verifyBox(geometry([120,80,220,170]), { exifOrientation: orientation });
    assert.equal(region.ok,true);
    assert.deepEqual([region.x,region.y,region.width,region.height],expected);
  }
});

test("actual source PNG rectangle produces correct cropped pixel bytes and recorded SHA", async () => {
  const green = await sharp({ create: { width:100, height:90, channels:3,
    background:{r:5,g:230,b:40} } }).png().toBuffer();
  const bytes = await sharp({create:{width:400,height:300,channels:3,
    background:{r:245,g:245,b:245}}})
    .composite([{input:green,left:120,top:80}]).png().toBuffer();
  const sha = hash(bytes);
  const g = geometry([120,80,100,90], { bbox_format:"xywh", source_sha256:sha });
  const crop = await cropSourceRegion({bytes,geometry:g,documentId:DOC,
    sourceSha256:sha,physicalPage:1,margin:0});
  assert.equal(crop.crop_width,100);
  assert.equal(crop.crop_height,90);
  assert.equal(crop.sha256,hash(crop.bytes));
  const pixel = await sharp(crop.bytes).raw().toBuffer();
  assert.deepEqual([...pixel.subarray(0,3)],[5,230,40]);
  await assert.rejects(cropSourceRegion({bytes,geometry:g,documentId:DOC,
    sourceSha256:SHA,physicalPage:1}), e => e.code === "CROP_SOURCE_HASH_MISMATCH");
  await assert.rejects(cropSourceRegion({bytes,geometry:{...g,physical_page:2},
    documentId:DOC,sourceSha256:sha,physicalPage:1}), e => /PAGE/.test(e.code));
});

test("EXIF-oriented JPEG crops same pixel rectangle as explicit auto-orient reference", async () => {
  const bytes = await sharp({create:{width:240,height:140,channels:3,
    background:{r:200,g:20,b:40}}}).jpeg().withMetadata({orientation:6}).toBuffer();
  const sha = hash(bytes);
  const g={...geometry([40,20,140,80]),source_sha256:sha,
    source_width:240,source_height:140};
  const result=await cropSourceRegion({bytes,geometry:g,documentId:DOC,
    sourceSha256:sha,physicalPage:1,margin:0});
  assert.equal(result.region.applied_rotation_degrees,90);
  assert.deepEqual([result.crop_width,result.crop_height],[60,100]);
  const expected=await sharp(bytes).autoOrient().extract({left:60,top:40,width:60,height:100}).png().toBuffer();
  assert.ok(result.bytes.equals(expected));
});

function pdfDocument(count, rotatedPage = null) {
  return PDFDocument.create().then(async doc => {
    for (let i=1;i<=count;i++) {
      const page=doc.addPage([400,600]);
      if (i===rotatedPage) page.setRotation(degrees(90));
      page.drawText("SYNTHETIC bill page " + i, { x:30,y:300,size:18 });
    }
    return Buffer.from(await doc.save());
  });
}

test("PDF page 6 targets only page 6 and preserves physical page and rotation", async () => {
  const bytes = await pdfDocument(6,6);
  const originalHash=hash(bytes);
  const raster=await rasterizePdfPages(bytes,{pages:[6,6]});
  assert.equal(raster.page_count,6);
  assert.deepEqual(raster.images.map(p=>p.page),[6]);
  assert.equal(raster.images[0].pdf_rotation_degrees,90);
  assert.equal(hash(raster.images[0].bytes),raster.images[0].sha256);
  const image=raster.images[0];
  const meta=await sharp(image.bytes).metadata();
  const g={document_id:DOC,source_sha256:originalHash,physical_page:6,
    bbox_format:"xywh",units:"pixels",origin:"top-left",
    source_width:meta.width,source_height:meta.height,
    bbox:[40,40,90,70],pdf_raster_already_rotated:true,pdf_rotation_degrees:90};
  const crop=await cropSourceRegion({bytes:image.bytes,geometry:g,
    documentId:DOC,sourceSha256:image.sha256,parentSourceSha256:originalHash,
    physicalPage:6,margin:0});
  assert.equal(crop.region.physical_page,6);
  assert.equal(crop.region.source_sha256,originalHash);
  assert.deepEqual([crop.crop_width,crop.crop_height],[90,70]);
});

test("exact physical page mappings select middle/last pages, deduplicate, reject ambiguous mappings", () => {
  const doc={mime_type:"application/pdf",page_count:6,pages:[
    {page_number:2,physical_page:4},{page_number:3,physical_page:6}]};
  const d=(page)=>({strategy:STRATEGY.PAGE_OCR,retry_permitted:true,page});
  assert.deepEqual(resolveRetryTargetPages({plan:{decisions:[d(2),d(3),d(2)]},document:doc}).pages,[4,6]);
  const unverified=resolveRetryTargetPages({plan:{decisions:[d(3)]},
    document:{...doc,pages:[{page_number:3,physical_page:null}]}});
  assert.deepEqual(unverified.pages,[]);
  assert.ok(unverified.unresolved.length);
  const single=resolveRetryTargetPages({plan:{decisions:[d(1)]},
    document:{mime_type:"application/pdf",page_count:1,pages:[{page_number:1,physical_page:null}]}});
  assert.deepEqual(single.pages,[1]);
});

test("mocked targeted crop reaches independently selected model, without mutating primary", async () => {
  const bytes=await sharp({create:{width:400,height:300,channels:3,
    background:{r:50,g:60,b:70}}}).png().toBuffer();
  const sourceSha=hash(bytes);
  const g={...geometry([80,60,150,90]),source_sha256:sourceSha};
  const document={id:DOC,sha256:sourceSha,mime_type:"image/png",page_count:1,
    pages:[{page_number:1,physical_page:1,text:"primary reading"}]};
  const plan={retry_required:true,budget_exhausted:false,provider_ready:true,
    preferred_strategy:STRATEGY.REGION_OCR,budget:defaultBudget({}),
    decisions:[{strategy:STRATEGY.REGION_OCR,retry_permitted:true,
      reason_code:"OCR_CONFLICT",page:1,region:g}]};
  const dispatch=[];
  const run=await executeRetryPlan({plan,document,sourceBuffer:bytes,
    retryModel:"zai-org/GLM-OCR",primaryModel:"docling:ocr",
    adapters:{cropRegion:cropSourceRegion,
      ocrImage:async(input,format,request)=>{
        dispatch.push({format,model:request.model,bytes:input});
        return {text:"NEW ALTERNATIVE NUMBER 12.00",model:request.model,
          usage:{credits_debited:"0.000000"},latency_ms:4};
      }} });
  assert.equal(dispatch.length,1);
  assert.equal(dispatch[0].format,"png");
  assert.equal(dispatch[0].model,"zai-org/GLM-OCR");
  assert.notEqual(hash(dispatch[0].bytes),sourceSha,"must send crop, never full source");
  assert.equal(run.candidates[0].origin,"TARGETED_REGION_OCR");
  assert.equal(run.candidates[0].verification_status,"EXTRACTED_UNVERIFIED");
  assert.equal(run.candidates[0].region.geometry.source_sha256,sourceSha);
  assert.equal(document.pages[0].text,"primary reading");
  assert.equal(run.attempts[0].status,"COMPLETED");
  assert.equal(run.attempts[0].model,"zai-org/GLM-OCR");
});

test("invalid region never masquerades as targeted OCR; explicitly labeled page fallback", async () => {
  const bytes=await sharp({create:{width:400,height:300,channels:3,
    background:{r:20,g:30,b:40}}}).png().toBuffer();
  const sourceSha=hash(bytes);
  const document={id:DOC,sha256:sourceSha,mime_type:"image/png",page_count:1,
    pages:[{page_number:1,physical_page:1,text:"primary"}]};
  const plan={retry_required:true,budget_exhausted:false,provider_ready:true,
    preferred_strategy:STRATEGY.REGION_OCR,budget:defaultBudget({}),
    decisions:[{strategy:STRATEGY.REGION_OCR,retry_permitted:true,reason_code:"CONFLICT",page:1,
      region:{...geometry([80,60,140,95]),source_sha256:SHA}}]};
  const run=await executeRetryPlan({plan,document,sourceBuffer:bytes,
    retryModel:"alt",primaryModel:"primary",
    adapters:{cropRegion:cropSourceRegion,
      ocrImage:async(input)=>({text:"only page",model:"alt",input_sha256:hash(input)})} });
  assert.equal(run.candidates.length,1);
  assert.equal(run.candidates[0].origin,"ALTERNATIVE_PAGE_OCR");
  assert.equal(run.candidates[0].input_sha256,sourceSha);
  assert.ok(run.errors.some(e=>e.code==="SOURCE_GEOMETRY_IDENTITY_MISMATCH"));
});

test("alternative model catalog, estimates, and exactly one mocked hosted inference", async () => {
  const calls=[];
  const client={
    getModel:async model => { calls.push("catalog:"+model); return {state:"available",inputs:["image"]}; },
    estimate:async()=>{ calls.push("estimate"); return {estimated_credits_decimal:"0.020000"}; },
    extract:async(model,item,options)=>{
      calls.push("extract:"+model);
      assert.equal(options.waitForCapacity,false);
      assert.equal(item.images.length,1);
      return {data:{text:"synthetic unverified reading"},request:{id:"mock-req",
        usage:{creditsChargedDecimal:"0.020000"}}};
    }
  };
  const env={SIE_BASE_URL:"https://api.superlinked.com",SIE_API_KEY:"fake-offline-token",
    SIE_OCR_IMAGE_MODEL:"docling:ocr",SIE_OCR_RETRY_MODEL:"zai-org/GLM-OCR",
    SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS:"1"};
  const provider=createSIEProvider({client,env});
  const input=await sharp({create:{width:1800,height:1800,channels:3,
    background:{r:250,g:250,b:250}}}).png().toBuffer();
  const actual=await provider.ocrImage(input,"png",{
    operation:"retry",model:"zai-org/GLM-OCR",primaryModel:"docling:ocr"});
  assert.equal(actual.model,"zai-org/GLM-OCR");
  assert.equal(actual.usage.credits_debited,"0.020000");
  assert.deepEqual(calls,["catalog:zai-org/GLM-OCR","estimate","extract:zai-org/GLM-OCR"]);
  await assert.rejects(provider.ocrImage(input,"png",{
    operation:"retry",model:"not-approved",primaryModel:"docling:ocr"}),
    e=>e.code==="SIE_OCR_RETRY_MODEL_NOT_APPROVED");
  assert.equal(calls.length,3);
  const blocked=createSIEProvider({client:{...client,getModel:async()=>({state:"failed",inputs:["image"]})},env});
  await assert.rejects(blocked.ocrImage(input,"png",{
    operation:"retry",model:"zai-org/GLM-OCR",primaryModel:"docling:ocr"}),
    /SIE_OCR_MODEL_NOT_AVAILABLE_FOR_IMAGE/);
  assert.equal(calls.length,3,"no inference dispatch when provisioned model unavailable");
});

test("source highlight ratios follow rotation and zoom, and reject bare boxes or forged provenance", () => {
  const doc={id:DOC,sha256:SHA};
  const g=geometry([120,80,220,170]);
  const a=sourceHighlightRect(g,doc,1,400,300);
  assert.deepEqual(a,{left:.3,top:80/300,width:.25,height:.3});
  assert.deepEqual(sourceHighlightRect(g,doc,1,400,300),
    sourceHighlightRect(g,doc,1,400,300));
  assert.equal(sourceHighlightRect({bbox:[120,80,220,170]},doc,1,400,300),null);
  assert.equal(sourceHighlightRect({...g,source_sha256:"b".repeat(64)},doc,1,400,300),null);
  assert.equal(sourceHighlightRect(g,doc,2,400,300),null);
  const rotated=sourceHighlightRect({...g,exif_orientation:6},doc,1,300,400);
  assert.equal(rotated.left,130/300);
  assert.equal(rotated.top,.3);
  const pdf=sourceHighlightRect({...g,pdf_raster_already_rotated:true,pdf_rotation_degrees:90},
    doc,1,800,600,{pdf:true,pdfRotation:90});
  assert.equal(pdf.left,.3);
  assert.equal(sourceHighlightRect(g,doc,1,800,600,{pdf:true,pdfRotation:90}),null);
});

let server,base,temp;
async function port() {
  const listener=net.createServer();listener.listen(0,"127.0.0.1");
  await once(listener,"listening");const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));return port;
}
async function post(route,data) {
  const response=await fetch(base+route,{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify(data)});
  return { status:response.status, body:await response.json() };
}
before(async()=>{
  temp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"claimsathi-phase56-integration-"));
  base="http://127.0.0.1:"+await port();
  const env={...process.env,AUTH_MODE:"local-demo",PORT:base.split(":").at(-1),DATA_DIR:temp};
  delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
  server=spawn(process.execPath,["server.js"],{cwd:PROJECT_ROOT,env,stdio:"ignore"});
  let ready=false;
  for(let i=0;i<100;i++){
    if(server.exitCode!==null)break;
    try{ready=(await fetch(base+"/api/health")).ok;if(ready)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,60));
  }
  assert.equal(ready,true);
});
after(()=>{server?.kill();fs.rmSync(temp,{recursive:true,force:true});});

async function prepareReview() {
  const created=await post("/api/claims",{locale:"en"});
  const text="ITEM | Ward | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00\nGRAND TOTAL 500.00";
  const uploaded=await post("/api/claims/"+created.body.id+"/documents",{
    name:"fictional-review.txt",kind:"hospital_bill",mime_type:"text/plain",
    data_base64:Buffer.from(text).toString("base64")});
  assert.equal(uploaded.status,201);
  return {claim:created.body,doc:uploaded.body,text};
}
function revisionBody(doc,decisions) {
  return {document_id:doc.id,decisions,
    expected_review_revision:doc.bill_review.review_revision,
    expected_source_sha256:doc.sha256,
    expected_extraction_revision:doc.bill_review.source_text_sha256};
}

test("parallel review updates are serialised and second stale write gets 409, never a silent overwrite", async()=>{
  const {claim,doc,text}=await prepareReview();
  const route="/api/claims/"+claim.id+"/bill-review";
  const item=doc.bill_review.items[0];
  const body=revisionBody(doc,[{item_id:item.id,action:"correct",
    description:"Ward A",total_rupees:"400.00"}]);
  const body2=revisionBody(doc,[{item_id:item.id,action:"correct",
    description:"Ward B",total_rupees:"450.00"}]);
  const responses=await Promise.all([post(route,body),post(route,body2)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const conflict=responses.find(r=>r.status===409);
  assert.equal(conflict.body.error.code,"BILL_REVIEW_REVISION_CONFLICT");
  const claimNow=await fetch(base+"/api/claims/"+claim.id).then(r=>r.json());
  const review=claimNow.documents.find(d=>d.id===doc.id).bill_review;
  assert.equal(review.review_revision,1);
  assert.equal(review.items[0].extracted.reported_total_paise,"50000");
  assert.ok(["40000","45000"].includes(review.items[0].claimant_review.values.reported_total_paise));
  assert.equal(claimNow.documents.find(d=>d.id===doc.id).text_content,text);
  const invalid=await post(route,{...revisionBody({...doc,bill_review:review},[
    {item_id:item.id,action:"correct",description:"X",total_rupees:"12.345"}])});
  assert.equal(invalid.status,422);
  const afterInvalid=await fetch(base+"/api/claims/"+claim.id).then(r=>r.json());
  assert.equal(afterInvalid.documents.find(d=>d.id===doc.id).bill_review.review_revision,1);
  const revised=await post(route,revisionBody({...doc,bill_review:review},[
    {item_id:item.id,action:"confirm"}]));
  assert.equal(revised.status,200);
  assert.equal(revised.body.bill_review.review_revision,2);
  assert.equal(revised.body.bill_review.items[0].claimant_review_history.length,1);
  assert.equal(revised.body.bill_review.items[0].extracted.reported_total_paise,"50000");
});

test("obsolete extraction revision and missing revision never mutate claimant decisions", async()=>{
  const {claim,doc}=await prepareReview();
  const route="/api/claims/"+claim.id+"/bill-review";
  const item=doc.bill_review.items[0];
  const missing=await post(route,{document_id:doc.id,decisions:[{item_id:item.id,action:"confirm"}]});
  assert.equal(missing.status,409);
  assert.equal(missing.body.error.code,"BILL_REVIEW_SOURCE_CONFLICT");
  const obsolete=await post(route,{...revisionBody(doc,[{item_id:item.id,action:"confirm"}]),
    expected_extraction_revision:"0".repeat(64)});
  assert.equal(obsolete.status,409);
  assert.equal(obsolete.body.error.code,"BILL_REVIEW_SOURCE_CONFLICT");
  const saved=await fetch(base+"/api/claims/"+claim.id).then(r=>r.json());
  const review=saved.documents.find(d=>d.id===doc.id).bill_review;
  assert.equal(review.items[0].claimant_review,null);
  assert.equal(review.review_revision,0);
});

test("in-flight initial re-OCR cannot revert a claimant correction from another session",
 {skip:process.env.CLAIMSATHI_OFFLINE==="1"},async () => {
  const tmp=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),"claimsathi-ocr-refresh-race-"));
  const localPort=await port(),localBase="http://127.0.0.1:"+localPort;
  const env={...process.env,PORT:String(localPort),DATA_DIR:tmp,AUTH_MODE:"local-demo"};
  delete env.SIE_API_KEY;delete env.SIE_BASE_URL;
  const child=spawn(process.execPath,["--require","./tests/test-ocr-phase56-provider-delay-stub.js","server.js"],
    {cwd:PROJECT_ROOT,env,stdio:"ignore"});
  const postLocal=async(route,data)=>{
    const response=await fetch(localBase+route,{method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify(data)});
    return {status:response.status,body:await response.json()};
  };
  try {
    let ready=false;
    for(let i=0;i<100;i++){
      try {ready=(await fetch(localBase+"/api/health")).ok;if(ready)break;}catch{}
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.equal(ready,true);
    const created=await postLocal("/api/claims",{locale:"en"});
    assert.equal(created.status,201);
    const original="ITEM | Ward | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00\nGRAND TOTAL 500.00";
    const uploaded=await postLocal(`/api/claims/${created.body.id}/documents`,{
      name:"fictional-race.txt",kind:"hospital_bill",mime_type:"text/plain",
      data_base64:Buffer.from(original).toString("base64")});
    assert.equal(uploaded.status,201);
    const doc=uploaded.body;
    const inFlight=postLocal(`/api/claims/${created.body.id}/sie-analyze`,{
      processing_consent:true,force_reprocess:true});
    await new Promise(resolve=>setTimeout(resolve,150));
    const correction=await postLocal(`/api/claims/${created.body.id}/bill-review`,
      revisionBody(doc,[{item_id:doc.bill_review.items[0].id,action:"correct",
        description:"Ward verified",total_rupees:"425.00"}]));
    assert.equal(correction.status,200);
    const slow=await inFlight;
    assert.equal(slow.status,409,"outdated processing snapshot must not overwrite a new reviewed value");
    assert.equal(slow.body.error.code,"OCR_REFRESH_REVIEW_CONFLICT");
    const latest=await fetch(localBase+`/api/claims/${created.body.id}`).then(r=>r.json());
    const saved=latest.documents.find(d=>d.id===doc.id);
    assert.equal(saved.bill_review.review_revision,1);
    assert.equal(saved.bill_review.items[0].claimant_review.values.reported_total_paise,"42500");
    assert.equal(saved.bill_review.items[0].extracted.reported_total_paise,"50000");
    assert.equal(saved.text_content,original);
  } finally {
    child.kill("SIGTERM");
    await new Promise(resolve=>setTimeout(resolve,150));
    fs.rmSync(tmp,{recursive:true,force:true});
  }
});
