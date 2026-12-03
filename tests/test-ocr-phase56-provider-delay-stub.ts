// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline nonbillable delayed SIE double. Only used by the cross-route
// optimistic concurrency integration test. Never contacts an external host.
const path=require.resolve("../src/sie-provider");
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const provider={
  configured:true, models:{extraction:"synthetic-ocr-race-test",embedding:"synthetic-embed",reranker:"synthetic-rerank"},
  status:async()=>({ready:true,mode:"synthetic-test-double"}),
  extract:async()=>{await sleep(650);return {data:null,model:"synthetic-delayed-model",latency_ms:650,usage:null};},
  ocrImage:async()=>({text:"",model:"synthetic-unused-ocr"}),
  ocrPdf:async()=>({text:"",model:"synthetic-unused-pdf"}),
  embedAndRank:async()=>({candidates:[],scores:[]}),
  guard:async()=>({allowed:false,guard:{allowed:false},status:"held"}),
};
require.cache[path]={id:path,filename:path,loaded:true,
  exports:{createSIEProvider:()=>provider}};
