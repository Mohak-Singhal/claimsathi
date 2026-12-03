// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {BASE,STRATA,fixture,sha}=require("../scripts/build-hackathon-ocr-benchmark");
const {verifyDataset,scoreCase,scoreImportedRun,compareImportedRuns}=require("../scripts/evaluate-hackathon-ocr-benchmark");

test("40-case corpus has balanced difficult strata and source-linked fictional labels",()=>{
 const m=verifyDataset();
 assert.equal(m.invoice_count,40);assert.equal(m.source_pages,44);
 assert.deepEqual(Object.keys(m.strata),STRATA);
 assert.ok(Object.values(m.strata).every(n=>n===4));
 const manifest=JSON.parse(fs.readFileSync(path.join(BASE,"manifest.json"),"utf8"));
 assert.ok(manifest.invoices.every(x=>x.source_pages.every(p=>p.file.startsWith(x.id+"-p"))));
 assert.equal(fs.existsSync(path.join(BASE,"inputs","gold")),false,"gold must not be nested under OCR input directory");
});

test("gold is seed reproducible and distinguishes absent and conflicting totals",()=>{
 assert.equal(fixture(0).rows.map(x=>x.amount_paise).join(","),fixture(0).rows.map(x=>x.amount_paise).join(","));
 const missing=fixture(33),conflict=fixture(34);
 assert.equal(missing.printed_total_paise,null);
 assert.notEqual(conflict.printed_total_paise,conflict.source_total_paise);
 assert.equal(missing.stratum,"missing_or_conflicting_total");
});

test("row scorer requires exact description and amount on the same OCR line and preserves multiplicity",()=>{
 const gold={line_items:[{description:"ROOM CHARGE",amount_paise:125000},{description:"ROOM CHARGE",amount_paise:80000}],source_total_paise:205000,printed_total_paise:205000};
 const exact=scoreCase(gold,"ROOM CHARGE 1250.00\nROOM CHARGE 800.00\nGRAND TOTAL 2050.00");
 assert.deepEqual({tp:exact.tp,fp:exact.fp,fn:exact.fn,total:exact.total_status},{tp:2,fp:0,fn:0,total:"EXACT"});
 const wrong=scoreCase(gold,"ROOM CHARGE 1250.00\nROOM CHARGE 900.00\nGRAND TOTAL 2050.00");
 assert.deepEqual({tp:wrong.tp,fp:wrong.fp,fn:wrong.fn},{tp:1,fp:1,fn:1});
 const missing=scoreCase({...gold,printed_total_paise:null},"ROOM CHARGE 1250.00\nROOM CHARGE 800.00");
 assert.equal(missing.total_status,"NOT_PRESENT");
 assert.equal(missing.predicted_total_class,"MISSING");
 const conflict=scoreCase({...gold,printed_total_paise:206000},"ROOM CHARGE 1250.00\nROOM CHARGE 800.00\nGRAND TOTAL 2060.00");
 assert.equal(conflict.expected_total_class,"CONFLICTING");assert.equal(conflict.predicted_total_class,"CONFLICTING");
 const split=scoreCase(gold,"ROOM CHARGE 1250.00\nROOM CHARGE 800.00\nGRAND TOTAL\n\n2050.00");
 assert.equal(split.total_status,"EXACT");assert.equal(split.predicted_total_class,"MATCHED");
 const unlabelled=scoreCase(gold,"ROOM CHARGE 1250.00\nROOM CHARGE 800.00\n| | 2050.00 |");
 assert.equal(unlabelled.total_status,"MISSED_OR_WRONG");assert.equal(unlabelled.predicted_total_class,"MISSING");
});

test("financial field accuracy requires source-row association for quantity, rate, discount, tax and line amount",()=>{
 const gold={line_items:[{description:"ROOM CHARGE",quantity:2,unit_rate_paise:125000,
  discount_paise:0,tax_paise:0,amount_paise:250000,
  visible_cell_fields:["description","quantity","unit_rate","discount","tax","amount"]}],
  source_total_paise:250000,printed_total_paise:250000};
 const exact=scoreCase(gold,"ROOM CHARGE 2 1250.00 0.00 0.00 2500.00\nGRAND TOTAL 2500.00");
 assert.equal(exact.exact_monetary_fields,4);assert.equal(exact.eligible_monetary_fields,4);
 assert.equal(exact.row_association_correct,5);assert.equal(exact.row_association_eligible,5);
 const misaligned=scoreCase(gold,"ROOM CHARGE 2 1520.00 0.00 0.00 2500.00\nGRAND TOTAL 2500.00");
 assert.equal(misaligned.exact_monetary_fields,3);
});

test("imported model runs bind exact source hashes and keep missing invoices in the denominator",()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(BASE,"manifest.json"),"utf8"));
 const first=manifest.invoices[0];
 const run={model:"fictional-test-model",dataset_sha256:require("../scripts/build-hackathon-ocr-benchmark").sha(fs.readFileSync(path.join(BASE,"manifest.json"))),
  cases:[{invoice_id:first.id,source_page_hashes:first.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256})),
   page_texts:first.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256,text:""})),ocr_text:"",latency_ms:10}]};
 const score=scoreImportedRun(run);
 assert.equal(score.invoice_denominator,40);assert.equal(score.submitted_results,1);assert.equal(score.missing_results,39);
 assert.equal(score.exact_description_amount_rows.tp,0);assert.ok(score.exact_description_amount_rows.fn>0);
 assert.throws(()=>scoreImportedRun({...run,cases:[{...run.cases[0],source_page_hashes:[{physical_page:1,sha256:"0".repeat(64)}]}]}),/SOURCE_PAGE_HASH_MISMATCH/);
});

test("paired comparison refuses a different manifest and reports model deltas on identical sources",()=>{
 const manifestPath=path.join(BASE,"manifest.json"),manifest=JSON.parse(fs.readFileSync(manifestPath,"utf8"));
 const first=manifest.invoices[0],base={model:"fictional-baseline",dataset_sha256:sha(fs.readFileSync(manifestPath)),
  cases:[{invoice_id:first.id,source_page_hashes:first.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256})),
   page_texts:first.source_pages.map(p=>({physical_page:p.physical_page,sha256:p.sha256,text:""})),ocr_text:"",latency_ms:10}]};
 const comparison=compareImportedRuns([base,{...base,model:"fictional-challenger"}]);
 assert.equal(comparison.paired_invoice_denominator,40);
 assert.equal(comparison.models.length,2);
 assert.equal(comparison.models[1].delta_vs_baseline.exact_description_amount_rows.delta,0);
 assert.throws(()=>compareImportedRuns([base,{...base,dataset_sha256:"0".repeat(64)}]),/MODEL_RUN_DATASET_IDENTITY_MISMATCH/);
});
