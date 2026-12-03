// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline deterministic test double ONLY. Not an OCR accuracy source.
const providerPath=require.resolve("../src/sie-provider");
const text="ITEM | Ward bed | qty=2 | unit=1000.00 | discount=0.00 | tax=100.00 | total=2100.00\nITEM | Lab test | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00\nGRAND TOTAL 2600.00";
const provider={
  configured:true,
  models:{extraction:"synthetic-schema-unavailable"},
  status:async()=>({ready:true,mode:"synthetic-test-double"}),
  ocrPdf:async()=>({text,model:"synthetic-pdf-ocr-test-double",latency_ms:3,
    ocr_audit:{primary:{model:"synthetic-pdf-ocr-test-double",text},selection:{selected:"primary",review_required:true}}}),
  // Use the same page-aware contract as the production PDF pipeline.
  ocrPdfPages:async(_bytes,pageNumbers)=>({
    model:"synthetic-pdf-ocr-test-double",latency_ms:3,
    pages:pageNumbers.map(number=>({text,markdown:text,physical_page:number})),
    ocr_audit:{primary:{model:"synthetic-pdf-ocr-test-double",text},
      selection:{selected:"primary",review_required:true}}
  }),
  ocrImage:async()=>({text,model:"synthetic-image-ocr-test-double",latency_ms:3}),
  extract:async()=>{throw Object.assign(Error("Intentional synthetic structured extractor failure"),{name:"SyntheticExtractionUnavailable"})},
  embedAndRank:async()=>({candidates:[],scores:[]}),
  guard:async()=>({allowed:true,verdict:"safe"}),
};
require.cache[providerPath]={id:providerPath,filename:providerPath,loaded:true,exports:{createSIEProvider:()=>provider}};
