// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {PDFDocument}=require("pdf-lib");
const {runHostedPDFRasterPrimary}=require("../src/hosted-pdf-raster-primary");
const {createSIEProvider}=require("../src/sie-provider");
const {createSIEBudgetController,withSIEScope}=require("../src/sie-budget-controller");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
const fakePng=(suffix)=>{
 const b=Buffer.alloc(48,suffix);
 Buffer.from("89504e470d0a1a0a","hex").copy(b);return b;
};
function setup({credit="25.000000",failAt=-1}={}){
 const calls=[],images=[fakePng(1),fakePng(2)];
 const raster={page_count:2,images:images.map((bytes,i)=>({
  page:i+1,bytes,sha256:hash(bytes)
 }))};
 const client={
  calls,
  async getModel(model){calls.push(["catalog",model]);return {state:"available",inputs:["image"]};},
  async estimate(endpoint){
   calls.push(["quote",endpoint]);return {estimated_credits_decimal:credit,rate_book_version:"synthetic-rate"};
  },
  async extract(model,input,opts){
   calls.push(["extract",model,opts,input.images[0].length]);
   if(calls.filter(x=>x[0]==="extract").length===failAt)throw Error("stub offline");
   const n=calls.filter(x=>x[0]==="extract").length;
   return {data:{text:"Synthetic page "+n},request:{id:"synthetic-request-"+n,
    creditsDebitedDecimal:credit}};
  }
 };
 return {client,rasterize:async()=>raster,images};
}
const source=Buffer.from("%PDF-1.7\n% fictional-only");
const opts={pdfBytes:source,model:"zai-org/GLM-OCR",
 perPageMaxCredits:"200",totalMaxCredits:"200"};
