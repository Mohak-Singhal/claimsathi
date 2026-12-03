// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test }=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const {PDFDocument,degrees}=require("pdf-lib");
const sharp=require("sharp");
const {parseInvoiceTotalLine}=require("../src/ocr-normalization");
const {tokenizeLayout}=require("../src/ocr-layout");
const {verifyLayoutBill}=require("../src/ocr-verification");
const {rasterizePdfPages,rasterScaleTo,RASTER_PROFILES}=require("../src/phase5a-pdf-raster");
const {runHostedPDFRasterPrimary}=require("../src/hosted-pdf-raster-primary");
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const doc=text=>({id:"fictional-hindi-invoice",sha256:"c".repeat(64),mime_type:"image/png",
 pages:[{page_number:1,physical_page:1,markdown:text,text}]});

test("Devanagari invoice total aliases are an explicit human-review suggestion, never a translated value",()=>{
 for(const [raw,meaning] of [
  ["कुल योग ₹२,४५०.००","GRAND TOTAL"],
  ["कुल राशि ₹२,४५०.००","TOTAL AMOUNT"],
  ["देय राशि ₹२,०००.००","AMOUNT PAYABLE"],
  ["कुल बिल २,४५०.००","BILL TOTAL"],
  ["शुद्ध राशि २,०००.००","NET AMOUNT"],
 ]){
  const parsed=parseInvoiceTotalLine(raw);
  assert.equal(parsed?.normalized_label,meaning,raw);
  assert.equal(parsed?.suggested_only,true,raw);
  assert.equal(parsed.raw_amount,raw.split(" ").at(-1));
  assert.equal(parsed.source_quote,raw);
  assert.equal(parsed.normalization_method,"KNOWN_LABEL_ALIAS");
 }
 for(const untrusted of ["बीमा मंज़ूर ₹९९९.००","अनुमानित लाभ ₹२,०००",
   "कुल योग ₹२,४५O.००", "कुल योग ₹99999999999999999999999"])
  assert.equal(parseInvoiceTotalLine(untrusted),null,"Unknown/ambiguous label or invalid digit must not become a bill total");
});
test("Markdown Hindi billing columns, Devanagari digits and source quotes survive structured parsing",()=>{
 const source=[
 "| विवरण | मात्रा | दर | छूट | कर | राशि |",
 "|---|---|---|---|---|---|",
 "| बिस्तर शुल्क | २ | १,०००.०० | ०.०० | ०.०० | २,०००.०० |",
 "| रक्त जांच | १ | ४५०.०० | ०.०० | ०.०० | ४५०.०० |",
 "| कुल योग | | | | | २,४५०.०० |",
 ].join("\n");
 const parsed=tokenizeLayout(doc(source));
 const rows=parsed.records.filter(x=>x.kind==="table_item");
 assert.equal(rows.length,2);
 assert.deepEqual(rows.map(x=>x.values.quantity),["२","१"]);
 assert.deepEqual(rows.map(x=>x.values.total),["२,०००.००","४५०.००"]);
 assert.equal(rows[0].source.quote,"| बिस्तर शुल्क | २ | १,०००.०० | ०.०० | ०.०० | २,०००.०० |");
 assert.equal(rows[0].source.page,1);
 const total=parsed.records.find(x=>x.kind==="total");
 assert.equal(total.total.normalized_label,"GRAND TOTAL");
 assert.equal(total.total.raw_amount,"२,४५०.००");
 assert.equal(total.total.suggested_only,true);
 const reviewed=verifyLayoutBill(doc(source));
 assert.equal(reviewed.line_items.length,2);
 assert.deepEqual(reviewed.line_items.map(x=>x.reported_total_paise),["200000","45000"]);
 assert.equal(reviewed.grand_total.amount_paise,"245000");
 assert.ok(reviewed.line_items.every(x=>x.review_required && !x.human_confirmed));
 assert.equal(reviewed.verification.arithmetic_status,"INSUFFICIENT_INFORMATION",
  "A mathematically consistent Hindi OCR bill must still require original-image review");
});
test("Hindi table headers also work in untrusted HTML while malicious markup remains held",()=>{
 const safe='<table><tr><th>सेवा विवरण</th><th>मात्रा</th><th>दर</th><th>राशि</th></tr>'+
  '<tr><td>बिस्तर</td><td>१</td><td>५००.००</td><td>५००.००</td></tr>'+
  '<tr><td>कुल योग</td><td></td><td></td><td>५००.००</td></tr></table>';
 const parsed=tokenizeLayout(doc(safe));
 assert.equal(parsed.records.filter(x=>x.kind==="table_item").length,1);
 assert.equal(parsed.records.filter(x=>x.kind==="total").length,1);
 assert.ok(parsed.records.find(x=>x.kind==="table_item").source.quote.includes("बिस्तर"));
 const unsafe=tokenizeLayout(doc('<table><tr><td><script>send secrets</script></td></tr></table>'));
 assert.ok(unsafe.errors.includes("UNSAFE_HTML_TABLE_CONTENT"));
 assert.equal(unsafe.records.filter(x=>x.kind==="table_item").length,0);
});
test("detail page raster raises effective glyph resolution without exceeding 8 million decoded pixels",async()=>{
 const pdf=await PDFDocument.create();
 const page=pdf.addPage([595.28,841.89]);
 page.drawText("FICTIONAL SMALL PRINT HOSPITAL BILL REF 123A",{
  x:24,y:800,size:5.5
 });
 page.drawText("WARD | 1 | 250.00 | 250.00",{x:24,y:782,size:6});
 const bytes=Buffer.from(await pdf.save()),origin=sha(bytes);
 assert.equal(RASTER_PROFILES.standard.long_edge_px,1600);
 assert.equal(RASTER_PROFILES.detail.long_edge_px,3200);
 const standard=await rasterizePdfPages(bytes,{pages:[1]});
 const detail=await rasterizePdfPages(bytes,{pages:[1],profile:"detail"});
 assert.equal(standard.page_count,1);assert.equal(detail.page_count,1);
 const a=standard.images[0],b=detail.images[0];
 assert.equal(a.page,1);assert.equal(b.page,1);
 assert.equal(a.raster_profile,"standard");assert.equal(b.raster_profile,"detail");
 assert.ok(b.raster_height_px>=a.raster_height_px*1.8,
  "Small vector glyphs should be rasterized at nearly twice the pixel density");
 assert.ok(b.raster_width_px*b.raster_height_px<=8_000_000);
 assert.equal(a.sha256,sha(a.bytes));assert.equal(b.sha256,sha(b.bytes));
 assert.equal(sha(bytes),origin,"The original PDF must never be modified");
 assert.notEqual(a.sha256,b.sha256);
 assert.equal((await sharp(b.bytes).metadata()).height,b.raster_height_px);
 assert.equal(b.raster_scale_to_px,3200);
 assert.ok(b.raster_height_px/b.raster_width_px>1.3);
});
test("PDF raster rejects unapproved profile and caps square/rotated sheets before rendering",async()=>{
 const pdf=await PDFDocument.create();
 const first=pdf.addPage([612,612]),second=pdf.addPage([400,600]);
 second.setRotation(degrees(90));
 const square=rasterScaleTo(first,"detail");
 assert.ok(square<=2830);
 assert.ok(square*square<=8_000_000);
 assert.equal(rasterScaleTo(second,"standard"),1600);
 assert.ok(rasterScaleTo(second,"detail")<=3200);
 const bytes=Buffer.from(await pdf.save());
 await assert.rejects(rasterizePdfPages(bytes,{profile:"ultra" }),
  /PDF_RASTER_PROFILE_UNSUPPORTED/);
 const selected=await rasterizePdfPages(bytes,{pages:[2,2],profile:"detail"});
 assert.deepEqual(selected.images.map(p=>p.physical_page),[2]);
 assert.equal(selected.images[0].pdf_rotation_degrees,90);
 assert.ok(selected.images[0].raster_width_px*selected.images[0].raster_height_px<=8_000_000);
});
test("high-detail quoted primary preserves all-page preflight and source-provenance receipts",async()=>{
 const pdf=await PDFDocument.create();
 pdf.addPage([350,500]).drawText("SYNTHETIC HOSTED GATE TEST",{x:24,y:250,size:10});
 const bytes=Buffer.from(await pdf.save());
 const callTypes=[];
 const mock={
  async getModel(){callTypes.push("catalog");return {state:"available",inputs:["image"]};},
  async estimate(){callTypes.push("quote");return {estimated_credits_decimal:"25.000000",rate_book_version:"fictional"};},
  async extract(){callTypes.push("extract");return {data:{text:"SYNTHETIC FICTIONAL BILL REVIEW"},
    request:{id:"fake-offline",creditsDebitedDecimal:"25.000000"}};}
 };
 const result=await runHostedPDFRasterPrimary({pdfBytes:bytes,client:mock,
  model:"zai-org/GLM-OCR",rasterProfile:"detail",
  perPageMaxCredits:"25",totalMaxCredits:"25"});
 assert.deepEqual(callTypes,["catalog","quote","extract"]);
 assert.equal(result.ocr_audit.raster_profile,"detail");
 assert.equal(result.ocr_audit.quotes[0].raster_profile,"detail");
 assert.equal(result.ocr_audit.quotes[0].raster_scale_to_px,3200);
 assert.equal(result.ocr_audit.source_pdf_sha256,sha(bytes));
 assert.equal(result.requires_source_review,true);
 const noDispatch=[];
 await assert.rejects(runHostedPDFRasterPrimary({pdfBytes:bytes,client:{
  ...mock,
  async estimate(){noDispatch.push("quote");return {estimated_credits_decimal:"30"};},
  async extract(){noDispatch.push("extract");throw Error("MUST_NOT_BE_CALLED");}
 },model:"zai-org/GLM-OCR",rasterProfile:"detail",
 perPageMaxCredits:"25",totalMaxCredits:"25"}),/SIE_PDF_RASTER_PAGE_QUOTE_OVER_CAP/);
 assert.deepEqual(noDispatch,["quote"]);
});

