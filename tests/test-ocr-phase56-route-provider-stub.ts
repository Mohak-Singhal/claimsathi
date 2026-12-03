// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Deliberately fake provider for *in-process* end-to-end API acceptance.
// Never invokes external endpoints or submits patient data.
const fs = require("node:fs");
const crypto = require("node:crypto");
const sdkPath = require.resolve("../src/sie-provider");
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const primaryPages = [
  "SYNTHETIC PAGE ONE", "SYNTHETIC PAGE TWO",
  "SYNTHETIC PAGE THREE",
  "ITEM | Ward | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00"
];
const primary = primaryPages.join("\f");
const provider = {
  configured: true,
  models: { extraction: "synthetic-structured", embedding: "synthetic-embeddings", reranker: "synthetic-rerank" },
  status: async () => ({ ready: true, mode: "SYNTHETIC_PROVIDER_DOUBLE_ONLY" }),
  ocrPdf: async () => ({ text: primary, model: "synthetic-primary-pdf", latency_ms: 1,
    pages: primaryPages.map((text,i)=>({ text, markdown:text, physical_page:i+1 })) }),
  // The production pipeline performs page-aware PDF extraction. The stub
  // must exercise that interface, not the obsolete whole-document fallback.
  ocrPdfPages: async (_bytes, pageNumbers) => ({
    model: "synthetic-primary-pdf", latency_ms: 1,
    pages: pageNumbers.map(number => ({
      text: primaryPages[number - 1], markdown: primaryPages[number - 1],
      physical_page: number
    })),
    ocr_audit: { primary: { model: "synthetic-primary-pdf", text: primary } }
  }),
  ocrImage: async (bytes, format, request) => {
    if (request?.operation !== "retry" || request.model !== "synthetic-alternative-ocr")
      throw Object.assign(Error("UNEXPECTED_OCR_PROVIDER_REQUEST"), { code: "UNEXPECTED_OCR_PROVIDER_REQUEST" });
    const entry = { operation: request.operation, model: request.model,
      primary_model: request.primaryModel, format, sha256: hash(Buffer.from(bytes)),
      bytes: bytes.length, at: new Date().toISOString() };
    fs.appendFileSync(process.env.CLAIMSATHI_PHASE56_FAKE_SIE_LOG, JSON.stringify(entry)+"\n", {mode:0o600});
    await new Promise(resolve=>setTimeout(resolve,160));
    return { text: "GRAND TOTAL 500.00", markdown: "GRAND TOTAL 500.00",
      model:request.model, usage: { credits_debited: "0.000000", fake_only:true },
      quote:{ estimated_credits:"0.000000", simulated:true },
      pages: [{text:"GRAND TOTAL 500.00",physical_page:4}] };
  },
  extract: async () => ({data:null,model:"synthetic-no-structured-extraction",latency_ms:0,usage:null}),
  extractItemizedBill: async () => ({data:null}),
  embedAndRank: async () => ({candidates:[],scores:[]}),
  guard: async () => ({allowed:false,guard:{allowed:false},verdict:"unavailable"})
};
require.cache[sdkPath] = { id:sdkPath,filename:sdkPath,loaded:true,
  exports:{createSIEProvider:()=>provider} };