test("quotes all PDF pages before any hosted-image dispatch and preserves physical page receipts",async()=>{
 const {client,rasterize,images}=setup();
 const r=await runHostedPDFRasterPrimary({...opts,client,rasterize});
 assert.equal(r.text,"Synthetic page 1\fSynthetic page 2");
 assert.equal(r.pages.length,2);
 assert.deepEqual(r.pages.map(p=>p.physical_page),[1,2]);
 assert.equal(r.quote.estimated_credits,"50.000000");
 assert.deepEqual(client.calls.map(x=>x[0]),["catalog","quote","quote","extract","extract"]);
 assert.deepEqual(r.ocr_audit.quotes.map(x=>x.source_image_sha256),images.map(hash));
 assert.equal(r.ocr_audit.source_pdf_sha256,hash(source));
 assert.equal(r.requires_source_review,true);
 assert.equal(r.ocr_audit.all_pages_quoted_before_dispatch,true);
 assert.deepEqual(r.usage.page_receipts.map(x=>x.request_id),
  ["synthetic-request-1","synthetic-request-2"]);
});
test("aggregate or per-page overspend blocks before first hosted OCR dispatch",async()=>{
 for(const [credit,cap,pattern] of [
  ["101.000000","200",/SIE_PDF_RASTER_TOTAL_QUOTE_OVER_CAP/],
  ["201.000000","1000",/SIE_PDF_RASTER_PAGE_QUOTE_OVER_CAP/]]){
  const {client,rasterize}=setup({credit});
  await assert.rejects(runHostedPDFRasterPrimary({...opts,client,rasterize,
    totalMaxCredits:cap}),pattern);
  assert.equal(client.calls.filter(x=>x[0]==="extract").length,0);
 }
});
test("bad pages, unquoted caps and unpinned model never dispatch",async()=>{
 for(const over of [
  {totalMaxCredits:undefined},
  {model:"random/unapproved-model"},
  {perPageMaxCredits:"-1"}
 ]){
  const {client,rasterize}=setup();
  await assert.rejects(runHostedPDFRasterPrimary({...opts,client,rasterize,...over}));
  assert.equal(client.calls.filter(x=>x[0]==="extract").length,0);
 }
 const {client,rasterize}=setup();
 await assert.rejects(runHostedPDFRasterPrimary({...opts,client,
  rasterize:async()=>({...await rasterize(),page_count:3})}),
 /SIE_PDF_RASTER_PAGE_COVERAGE_INVALID/);
 assert.equal(client.calls.length,0);
});
test("page inference failure is a hard hold without retrying or claiming complete OCR",async()=>{
 const {client,rasterize}=setup({failAt:2});
 const error=await runHostedPDFRasterPrimary({...opts,client,rasterize}).catch(e=>e);
 assert.equal(error.code,"SIE_PDF_RASTER_PAGE_OCR_FAILED");
 assert.equal(error.pages_dispatched,2);
 assert.equal(error.partial_result.pages.length,1);
 assert.equal(error.partial_result.pages[0].physical_page,1);
 assert.equal(client.calls.filter(x=>x[0]==="extract").length,2);
});
test("provider opt-in locally rasterizes valid fictional PDF and uses quoted image adapter",async()=>{
 const pdf=await PDFDocument.create();
 pdf.addPage([300,420]).drawText("SYNTHETIC BILL ONLY",{x:30,y:200,size:13});
 const bytes=Buffer.from(await pdf.save());
 const {client}=setup();
 const provider=createSIEProvider({client,env:{
  SIE_BASE_URL:"https://api.superlinked.com",SIE_API_KEY:"unit-test-only-key",
  SIE_OCR_PDF_RASTER_PRIMARY:"1",SIE_OCR_PDF_PAGE_IMAGE_MODEL:"zai-org/GLM-OCR",
  SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS:"100",
  SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"100"
 }});
 const result=await provider.ocrPdf(bytes);
 assert.equal(result.pages.length,1);
 assert.equal(result.quote.estimated_credits,"25.000000");
 assert.equal(result.ocr_audit.mode,"HOSTED_PDF_RASTER_PRIMARY_QUOTED");
 assert.deepEqual(client.calls.map(x=>x[0]),["catalog","quote","extract"]);
});
test("mixed-page provider quotes only targeted GLM-OCR pages and refuses unpinned models",async()=>{
 const pdf=await PDFDocument.create();
 pdf.addPage([300,420]).drawText("Born digital page 1",{x:25,y:200,size:13});
 pdf.addPage([300,420]);
 const bytes=Buffer.from(await pdf.save()),calls=[];
 const client={
  async getModel(model){calls.push(["catalog",model]);return {state:"available",inputs:["image"]};},
  async estimate(){calls.push(["quote"]);return {estimated_credits_decimal:"12.5",rate_book_version:"mock-rate-book"};},
  async extract(model){calls.push(["extract",model]);return {data:{text:"Scanned page evidence"},request:{id:"mock-mixed-page",creditsDebitedDecimal:"12.5"}};}
 };
 const env={SIE_BASE_URL:"https://api.superlinked.com",
  SIE_API_KEY:"unit-test-only-key",SIE_OCR_PDF_PAGE_IMAGE_MODEL:"zai-org/GLM-OCR",
  SIE_OCR_IMAGE_MODEL:"zai-org/GLM-OCR",
  SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"50",
  SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS:"50",
  CLAIMSATHI_DEMO_LIVE_AUTHORIZED:"1",CLAIMSATHI_DEMO_APPROVAL_REFERENCE:"test/operator-approved",
  CLAIMSATHI_DEMO_MAX_CREDITS:"50"};
 const denied=createSIEProvider({client,env:{...env,CLAIMSATHI_DEMO_LIVE_AUTHORIZED:"0"}});
 await assert.rejects(denied.ocrPdfPages(bytes,[2]),e=>e.code==="SIE_PDF_PAGE_OPERATOR_AUTHORIZATION_REQUIRED");
 assert.equal(calls.length,0);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-mixed-pdf-budget-"));
 try{
  const budgetController=createSIEBudgetController({directory:path.join(dir,"ledger"),
   auditKey:Buffer.alloc(32,0x47),limits:{call:"50",user:"50",tenant:"50",global:"50"}});
  const provider=createSIEProvider({client,env,budgetController});
  const output=await withSIEScope({user_id:"test-operator",tenant_id:"synthetic"},
   ()=>provider.ocrPdfPages(bytes,[2]));
  assert.equal(output.pages.length,1);
  assert.equal(output.pages[0].physical_page,2);
  assert.equal(output.pages[0].raster_sha256.length,64);
  assert.equal(output.quote.estimated_credits,"12.500000");
  assert.deepEqual(calls.map(x=>x[0]),["catalog","quote","quote","extract"]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 let dispatched=0;
 const unsafe=createSIEProvider({client:{async getModel(){dispatched++;},
  async estimate(){dispatched++;},async extract(){dispatched++;}},env:{...env,
  SIE_OCR_PDF_PAGE_IMAGE_MODEL:"docling:ocr"},budgetController:{}});
 await assert.rejects(unsafe.ocrPdfPages(bytes,[2]),e=>e.code==="SIE_PDF_PAGE_MODEL_NOT_APPROVED");
 assert.equal(dispatched,0);
});