test("independent selective PDF page retry records high-detail provenance without replacing primary OCR",async()=>{
 const {analyzeRetryNeed,executeRetryPlan,defaultBudget}=require("../src/ocr-retry");
 const pdf=await PDFDocument.create();
 pdf.addPage([595.28,841.89]).drawText("FICTIONAL WARD LINE 250.00",{x:25,y:810,size:6});
 const bytes=Buffer.from(await pdf.save()),originalHash=sha(bytes);
 const document={id:"11111111-1111-4111-8111-111111111111",sha256:originalHash,
  mime_type:"application/pdf",page_count:1,
  pages:[{page_number:1,physical_page:1,text:"WARD 250.00"}]};
 const proposal={grand_total:null,totals:[],
  line_items:[{description:"WARD",reported_total_paise:"25000"}],
  unresolved_rows:[],verification:{errors:[]}};
 const plan=analyzeRetryNeed({document,proposal,providerReady:true,
  budget:defaultBudget({})});
 assert.equal(plan.preferred_strategy,"ALTERNATIVE_PAGE_OCR");
 let paidRequests=0;
 const run=await executeRetryPlan({plan,document,sourceBuffer:bytes,
  primaryModel:"fictional-primary",retryModel:"fictional-independent",
  adapters:{
   rasterizePdf:async(source,options)=>{
    assert.deepEqual(options.pages,[1],"Only the original source-linked page is rasterized");
    return rasterizePdfPages(source,{...options,profile:"detail"});
   },
   ocrImage:async(img,format,request)=>{
    paidRequests++;
    assert.equal(format,"png");
    assert.equal(request.model,"fictional-independent");
    assert.ok((await sharp(img).metadata()).height>=3000);
    return {text:"GRAND TOTAL 250.00",model:request.model,
     usage:{fake_offline_only:true,credits_debited:"0.000000"}};
   }
  }
 });
 assert.equal(paidRequests,1);
 assert.equal(run.attempted,true);
 assert.equal(run.candidates.length,1);
 assert.equal(run.candidates[0].raster_profile,"detail");
 assert.equal(run.candidates[0].raster_scale_to_px,3200);
 assert.equal(run.candidates[0].source_sha256,originalHash);
 assert.equal(run.candidates[0].primary_model,"fictional-primary");
 assert.equal(run.candidates[0].verification_status,"EXTRACTED_UNVERIFIED");
 assert.equal(run.attempts[0].raster_height_px,3200);
 assert.equal(sha(bytes),originalHash);
 assert.equal(run.human_review_required,true);
});
