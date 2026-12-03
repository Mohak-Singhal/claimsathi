// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {execFile} = require("node:child_process");
const {promisify} = require("node:util");
const {BASE,STRATA,sha} = require("./build-hackathon-ocr-benchmark");
const {verifyLayoutBill,exactPaise}=require("../src/ocr-verification");
const {parseInvoiceTotalLine,normalizeInvoiceLabel}=require("../src/ocr-normalization");
const execFileAsync=promisify(execFile);
const GOLD=path.join(BASE,"gold"), INPUTS=path.join(BASE,"inputs");
const norm=s=>String(s??"").normalize("NFKC").replace(/[^\p{L}\p{N}.]+/gu," ").trim().toLowerCase();
const median=values=>{const s=[...values].sort((a,b)=>a-b);return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2;};
function loadJson(p){return JSON.parse(fs.readFileSync(p,"utf8"));}
function verifyDataset(){
  const m=loadJson(path.join(BASE,"manifest.json"));
  if(m.schema!=="claimsathi-hackathon-ocr-benchmark-v1"||m.synthetic_only!==true||m.independently_annotated!==false||m.hosted_sie_calls!==0)
    throw Error("BENCHMARK_PROVENANCE_INVALID");
  if(m.invoices.length!==40||m.invoice_count!==40)throw Error("BENCHMARK_MUST_HAVE_40_INVOICES");
  if(JSON.stringify(m.challenge_strata)!==JSON.stringify(STRATA))throw Error("BENCHMARK_STRATA_INVALID");
  const counts=Object.fromEntries(STRATA.map(s=>[s,0]));
  for(const inv of m.invoices){
    counts[inv.stratum]++;
    const goldPath=path.join(GOLD,`${inv.id}.json`),g=loadJson(goldPath);
    if(g.invoice_id!==inv.id||g.synthetic_only!==true||g.authored_before_ocr!==true||g.independently_annotated!==false)
      throw Error(`GOLD_PROVENANCE_INVALID:${inv.id}`);
    if(g.line_items.length<1||g.physical_pages!==inv.physical_pages)throw Error(`GOLD_SHAPE_INVALID:${inv.id}`);
    if(inv.source_pages.length!==inv.physical_pages)throw Error(`PAGE_COUNT_INVALID:${inv.id}`);
    for(const [i,p] of inv.source_pages.entries()){
      if(p.physical_page!==i+1)throw Error(`PHYSICAL_PAGE_INVALID:${inv.id}`);
      const bytes=fs.readFileSync(path.join(INPUTS,p.file));
      if(sha(bytes)!==p.sha256||bytes.length!==p.bytes)throw Error(`SOURCE_HASH_MISMATCH:${inv.id}:${p.file}`);
    }
  }
  if(STRATA.some(s=>counts[s]!==4))throw Error("BENCHMARK_STRATUM_BALANCE_INVALID");
  const goldFiles=fs.readdirSync(GOLD).filter(x=>x.endsWith(".json"));
  if(goldFiles.length!==40)throw Error("GOLD_LABEL_SET_SIZE_INVALID");
  return {invoice_count:m.invoice_count,strata:counts,source_pages:m.invoices.reduce((n,x)=>n+x.source_pages.length,0)};
}
function scoreCase(gold,ocrText){
  const lines=String(ocrText).split(/\r?\n/).map(norm);
  const money=p=>norm((p/100).toFixed(2));
  const fieldValues=row=>({
    quantity:String(row.quantity),unit_rate:money(row.unit_rate_paise),
    discount:money(row.discount_paise),tax:money(row.tax_paise),amount:money(row.amount_paise)
  });
  const predicted=lines.filter(line=>gold.line_items.some(row=>line.includes(norm(row.description))));
  const usedLines=new Set(),matched=[];let tp=0,exactCells=0,eligibleCells=0,exactMoney=0,eligibleMoney=0,associationCorrect=0,associationEligible=0;
  for(const row of gold.line_items){
    const description=norm(row.description),amount=money(row.amount_paise);
    const candidates=lines.map((line,index)=>({line,index})).filter(x=>!usedLines.has(x.index)&&x.line.includes(description));
    const chosen=candidates.find(x=>x.line.includes(amount))||candidates[0]||null;
    if(chosen)usedLines.add(chosen.index);
    const line=chosen?.line||"";
    const exactRow=Boolean(chosen&&line.includes(amount));
    if(exactRow)tp++;
    matched.push({row,line,exactRow});
    const expected=fieldValues(row);
    for(const field of row.visible_cell_fields||["description","amount"]){
      if(field==="description")continue;
      const token=expected[field];if(token==null)continue;
      eligibleCells++;associationEligible++;if(["unit_rate","discount","tax","amount"].includes(field))eligibleMoney++;
      const all=Array.from(line.matchAll(/\b\d[\d,]*(?:\.\d{2})?\b/g),m=>norm(m[0]));
      const required=all.filter(x=>x===token).length;
      const consumed=(matched.at(-1).consumedTokens?.[token]||0);
      if(required>consumed){
        exactCells++;if(["unit_rate","discount","tax","amount"].includes(field))exactMoney++;
        if(chosen)associationCorrect++;
        matched.at(-1).consumedTokens ||= {};matched.at(-1).consumedTokens[token]=consumed+1;
      }
    }
  }
  const fp=predicted.length-tp,fn=gold.line_items.length-tp;
  const signatures=new Map();
  for(const line of predicted){
    const row=gold.line_items.find(r=>line.includes(norm(r.description))&&line.includes(money(r.amount_paise)));
    if(row){const key=norm(row.description)+"|"+money(row.amount_paise);signatures.set(key,(signatures.get(key)||0)+1);}
  }
  const goldSignatures=new Map();for(const r of gold.line_items){const k=norm(r.description)+"|"+money(r.amount_paise);goldSignatures.set(k,(goldSignatures.get(k)||0)+1);}
  const duplicatePredictions=[...signatures].reduce((n,[k,v])=>n+Math.max(0,v-(goldSignatures.get(k)||0)),0);
  const distinctDescriptions=[...new Set(gold.line_items.map(r=>norm(r.description)))];
  const mergedLineCount=predicted.filter(line=>distinctDescriptions.filter(d=>line.includes(d)).length>1).length;
  const statedTotals=[];
  const rawLines=String(ocrText).split(/\r?\n/);
  for(let i=0;i<rawLines.length;i++){
    let candidate=parseInvoiceTotalLine(rawLines[i]);
    if(!candidate&&normalizeInvoiceLabel(rawLines[i]).normalized_label){
      let nextIndex=i+1;while(nextIndex<rawLines.length&&!rawLines[nextIndex].trim())nextIndex++;
      const next=rawLines[nextIndex]||"";
      if(/^\s*(?:₹\s*|Rs\.?\s*|INR\s*)?(?:-?(?:\p{Nd}{1,3}(?:,\p{Nd}{2})*,\p{Nd}{3}|\p{Nd}+)(?:\.\p{Nd}{1,2})?)\s*$/iu.test(next))
        candidate=parseInvoiceTotalLine(rawLines[i]+" "+next);
    }
    if(candidate&&["GRAND TOTAL","TOTAL AMOUNT","BILL TOTAL","NET AMOUNT","AMOUNT PAYABLE"].includes(candidate.normalized_label)){
      try{statedTotals.push({label:candidate.normalized_label,paise:exactPaise(candidate.raw_amount,{allowNegative:true})});}
      catch{}
    }
  }
  const printed=gold.printed_total_paise;
  let totalStatus="NOT_PRESENT";
  if(printed!=null){
    totalStatus=statedTotals.some(x=>x.paise===String(printed))?"EXACT":"MISSED_OR_WRONG";
  }
  const totalValues=[...new Set(statedTotals.map(x=>x.paise))];
  const expectedClass=printed==null?"MISSING":printed===gold.source_total_paise?"MATCHED":"CONFLICTING";
  const predictedClass=!totalValues.length?"MISSING":totalValues.length>1?"CONFLICTING":
    totalValues[0]===String(gold.source_total_paise)?"MATCHED":"CONFLICTING";
  return {tp,fp,fn,row_count:gold.line_items.length,predicted_row_lines:predicted.length,
    exact_cells:exactCells,eligible_cells:eligibleCells,exact_monetary_fields:exactMoney,eligible_monetary_fields:eligibleMoney,
    row_association_correct:associationCorrect,row_association_eligible:associationEligible,
    duplicate_row_predictions:duplicatePredictions,merged_row_lines:mergedLineCount,
    total_status:totalStatus,expected_total_class:expectedClass,predicted_total_class:predictedClass,
    total_classification_correct:expectedClass===predictedClass};
}
function parseThroughClaimsathi(invoice,pageTexts){
  const sourceSha=sha(Buffer.from(invoice.source_pages.map(x=>x.sha256).join("\n")));
  const document={id:invoice.id,sha256:sourceSha,mime_type:"image/png",page_count:invoice.physical_pages,
    pages:pageTexts.map(page=>({page_number:page.physical_page,physical_page:page.physical_page,
      text:page.text,markdown:page.text,source_width:page.width||null,source_height:page.height||null,
      source_sha256:page.sha256||null}))};
  const parsed=verifyLayoutBill(document);
  return {document_sha256:sourceSha,line_items:parsed.line_items,totals:parsed.totals,
    grand_total:parsed.grand_total,unresolved_rows:parsed.unresolved_rows,
    verification:parsed.verification,review_status:parsed.review_status,
    human_confirmation_required:parsed.human_confirmation_required};
}
function scoreParsed(gold,parsed){
  const expected=gold.line_items.map(r=>({description:norm(r.description),amount:norm((r.amount_paise/100).toFixed(2))}));
  const actual=(parsed?.line_items||[]).map(r=>({description:norm(r.description),amount:norm((Number(r.reported_total_paise||0)/100).toFixed(2))}));
  const used=new Set();let tp=0;
  for(const x of actual){const i=expected.findIndex((y,j)=>!used.has(j)&&x.description===y.description&&x.amount===y.amount);if(i>=0){tp++;used.add(i);}}
  const fp=actual.length-tp,fn=expected.length-tp;
  const printed=gold.printed_total_paise;
  const observed=parsed?.grand_total?.amount_paise??null;
  const totalEligible=printed!=null;
  return {row_tp:tp,row_fp:fp,row_fn:fn,row_precision:tp+fp?tp/(tp+fp):0,
    row_recall:tp+fn?tp/(tp+fn):0,row_f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):0,
    unresolved_rows:parsed?.unresolved_rows?.length||0,parser_errors:parsed?.verification?.errors||[],
    exact_printed_total:totalEligible&&observed===String(printed),total_eligible:totalEligible,
    arithmetic_status:parsed?.verification?.arithmetic_status||"UNAVAILABLE",
    human_review_required:parsed?.human_confirmation_required!==false};
}
function scoreImportedRun(run){
  const manifest=loadJson(path.join(BASE,"manifest.json"));
  const datasetSha=sha(fs.readFileSync(path.join(BASE,"manifest.json")));
  if(!run||run.dataset_sha256!==datasetSha||!Array.isArray(run.cases))throw Error("MODEL_RUN_DATASET_IDENTITY_MISMATCH");
  const byId=new Map();
  for(const item of run.cases){
    if(!manifest.invoices.some(x=>x.id===item.invoice_id)||byId.has(item.invoice_id))throw Error("MODEL_RUN_INVOICE_ID_INVALID_OR_DUPLICATED");
    const invoice=manifest.invoices.find(x=>x.id===item.invoice_id);
    const expected=invoice.source_pages.map(x=>`${x.physical_page}:${x.sha256}`);
    const got=(item.source_page_hashes||[]).map(x=>`${x.physical_page}:${x.sha256}`);
    if(expected.length!==got.length||expected.some((x,i)=>x!==got[i]))throw Error("MODEL_RUN_SOURCE_PAGE_HASH_MISMATCH");
    if(!Array.isArray(item.page_texts)||item.page_texts.length!==invoice.physical_pages||
        item.page_texts.some((p,i)=>p.physical_page!==i+1||typeof p.text!=="string"||p.sha256!==invoice.source_pages[i].sha256))throw Error("MODEL_RUN_PHYSICAL_PAGE_TEXTS_INVALID");
    if(typeof item.ocr_text!=="string")throw Error("MODEL_RUN_TEXT_INVALID");
    if(item.ocr_text!==item.page_texts.map(x=>x.text).join("\n"))throw Error("MODEL_RUN_COMBINED_TEXT_MISMATCH");
    byId.set(item.invoice_id,item);
  }
  const cases=manifest.invoices.map(invoice=>{
    const item=byId.get(invoice.id),gold=loadJson(path.join(GOLD,`${invoice.id}.json`));
    const latency=item?.latency_ms;
    if(latency!=null&&(!Number.isFinite(latency)||latency<0))throw Error("MODEL_RUN_LATENCY_INVALID");
    const pipeline= item ? parseThroughClaimsathi(invoice,item.page_texts) : null;
    return {invoice_id:invoice.id,stratum:invoice.stratum,missing_result:!item,
      latency_ms:latency??null,credits_quoted:item?.credits_quoted??null,credits_debited:item?.credits_debited??null,
      metrics:scoreCase(gold,item?.ocr_text||""),pipeline_metrics:scoreParsed(gold,pipeline),parsed_pipeline:pipeline};
  });
  const sum=(fn)=>cases.reduce((n,x)=>n+fn(x),0);
  const tp=sum(x=>x.metrics.tp),fp=sum(x=>x.metrics.fp),fn=sum(x=>x.metrics.fn);
  const pipelineTp=sum(x=>x.pipeline_metrics.row_tp),pipelineFp=sum(x=>x.pipeline_metrics.row_fp),pipelineFn=sum(x=>x.pipeline_metrics.row_fn);
  const exactMoney=sum(x=>x.metrics.exact_monetary_fields),eligibleMoney=sum(x=>x.metrics.eligible_monetary_fields);
  const exactCells=sum(x=>x.metrics.exact_cells),eligibleCells=sum(x=>x.metrics.eligible_cells);
  const totalCases=sum(x=>Number(x.metrics.total_status!=="NOT_PRESENT"));
  const totalCorrect=sum(x=>Number(x.metrics.total_status==="EXACT"));
  const classCorrect=sum(x=>Number(x.metrics.total_classification_correct));
  const unresolved=cases.filter(x=>x.missing_result||x.metrics.fn||x.metrics.fp||!x.metrics.total_classification_correct).length;
  const byStratum=Object.fromEntries(STRATA.map(stratum=>{
    const group=cases.filter(x=>x.stratum===stratum),g=s=>group.reduce((n,x)=>n+s(x),0);
    const lat=group.map(x=>x.latency_ms).filter(Number.isFinite);
    return [stratum,{invoices:group.length,row_tp:g(x=>x.metrics.tp),row_fp:g(x=>x.metrics.fp),row_fn:g(x=>x.metrics.fn),
      monetary_fields_exact:g(x=>x.metrics.exact_monetary_fields),monetary_fields_eligible:g(x=>x.metrics.eligible_monetary_fields),
      pipeline_row_tp:g(x=>x.pipeline_metrics.row_tp),pipeline_row_fp:g(x=>x.pipeline_metrics.row_fp),pipeline_row_fn:g(x=>x.pipeline_metrics.row_fn),
      pipeline_unresolved_rows:g(x=>x.pipeline_metrics.unresolved_rows),
      printed_totals_exact:g(x=>Number(x.metrics.total_status==="EXACT")),printed_totals_eligible:g(x=>Number(x.metrics.total_status!=="NOT_PRESENT")),
      total_classification_correct:g(x=>Number(x.metrics.total_classification_correct)),missing_results:g(x=>Number(x.missing_result)),
      latency_p50_ms:lat.length?median(lat):null}];
  }));
  return {schema:"claimsathi-ocr-model-run-score-v1",model:String(run.model||run.engine||"UNSPECIFIED_MODEL"),
    dataset_sha256:datasetSha,invoice_denominator:cases.length,submitted_results:byId.size,
    missing_results:cases.filter(x=>x.missing_result).length,
    exact_description_amount_rows:{tp,fp,fn,precision:tp+fp?tp/(tp+fp):0,recall:tp+fn?tp/(tp+fn):0,f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):0},
    claimsathi_layout_verification_pipeline:{row_tp:pipelineTp,row_fp:pipelineFp,row_fn:pipelineFn,
      row_precision:pipelineTp+pipelineFp?pipelineTp/(pipelineTp+pipelineFp):0,
      row_recall:pipelineTp+pipelineFn?pipelineTp/(pipelineTp+pipelineFn):0,
      row_f1:2*pipelineTp+pipelineFp+pipelineFn?2*pipelineTp/(2*pipelineTp+pipelineFp+pipelineFn):0,
      unresolved_rows:sum(x=>x.pipeline_metrics.unresolved_rows),
      exact_printed_totals:sum(x=>Number(x.pipeline_metrics.exact_printed_total)),
      eligible_printed_totals:sum(x=>Number(x.pipeline_metrics.total_eligible)),
      arithmetic_status_counts:Object.fromEntries([...new Set(cases.map(x=>x.pipeline_metrics.arithmetic_status))].map(status=>[status,cases.filter(x=>x.pipeline_metrics.arithmetic_status===status).length])),
      error_count:sum(x=>x.pipeline_metrics.parser_errors.length),human_review_cases:sum(x=>Number(x.pipeline_metrics.human_review_required))},
    exact_monetary_field_accuracy:{exact:exactMoney,eligible:eligibleMoney,accuracy:eligibleMoney?exactMoney/eligibleMoney:null},
    exact_visible_cell_accuracy:{exact:exactCells,eligible:eligibleCells,accuracy:eligibleCells?exactCells/eligibleCells:null},
    exact_printed_total:{correct:totalCorrect,eligible:totalCases,accuracy:totalCases?totalCorrect/totalCases:null},
    total_classification:{correct:classCorrect,eligible:cases.length,accuracy:classCorrect/cases.length},
    duplicate_row_predictions:sum(x=>x.metrics.duplicate_row_predictions),merged_row_lines:sum(x=>x.metrics.merged_row_lines),
    unresolved_invoice_rate:{unresolved,eligible:cases.length,rate:unresolved/cases.length},
    human_review_rate:{held:cases.length,eligible:cases.length,rate:1},
    latency_ms:{p50:median(cases.map(x=>x.latency_ms).filter(Number.isFinite)),
      measured_cases:cases.filter(x=>Number.isFinite(x.latency_ms)).length},
    credits:{quoted:cases.map(x=>x.credits_quoted).filter(x=>x!=null),debited:cases.map(x=>x.credits_debited).filter(x=>x!=null)},
    by_stratum:byStratum,cases};
}
function compareImportedRuns(runs){
  if(!Array.isArray(runs)||runs.length<2)throw Error("AT_LEAST_TWO_MODEL_RUNS_REQUIRED");
  const scored=runs.map(scoreImportedRun),dataset=scored[0].dataset_sha256;
  if(scored.some(x=>x.dataset_sha256!==dataset))throw Error("MODEL_RUNS_NOT_PAIRED_ON_IDENTICAL_SOURCES");
  const baseline=scored[0];
  const metrics=["exact_description_amount_rows","claimsathi_layout_verification_pipeline","exact_monetary_field_accuracy","exact_visible_cell_accuracy","exact_printed_total","total_classification","unresolved_invoice_rate","latency_ms"];
  return {schema:"claimsathi-ocr-paired-comparison-v1",dataset_sha256:dataset,paired_invoice_denominator:40,
    baseline_model:baseline.model,models:scored.map((score,index)=>({model:score.model,score,
      delta_vs_baseline:index===0?null:Object.fromEntries(metrics.map(key=>{
        const base=baseline[key],current=score[key];
        const value=key==="exact_description_amount_rows"?"f1":key==="claimsathi_layout_verification_pipeline"?"row_f1":key==="latency_ms"?"p50":key==="unresolved_invoice_rate"?"rate":"accuracy";
        return [key,{metric:value,baseline:base[value],candidate:current[value],delta:base[value]==null||current[value]==null?null:current[value]-base[value]}];
      }))}))};
}
async function runLocal(){
  const verified=verifyDataset();
  const {stdout:langs}=await execFileAsync("tesseract",["--list-langs"]);
  const language=langs.split(/\r?\n/).slice(1).map(x=>x.trim()).filter(Boolean);
  if(!language.includes("eng"))throw Error("TESSERACT_ENGLISH_LANGUAGE_REQUIRED");
  const manifest=loadJson(path.join(BASE,"manifest.json"));
  const cases=[];
  const engineVersion=(await execFileAsync("tesseract",["--version"])).stdout.split(/\r?\n/)[0];
  for(const inv of manifest.invoices){
    const pageTexts=[];const started=Date.now();
    for(const p of inv.source_pages){
      const {stdout}=await execFileAsync("tesseract",[path.join(INPUTS,p.file),"stdout","-l","eng","--psm","6"],{maxBuffer:4*1024*1024});
      pageTexts.push({physical_page:p.physical_page,sha256:p.sha256,width:p.width,height:p.height,text:stdout});
    }
    const text=pageTexts.map(x=>x.text).join("\n");
    const latency=Date.now()-started;
    const gold=loadJson(path.join(GOLD,`${inv.id}.json`));
    const parsedPipeline=parseThroughClaimsathi(inv,pageTexts);
    cases.push({invoice_id:inv.id,stratum:inv.stratum,physical_pages:inv.physical_pages,
      source_page_hashes:inv.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256})),
      ocr_engine:"Tesseract",ocr_version:engineVersion,language:"eng",latency_ms:latency,
      credits_quoted:null,credits_debited:"0.000000",page_texts:pageTexts,ocr_text:text,
      metrics:scoreCase(gold,text),parsed_pipeline:parsedPipeline,pipeline_metrics:scoreParsed(gold,parsedPipeline)});
  }
  const tp=cases.reduce((n,x)=>n+x.metrics.tp,0),fp=cases.reduce((n,x)=>n+x.metrics.fp,0),fn=cases.reduce((n,x)=>n+x.metrics.fn,0);
  const exactCells=cases.reduce((n,x)=>n+x.metrics.exact_cells,0),eligibleCells=cases.reduce((n,x)=>n+x.metrics.eligible_cells,0);
  const exactMoney=cases.reduce((n,x)=>n+x.metrics.exact_monetary_fields,0),eligibleMoney=cases.reduce((n,x)=>n+x.metrics.eligible_monetary_fields,0);
  const associationCorrect=cases.reduce((n,x)=>n+x.metrics.row_association_correct,0),associationEligible=cases.reduce((n,x)=>n+x.metrics.row_association_eligible,0);
  const duplicateRows=cases.reduce((n,x)=>n+x.metrics.duplicate_row_predictions,0),mergedRows=cases.reduce((n,x)=>n+x.metrics.merged_row_lines,0);
  const exactTotals=cases.filter(x=>x.metrics.total_status==="EXACT").length;
  const totalEligible=cases.filter(x=>x.metrics.total_status!=="NOT_PRESENT").length;
  const classCorrect=cases.filter(x=>x.metrics.total_classification_correct).length;
  const byStratum=Object.fromEntries(STRATA.map(s=>{
    const group=cases.filter(x=>x.stratum===s),gTP=group.reduce((n,x)=>n+x.metrics.tp,0),gFP=group.reduce((n,x)=>n+x.metrics.fp,0),gFN=group.reduce((n,x)=>n+x.metrics.fn,0);
    const eligible=group.filter(x=>x.metrics.total_status!=="NOT_PRESENT");
    const latencies=group.map(x=>x.latency_ms);
    return [s,{invoices:group.length,row_tp:gTP,row_fp:gFP,row_fn:gFN,row_precision:gTP+gFP?gTP/(gTP+gFP):0,row_recall:gTP+gFN?gTP/(gTP+gFN):0,
      exact_monetary_fields:group.reduce((n,x)=>n+x.metrics.exact_monetary_fields,0),eligible_monetary_fields:group.reduce((n,x)=>n+x.metrics.eligible_monetary_fields,0),
      totals_exact:eligible.filter(x=>x.metrics.total_status==="EXACT").length,totals_eligible:eligible.length,
      median_latency_ms:latencies.length?median(latencies):null,
      expected_total_classes:Object.fromEntries(["MATCHED","CONFLICTING","MISSING"].map(c=>[c,group.filter(x=>x.metrics.expected_total_class===c).length])),
      total_classification_correct:group.filter(x=>x.metrics.total_classification_correct).length,
      total_classification_cases:group.length}];
  }));
  const report={schema:"claimsathi-hackathon-ocr-local-results-v1",generated_at:new Date().toISOString(),
    dataset_sha256:sha(fs.readFileSync(path.join(BASE,"manifest.json"))),synthetic_only:true,
    independently_annotated:false,hosted_sie_calls:0,engine:"Tesseract",engine_version:(await execFileAsync("tesseract",["--version"])).stdout.split(/\r?\n/)[0],
    requested_language:"eng",installed_languages:language,language_limit:"Hindi/Devanagari model not installed; Hindi rows are still scored and can fail. No bilingual OCR claim is made.",
    invoice_count:verified.invoice_count,source_page_count:verified.source_pages,
    exact_description_and_amount_row:{tp,fp,fn,precision:tp+fp?tp/(tp+fp):0,recall:tp+fn?tp/(tp+fn):0,f1:2*tp+fp+fn?2*tp/(2*tp+fp+fn):0},
    exact_monetary_field_accuracy:{exact:exactMoney,eligible:eligibleMoney,accuracy:eligibleMoney?exactMoney/eligibleMoney:null},
    exact_printed_total:{correct:exactTotals,eligible:totalEligible,accuracy:totalEligible?exactTotals/totalEligible:null},
    table_cell_association:{exact:associationCorrect,eligible:associationEligible,accuracy:associationEligible?associationCorrect/associationEligible:null,
      note:"Exact cell token appears on the same OCR text line as its source row description; coordinates were not measured."},
    duplicate_row_predictions:duplicateRows,merged_row_lines:mergedRows,
    unresolved_error_rate:{unresolved:cases.filter(x=>x.metrics.fn>0||x.metrics.fp>0||!x.metrics.total_classification_correct).length,eligible:cases.length},
    human_review_rate:{held:cases.length,eligible:cases.length,rate:1},
    latency_ms:{p50:median(cases.map(x=>x.latency_ms)),total:cases.reduce((n,x)=>n+x.latency_ms,0)},
    missing_or_conflicting_total_classification:{correct:classCorrect,eligible:cases.length,accuracy:classCorrect/cases.length},
    abstention_and_human_review_required:true,by_stratum:byStratum,cases};
  const pipelineScore=scoreImportedRun(report);
  report.claimsathi_layout_verification_pipeline=pipelineScore.claimsathi_layout_verification_pipeline;
  report.pipeline_by_stratum=Object.fromEntries(Object.entries(pipelineScore.by_stratum).map(([stratum,metrics])=>
    [stratum,{row_tp:metrics.pipeline_row_tp,row_fp:metrics.pipeline_row_fp,row_fn:metrics.pipeline_row_fn,
      unresolved_rows:metrics.pipeline_unresolved_rows,printed_totals_exact:metrics.printed_totals_exact,
      printed_totals_eligible:metrics.printed_totals_eligible}]));
  fs.writeFileSync(path.join(BASE,"local-tesseract-results.json"),JSON.stringify(report,null,2)+"\n");
  console.log(`Local OCR measured: ${tp}/${tp+fn} exact rows; totals ${exactTotals}/${totalEligible}; no hosted calls.`);
  return report;
}
async function main(){
  if(process.argv.includes("--local-ocr")){await runLocal();return;}
  const runIndex=process.argv.indexOf("--score-run");
  if(runIndex>=0){const input=loadJson(path.resolve(process.argv[runIndex+1]));const scored=scoreImportedRun(input);
    console.log(JSON.stringify(scored,null,2));return;}
  const compareIndex=process.argv.indexOf("--compare-runs");
  if(compareIndex>=0){const paths=process.argv.slice(compareIndex+1).filter(x=>!x.startsWith("--"));
    const comparison=compareImportedRuns(paths.map(p=>loadJson(path.resolve(p))));console.log(JSON.stringify(comparison,null,2));return;}
  const result=verifyDataset();
  console.log(`Verified ${result.invoice_count} synthetic invoices, ${result.source_pages} source pages, and ${STRATA.length} balanced challenge strata.`);
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={verifyDataset,scoreCase,scoreImportedRun,compareImportedRuns,runLocal};
