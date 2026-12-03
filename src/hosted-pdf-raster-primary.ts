// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Explicit local-demo-only hosted OCR of PDF pages rasterized on the host.
// This is NOT an unquoted secondary pass: catalog and estimate every page
// first, enforce exact per-page and aggregate ceilings, then dispatch once per
// page with no fallback. Never synthesize a missing or unreadable page.
const crypto=require("node:crypto");
const {parseCredits,decimal}=require("./sie-budget-controller");
const {rasterizePdfPages}=require("./phase5a-pdf-raster");
const models=new Set([
 "docling:ocr","lightonai/LightOnOCR-2-1B","zai-org/GLM-OCR"
]);
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
function money(value,name,max){
 let amount;
 try{amount=parseCredits(value);}
 catch{throw Error(name+"_INVALID");}
 if(amount<=0n||amount>parseCredits(max))throw Error(name+"_INVALID");
 return amount;
}
function textOf(result){
 const text=result?.data?.text??result?.data?.markdown??
  result?.text??result?.entities?.[0]?.text;
 return typeof text==="string"?text.trim():"";
}
async function runHostedPDFRasterPrimary({
 pdfBytes,client,model,perPageMaxCredits,totalMaxCredits,
 rasterProfile="standard",rasterize=rasterizePdfPages,pages:targetPagesInput=null
}={}){
 if(!Buffer.isBuffer(pdfBytes)||pdfBytes.length<20||pdfBytes.length>20*1024*1024)
  throw Error("SIE_PDF_RASTER_SOURCE_INVALID");
 if(!models.has(model))throw Error("SIE_PDF_RASTER_MODEL_NOT_PINNED");
 if(!["standard","detail"].includes(rasterProfile))
  throw Error("SIE_PDF_RASTER_PROFILE_INVALID");
 const perPageMax=money(perPageMaxCredits,"SIE_PDF_RASTER_PAGE_CAP","250");
 const totalMax=money(totalMaxCredits,"SIE_PDF_RASTER_TOTAL_CAP","2000");
 if(!client||typeof client.getModel!=="function"||
    typeof client.estimate!=="function"||typeof client.extract!=="function")
  throw Error("SIE_PDF_RASTER_QUOTED_CLIENT_REQUIRED");
 const started=Date.now();
 const raster=await rasterize(pdfBytes,{profile:rasterProfile,pages:targetPagesInput});
 const targetPages=targetPagesInput===null?Array.from({length:raster?.page_count||0},(_,i)=>i+1):
  [...new Set(targetPagesInput)].sort((a,b)=>a-b);
 if(!Number.isInteger(raster?.page_count)||raster.page_count<1||
    raster.page_count>8||!targetPages.length||targetPages.some(n=>!Number.isInteger(n)||n<1||n>raster.page_count)||
    raster.images?.length!==targetPages.length)
  throw Error("SIE_PDF_RASTER_PAGE_COVERAGE_INVALID");
 const info=await client.getModel(model);
 if(info?.state!=="available"||!info.inputs?.includes("image"))
  throw Error("SIE_PDF_RASTER_MODEL_NOT_AVAILABLE");
 const options=model==="docling:ocr"?{labels:[]}:
   {labels:[],adapterOptions:{task:"<OCR>"}};
 const sourceHash=sha(pdfBytes),quotes=[],ordered=[];
 let total=0n;
 for(let n=0;n<raster.images.length;n++){
  const image=raster.images[n];
  if(!Buffer.isBuffer(image?.bytes)||image.bytes.length<32||
     image.bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||
     image.page!==targetPages[n]||image.sha256!==sha(image.bytes))
   throw Error("SIE_PDF_RASTER_PAGE_INTEGRITY_INVALID");
  const params={labels:[],...(options.adapterOptions?
   {options:options.adapterOptions}:{})};
  const quoted=await client.estimate("/v1/extract/"+encodeURIComponent(model),{
   items:[{images:[{data:image.bytes.toString("base64"),format:"png"}]}],
   params
  });
  let cost;
  try{cost=parseCredits(quoted?.estimated_credits_decimal??quoted?.estimated_credits);}
  catch{throw Error("SIE_PDF_RASTER_PAGE_QUOTE_UNAVAILABLE");}
  if(cost<1n||cost>perPageMax)
   throw Error("SIE_PDF_RASTER_PAGE_QUOTE_OVER_CAP");
  total+=cost;
  if(total>totalMax)throw Error("SIE_PDF_RASTER_TOTAL_QUOTE_OVER_CAP");
  ordered.push(image);
  quotes.push({physical_page:image.page,source_image_sha256:image.sha256,
   raster_profile:rasterProfile,
   raster_scale_to_px:image.raster_scale_to_px??null,
   raster_width_px:image.raster_width_px??null,
   raster_height_px:image.raster_height_px??null,
   estimated_credits:decimal(cost),
   rate_book_version:quoted.rate_book_version||null});
 }
 // All pages have a valid bounded preflight BEFORE the first inference call.
 const pages=[],receipts=[];
 const partialResult=()=>({model, pages:[...pages],usage:{page_receipts:[...receipts]},
  quote:{estimated_credits:decimal(total),max_credits:decimal(totalMax),pages:quotes},
  ocr_audit:{mode:"HOSTED_PDF_RASTER_PRIMARY_QUOTED",source_pdf_sha256:sourceHash,
   raster_profile:rasterProfile,all_pages_quoted_before_dispatch:true,
   partial_page_outputs:true,quotes:[...quotes],receipts:[...receipts]}});
 for(let i=0;i<ordered.length;i++){
  const image=ordered[i];
  let response;
  try{response=await client.extract(model,{images:[new Uint8Array(image.bytes)]},options);}
  catch{
   const err=Error("SIE_PDF_RASTER_PAGE_OCR_FAILED");
   err.code="SIE_PDF_RASTER_PAGE_OCR_FAILED";
   err.pages_dispatched=i+1;
   err.partial_result=partialResult();
   throw err;
  }
  const text=textOf(response);
  if(!text){
   const err=Error("SIE_PDF_RASTER_EMPTY_PAGE_HOLD");
   err.code="SIE_PDF_RASTER_EMPTY_PAGE_HOLD";
   err.pages_dispatched=i+1;err.partial_result=partialResult();throw err;
  }
  pages.push({text,markdown:text,blocks:[],physical_page:image.page,
   raster_sha256:image.sha256,raster_profile:image.raster_profile||rasterProfile,
   raster_width_px:image.raster_width_px??null,raster_height_px:image.raster_height_px??null,
   pdf_rotation_degrees:image.pdf_rotation_degrees??null,
   confidence:null,source_width:null,source_height:null});
  const req=response?.request||{},usage=req.usage||response?.usage||{};
  receipts.push({
   physical_page:image.page,source_image_sha256:image.sha256,
   model,request_id:req.id||null,
   credits_debited:req.creditsDebitedDecimal??usage.creditsChargedDecimal??null
  });
 }
 return {
  model,text:pages.map(p=>p.text).join("\f"),markdown:pages.map(p=>p.markdown).join("\f"),
  pages,latency_ms:Date.now()-started,
  quote:{estimated_credits:decimal(total),max_credits:decimal(totalMax),
   pages:quotes},
  usage:{page_receipts:receipts},
  ocr_audit:{mode:"HOSTED_PDF_RASTER_PRIMARY_QUOTED",source_pdf_sha256:sourceHash,
   raster_profile:rasterProfile,
   original_pdf_unchanged:true,all_pages_quoted_before_dispatch:true,
   all_pages_extracted:true,requires_human_review:true,quotes,receipts},
  requires_source_review:true
 };
}
module.exports={runHostedPDFRasterPrimary,money,models};
