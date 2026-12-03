#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/*
 * Reproducible, local-only sensitivity experiment on one generated
 * fictional A4 PDF. Tesseract (NOT hosted SIE) reads only temporary
 * rendered pages. The score is explicitly NOT medical OCR accuracy.
 */
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFile}=require("node:child_process");
const {promisify}=require("node:util");
const {PDFDocument}=require("pdf-lib");
const {rasterizePdfPages}=require("../src/phase5a-pdf-raster");
const run=promisify(execFile);
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const rows=Array.from({length:18},(_,i)=>({
 label:"ITEM"+String(i+1).padStart(2,"0"),
 amount:(211+i*137.25).toFixed(2),
}));
async function measure(){
 const document=await PDFDocument.create();
 // Make repeated local runs byte-identical; no creation-time or machine
 // identity differences are permitted in the synthetic source PDF.
 const frozenTime=new Date("2026-12-02T00:00:00.000Z");
 document.setCreationDate(frozenTime);
 document.setModificationDate(frozenTime);
 document.setProducer("ClaimSathi fictional OCR fixture");
 document.setCreator("ClaimSathi offline benchmark");
 document.setTitle("Fictional PDF raster sensitivity test");
 const page=document.addPage([595.28,841.89]);
 page.drawText("FICTIONAL HOSPITAL BILL - DEMO OCR RASTER QUALITY",{x:27,y:804,size:7});
 page.drawText("ITEM    SERVICE                                QTY   RATE             AMOUNT",
  {x:27,y:781,size:6});
 rows.forEach(({label,amount},i)=>page.drawText(
  label+"   SYNTHETIC MEDICAL TEST LINE "+String(i+1).padStart(2,"0")+
  "    1     "+amount+"       "+amount,
  {x:27,y:759-22*i,size:5.1}));
 const pdf=Buffer.from(await document.save());
 const temporary=await fs.mkdtemp(path.join(os.tmpdir(),"claimsathi-ocr-raster-"));
 try{
  const records=[];
  for(const profile of ["standard","detail"]){
   const raster=await rasterizePdfPages(pdf,{pages:[1],profile});
   const image=raster.images[0];
   const filename=path.join(temporary,profile+".png");
   await fs.writeFile(filename,image.bytes,{mode:0o600,flag:"wx"});
   const result=await run("tesseract",[filename,"stdout","-l","eng","--psm","6"],
    {timeout:45000,maxBuffer:1024*1024});
   const text=result.stdout;
   const exactItems=rows.filter(row=>new RegExp("\\b"+row.label+"\\b").test(text));
   const exactAmounts=rows.filter(row=>text.includes(row.amount));
   records.push({
    profile,approx_long_edge_pixels:image.raster_scale_to_px,
    width:image.raster_width_px,height:image.raster_height_px,
    image_sha256:image.sha256,
    exact_item_identifiers:exactItems.length,expected_items:rows.length,
    exact_amount_strings:exactAmounts.length,expected_amounts:rows.length
   });
  }
  return {status:"SYNTHETIC_LOCAL_TESSERACT_RASTER_SENSITIVITY",
   generated_pdf_sha256:sha(pdf),source:"ONE_GENERATED_FICTIONAL_A4_PDF",
   input_font_points:5.1,tesseract_language:"eng",
   records,hosted_sie_requests:0,patient_data_used:false,
   not_a_real_hospital_accuracy_benchmark:true,
   interpretation:"A higher raster resolution may preserve small vector glyphs. This test does not establish OCR accuracy on photographs, clinical bills, Hindi, or different layouts."};
 }finally{await fs.rm(temporary,{recursive:true,force:true});}
}
if(require.main===module)measure().then(r=>console.log(JSON.stringify(r,null,2)))
 .catch(e=>{console.error("SYNTHETIC_OCR_RASTER_BENCHMARK_FAILED",
  e.code==="ENOENT"?"TESSERACT_OR_POPPLER_NOT_INSTALLED":e.message.slice(0,140));process.exitCode=2;});
module.exports={measure,rows};
