// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {args,MODELS,priorDebits,buildCaseRecord}=require("../scripts/run-hackathon-sie-ocr-benchmark");

test("paired SIE benchmark requires explicit paid dispatch and output path",()=>{
  assert.throws(()=>args(["--max-usd","19","--out-dir","data/evals/hackathon-ocr-v1/sie-runs/run"]),
    /EXPLICIT_PAID_SIE_CONFIRMATION_REQUIRED/);
  assert.throws(()=>args(["--confirm-paid-sie","--max-usd","19"]),
    /EXPLICIT_OUTPUT_DIRECTORY_REQUIRED/);
});
test("operator dollar cap converts exactly to SIE credits and cannot exceed $19",()=>{
  assert.equal(args(["--confirm-paid-sie","--max-usd","19.00",
    "--out-dir","data/evals/hackathon-ocr-v1/sie-runs/run"]).cap,1900000000000n);
  assert.throws(()=>args(["--confirm-paid-sie","--max-usd","19.01",
    "--out-dir","data/evals/hackathon-ocr-v1/sie-runs/run"]),/MAX_USD_MUST_BE_BETWEEN_ZERO_AND_19/);
  assert.throws(()=>args(["--confirm-paid-sie","--max-usd","0",
    "--out-dir","data/evals/hackathon-ocr-v1/sie-runs/run"]),/MAX_USD_MUST_BE_BETWEEN_ZERO_AND_19/);
  assert.throws(()=>args(["--confirm-paid-sie","--max-usd","19.001",
    "--out-dir","data/evals/hackathon-ocr-v1/sie-runs/run"]),/EXPLICIT_MAX_USD_REQUIRED/);
});
test("paired SIE run pins the intended image OCR candidates",()=>{
  assert.deepEqual(MODELS,["zai-org/GLM-OCR","docling:ocr"]);
});
test("SIE runner emits the exact page_texts schema consumed by the paired scorer",()=>{
  const invoice={id:"invoice-test",stratum:"clean",physical_pages:1,
    source_pages:[{physical_page:1,sha256:"a".repeat(64)}]};
  const pages=[{physical_page:1,sha256:"a".repeat(64),text:"INVOICE TEXT"}];
  const row=buildCaseRecord(invoice,pages,12,"25.000000","25.000000",[]);
  assert.deepEqual(row.page_texts,pages);
  assert.equal(row.ocr_text,"INVOICE TEXT");
  assert.deepEqual(row.source_page_hashes,[{physical_page:1,sha256:"a".repeat(64)}]);
});
test("cumulative spend includes prior paid pages and fails closed on unsettled runs",()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sie-budget-"));
  try{
    const write=(name,progress)=>{
      const dir=path.join(root,name);fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir,"progress.json"),JSON.stringify(progress));
    };
    write("no-dispatch",{status:"STOPPED_NO_DISPATCH",completed:[],pending:null});
    write("partial",{status:"STOPPED_PARTIAL",completed:[{credits_debited:"25.000000"}],pending:null});
    assert.equal(priorDebits(root),25000000n);
    write("pending",{status:"STOPPED_PARTIAL",completed:[],pending:{model:"unknown"}});
    assert.throws(()=>priorDebits(root),/PRIOR_RUN_HAS_UNSETTLED_REQUEST/);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
