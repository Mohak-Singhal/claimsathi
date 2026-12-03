// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Paid, estimate-first paired SIE OCR run on the fixed fictional benchmark.
// No inference is dispatched until every page/model quote is known and the
// aggregate fits the explicit operator cap.
const fs=require("node:fs");
const path=require("node:path");
const {SIEClient}=require("@superlinked/sie-sdk");
const {createSIEProvider}=require("../src/sie-provider");
const {readSIECredential}=require("../src/sie-credential");
const {BASE,sha}=require("./build-hackathon-ocr-benchmark");
const {quote,micro,credits}=require("./evaluate-ocr-phase5-hosted");
const {scoreImportedRun,compareImportedRuns}=require("./evaluate-hackathon-ocr-benchmark");

const ROOT=path.resolve(__dirname,"..");
const OFFICIAL="https://api.superlinked.com";
const MODELS=["zai-org/GLM-OCR","docling:ocr"];
const USD_PER_CREDIT_MICRO=100000n;
const MAX_OPERATOR_USD_CENTS=1900n;
let currentStage="startup",activeProgress=null,activeProgressPath=null;
const readJson=file=>JSON.parse(fs.readFileSync(file,"utf8"));
function args(argv){
  const parsed={};
  for(let i=0;i<argv.length;i++){
    if(argv[i]==="--max-usd")parsed.maxUsd=argv[++i];
    else if(argv[i]==="--out-dir")parsed.outDir=argv[++i];
    else if(argv[i]==="--confirm-paid-sie")parsed.confirm=true;
    else throw Error("UNKNOWN_ARGUMENT");
  }
  if(!parsed.confirm)throw Error("EXPLICIT_PAID_SIE_CONFIRMATION_REQUIRED");
  if(parsed.maxUsd==null||!/^\d+(?:\.\d{1,2})?$/.test(parsed.maxUsd))
    throw Error("EXPLICIT_MAX_USD_REQUIRED");
  const [whole,fraction=""]=parsed.maxUsd.split(".");
  const cents=BigInt(whole)*100n+BigInt((fraction+"00").slice(0,2));
  if(cents<1n||cents>MAX_OPERATOR_USD_CENTS)throw Error("MAX_USD_MUST_BE_BETWEEN_ZERO_AND_19");
  const cap=cents*1000n*1000000n;
  if(!parsed.outDir)throw Error("EXPLICIT_OUTPUT_DIRECTORY_REQUIRED");
  return {...parsed,cap,capUsdCents:cents};
}
function usdFromCreditMicro(value){
  const micros=value/USD_PER_CREDIT_MICRO;
  return (micros/1000000n).toString()+"."+(micros%1000000n).toString().padStart(6,"0");
}
function addCredits(a,b){return a+b;}
function pageBytes(invoice,page){
  const file=path.resolve(BASE,"inputs",page.file);
  if(!file.startsWith(path.resolve(BASE,"inputs")+path.sep)||fs.realpathSync(file)!==file)
    throw Error("UNSAFE_BENCHMARK_INPUT_PATH");
  const bytes=fs.readFileSync(file);
  if(sha(bytes)!==page.sha256)throw Error("BENCHMARK_PAGE_HASH_MISMATCH:"+invoice.id);
  return bytes;
}
function buildCaseRecord(invoice,pageTexts,latencyMs,quoted,debit,pageReceipts){
  return {invoice_id:invoice.id,stratum:invoice.stratum,physical_pages:invoice.physical_pages,
    source_page_hashes:invoice.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256})),
    page_texts:pageTexts,ocr_text:pageTexts.map(p=>p.text).join("\n"),latency_ms:latencyMs,
    credits_quoted:quoted,credits_debited:debit,page_receipts:pageReceipts};
}
function priorDebits(runsDir){
  if(!fs.existsSync(runsDir))return 0n;
  let total=0n;
  for(const name of fs.readdirSync(runsDir)){
    const file=path.join(runsDir,name,"progress.json");
    if(!fs.existsSync(file))continue;
    const p=readJson(file);
    if(p.status==="STOPPED_NO_DISPATCH"){
      if((p.completed||[]).length||p.pending)throw Error("NO_DISPATCH_RECONCILIATION_INVALID");
      continue;
    }
    if(p.pending)throw Error("PRIOR_RUN_HAS_UNSETTLED_REQUEST");
    for(const item of p.completed||[]){
      if(item.credits_debited==null){
        if(item.credits_quoted==="0.000000")continue;
        throw Error("PRIOR_RUN_DEBIT_UNKNOWN");
      }
      total+=micro(item.credits_debited);
    }
  }
  return total;
}
function saveJson(file,data){
  const temp=file+".tmp";
  fs.writeFileSync(temp,JSON.stringify(data,null,2)+"\n",{mode:0o600,flag:"w"});
  fs.renameSync(temp,file);
}
function outputText(result){
  const direct=result?.markdown??result?.text;
  return typeof direct==="string"?direct:String(direct??"");
}
async function main(argv=process.argv.slice(2)){
  currentStage="parse-authorization";
  const opt=args(argv);
  currentStage="validate-synthetic-benchmark";
  const manifest=readJson(path.join(BASE,"manifest.json"));
  if(manifest.synthetic_only!==true||manifest.independently_annotated!==false||
      manifest.invoices?.length!==40)throw Error("SYNTHETIC_BENCHMARK_MANIFEST_INVALID");
  const datasetSha=sha(fs.readFileSync(path.join(BASE,"manifest.json")));
  const localRun=readJson(path.join(BASE,"local-tesseract-results.json"));
  if(localRun.dataset_sha256!==datasetSha)throw Error("LOCAL_BASELINE_DATASET_MISMATCH");
  const outDir=path.resolve(ROOT,opt.outDir);
  if(!outDir.startsWith(path.resolve(BASE,"sie-runs")+path.sep))
    throw Error("OUTPUT_MUST_STAY_IN_BENCHMARK_SIE_RUNS");
  if(fs.existsSync(outDir))throw Error("OUTPUT_DIRECTORY_ALREADY_EXISTS");
  const runsDir=path.resolve(BASE,"sie-runs");
  const priorSpent=priorDebits(runsDir);
  const availableBudget=opt.cap-priorSpent;
  if(availableBudget<1n)throw Error("OPERATOR_CAP_ALREADY_CONSUMED");

  // Load the existing ignored development credential without ever printing it.
  currentStage="load-credential";
  if(!process.env.SIE_API_KEY&&!process.env.SIE_API_KEY_FILE){
    const localEnv=path.join(ROOT,".env.local");
    if(fs.existsSync(localEnv)&&process.loadEnvFile)process.loadEnvFile(localEnv);
  }
  if((process.env.SIE_BASE_URL||OFFICIAL)!==OFFICIAL)
    throw Error("OFFICIAL_SIE_ENDPOINT_REQUIRED");
  const apiKey=readSIECredential(process.env);
  if(!apiKey)throw Error("SIE_CREDENTIAL_NOT_CONFIGURED");
  const client=new SIEClient(OFFICIAL,{apiKey,remote:"forbid",waitForCapacity:false,
    provisionTimeout:1000,timeoutMs:90000});
  const estimates=[];
  try{
    currentStage="quote-all-model-page-pairs";
    // Price and capability check the full paired run before any inference.
    for(const model of MODELS)for(const invoice of manifest.invoices)
      for(const page of invoice.source_pages){
        const image=pageBytes(invoice,page);
        const result=await quote(client,model,image,"image/png");
        estimates.push({model,invoice_id:invoice.id,physical_page:page.physical_page,
          sha256:page.sha256,credits:result.estimated_credits,
          rate_book_version:result.rate_book_version,model_revision:result.model.revision});
      }
    const total=estimates.reduce((n,x)=>addCredits(n,micro(x.credits)),0n);
    const modelTotals=Object.fromEntries(MODELS.map(model=>[model,
      credits(estimates.filter(x=>x.model===model).reduce((n,x)=>n+micro(x.credits),0n))]));
    process.stdout.write(JSON.stringify({status:total>availableBudget?"QUOTES_EXCEED_OPERATOR_CAP":"ALL_QUOTES_WITHIN_CAP",models:MODELS,
      pages_per_model:estimates.length/MODELS.length,total_page_quotes:estimates.length,
      model_estimated_credits:modelTotals,aggregate_estimated_credits:credits(total),
      aggregate_estimated_usd:usdFromCreditMicro(total),
      prior_actual_debits:credits(priorSpent),prior_actual_debits_usd:usdFromCreditMicro(priorSpent),
      remaining_budget_credits:credits(availableBudget),remaining_budget_usd:usdFromCreditMicro(availableBudget),
      operator_cap_usd:(opt.capUsdCents/100n).toString()+"."+(opt.capUsdCents%100n).toString().padStart(2,"0"),
      operator_cap_credits:credits(opt.cap)})+"\n");
    if(total>availableBudget)throw Error("AGGREGATE_QUOTE_EXCEEDS_OPERATOR_CAP");
  }finally{await client.close?.();}

  // From here, the CLI's --confirm-paid-sie plus cap is the explicit dispatch
  // authorization. Provider-level estimates remain enabled on every call.
  fs.mkdirSync(path.dirname(outDir),{recursive:true,mode:0o700});
  fs.mkdirSync(outDir,{mode:0o700});
  const progressPath=path.join(outDir,"progress.json");
  activeProgressPath=progressPath;
  const progress={schema:"claimsathi-sie-ocr-benchmark-progress-v1",dataset_sha256:datasetSha,
    models:MODELS,operator_cap_usd:(opt.capUsdCents/100n).toString()+"."+(opt.capUsdCents%100n).toString().padStart(2,"0"),
    operator_cap_credits:credits(opt.cap),prior_actual_debits:credits(priorSpent),
    prior_actual_debits_usd:usdFromCreditMicro(priorSpent),aggregate_preflight_quote:credits(
      estimates.reduce((n,x)=>n+micro(x.credits),0n)),aggregate_preflight_quote_usd:usdFromCreditMicro(
      estimates.reduce((n,x)=>n+micro(x.credits),0n)),completed:[],pending:null,
    note:"Synthetic fictional inputs only. A pending request may have an unknown debit if execution was interrupted."};
  activeProgress=progress;
  saveJson(progressPath,progress);
  const runs=[];let cumulativeQuotes=0n;
  for(const model of MODELS){
    currentStage="create-provider:"+model;
    const env={...process.env,SIE_BASE_URL:OFFICIAL,SIE_OCR_IMAGE_MODEL:model};
    const provider=createSIEProvider({env});
    const cases=[];
    try{
      for(const invoice of manifest.invoices){
        const started=Date.now(),pageTexts=[],pageReceipts=[];
        let invoiceQuote=0n,invoiceDebit=0n,debitKnown=true;
        for(const page of invoice.source_pages){
          const raw=estimates.find(x=>x.model===model&&x.invoice_id===invoice.id&&
            x.physical_page===page.physical_page);
          const remaining=opt.cap-priorSpent-cumulativeQuotes;
          if(remaining<1n)throw Error("OPERATOR_CAP_EXHAUSTED_BEFORE_PAGE");
          const perCallCap=remaining<250000000n?remaining:250000000n;
          env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=credits(perCallCap);
          progress.pending={model,invoice_id:invoice.id,physical_page:page.physical_page,
            sha256:page.sha256,preflight_quote:raw?.credits||null,request_state:"MAY_DISPATCH"};
          currentStage="dispatch:"+model+":"+invoice.id+":"+page.physical_page;
          progress.stage=currentStage;
          saveJson(progressPath,progress);
          const result=await provider.ocrImage(pageBytes(invoice,page),"png");
          const text=outputText(result);
          const quoted=result.quote?.estimated_credits??null;
          if(quoted==null&&result.quality_hold?.status!=="RESCAN_REQUIRED")
            throw Error("DISPATCHED_PAGE_QUOTE_MISSING");
          const q=quoted==null?0n:micro(quoted);cumulativeQuotes+=q;invoiceQuote+=q;
          const debit=result.usage?.credits_debited;
          if(debit==null){if(result.quality_hold?.status!=="RESCAN_REQUIRED")debitKnown=false;}
          else invoiceDebit+=micro(debit);
          pageTexts.push({physical_page:page.physical_page,sha256:page.sha256,
            width:page.width,height:page.height,text});
          pageReceipts.push({physical_page:page.physical_page,sha256:page.sha256,
            model:result.model,latency_ms:result.latency_ms,preflight_estimate:raw?.credits||null,
            credits_quoted:quoted==null?"0.000000":String(quoted),
            credits_debited:debit==null?null:String(debit),request_id:result.usage?.request_id||null,
            quality_hold:result.quality_hold?.status||null});
          progress.pending=null;
          progress.completed.push({model,invoice_id:invoice.id,physical_page:page.physical_page,
            credits_quoted:quoted==null?"0.000000":String(quoted),credits_debited:debit==null?null:String(debit),
            request_id:result.usage?.request_id||null});
          progress.cumulative_quotes=credits(cumulativeQuotes);
          saveJson(progressPath,progress);
        }
        cases.push(buildCaseRecord(invoice,pageTexts,Date.now()-started,credits(invoiceQuote),
          debitKnown?credits(invoiceDebit):null,pageReceipts));
      }
      const run={schema:"claimsathi-sie-ocr-benchmark-run-v1",model,dataset_sha256:datasetSha,
        generated_at:new Date().toISOString(),synthetic_only:true,independently_annotated:false,
        hosted_sie_calls:progress.completed.filter(x=>x.model===model).length,
        credits_quoted:credits(cases.reduce((n,x)=>n+micro(x.credits_quoted),0n)),
        credits_debited:cases.every(x=>x.credits_debited!=null)?
          credits(cases.reduce((n,x)=>n+micro(x.credits_debited),0n)):null,cases};
      const scored=scoreImportedRun(run);
      run.score_summary={exact_description_amount_rows:scored.exact_description_amount_rows,
        claimsathi_layout_verification_pipeline:scored.claimsathi_layout_verification_pipeline,
        exact_monetary_field_accuracy:scored.exact_monetary_field_accuracy,
        exact_printed_total:scored.exact_printed_total,total_classification:scored.total_classification,
        latency_ms:scored.latency_ms,unresolved_invoice_rate:scored.unresolved_invoice_rate};
      fs.writeFileSync(path.join(outDir,model.includes("GLM")?"glm-ocr.json":"docling-ocr.json"),
        JSON.stringify(run,null,2)+"\n",{flag:"wx",mode:0o600});
      runs.push(run);progress.model_completed=model;progress.pending=null;
      saveJson(progressPath,progress);
    }finally{await provider.close();}
  }
  const comparison=compareImportedRuns([localRun,...runs]);
  fs.writeFileSync(path.join(outDir,"paired-comparison.json"),JSON.stringify(comparison,null,2)+"\n",
    {flag:"wx",mode:0o600});
  progress.status="COMPLETE";progress.cumulative_quotes=credits(cumulativeQuotes);
  progress.stage="complete";
  progress.comparison_file="paired-comparison.json";saveJson(progressPath,progress);
  process.stdout.write(JSON.stringify({status:"PAIRED_SIE_BENCHMARK_COMPLETE",out_dir:outDir,
    models:MODELS,hosted_sie_calls:progress.completed.length,
    aggregate_estimated_credits:progress.aggregate_preflight_quote,
    aggregate_estimated_usd:progress.aggregate_preflight_quote_usd,
    aggregate_dispatched_quotes:credits(cumulativeQuotes),aggregate_dispatched_usd:usdFromCreditMicro(cumulativeQuotes),
    operator_cap_usd:progress.operator_cap_usd,operator_cap_credits:credits(opt.cap)})+"\n");
}
if(require.main===module)main().catch(e=>{
  if(activeProgress&&activeProgressPath){
    activeProgress.status="STOPPED";
    activeProgress.failure={stage:currentStage,name:/^[A-Za-z][A-Za-z0-9]{0,50}$/.test(e?.name||"")?e.name:"Error",
      code:/^[A-Z0-9_]{2,80}$/.test(e?.code||"")?e.code:null};
    try{saveJson(activeProgressPath,activeProgress);}catch{}
  }
  console.error("SIE_OCR_BENCHMARK_STOPPED",JSON.stringify({stage:currentStage,
    name:/^[A-Za-z][A-Za-z0-9]{0,50}$/.test(e?.name||"")?e.name:"Error",
    code:/^[A-Z0-9_]{2,80}$/.test(e?.code||"")?e.code:null,
    detail:["ReferenceError","TypeError"].includes(e?.name)?
      String(e?.message||"").replace(/[^A-Za-z0-9_. -]/g,"?").slice(0,120):null,
    safe_message:/^[A-Z0-9_:. -]{3,120}$/.test(e?.message||"")?e.message:null}));
  process.exitCode=1;
});
module.exports={args,pageBytes,main,MODELS,usdFromCreditMicro,priorDebits,buildCaseRecord};
