"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {extractAmounts,multisetCoverage,safeReport}
  =require("../scripts/evaluate-public-hospital-bill-examples");
test("money token scanner preserves decimal precision and grouped amounts",()=>{
  assert.deepEqual(extractAmounts("$2,111.00    2,205.00\n0.01  $ 12.30\n$13,658.83"),
    [211100,220500,1,1230,1365883]);
  assert.deepEqual(extractAmounts("date 01/17/24 code 70450 date 2024-03-16"),[]);
  assert.deepEqual(extractAmounts("₹250.00 $0.01"),[25000,1]);
});
test("duplicate charges are multiplicity-aware; a single OCR token cannot cover three source rows",()=>{
  assert.deepEqual(multisetCoverage([254500,254500,254500],[254500]),{
    expected_amount_tokens:3,exact_amount_tokens_matched:1,
    exact_amount_token_recall:1/3,all_amount_tokens_recovered:false});
  const exact=multisetCoverage([254500,254500,254500],
    [254500,254500,254500]);
  assert.equal(exact.exact_amount_tokens_matched,3);
  assert.equal(exact.all_amount_tokens_recovered,true);
});
test("only manually checked source token matches can count as recovered",()=>{
  const m=multisetCoverage([100,200,300],[100,100,200,999]);
  assert.equal(m.exact_amount_tokens_matched,2);
  assert.equal(m.exact_amount_token_recall,2/3);
});
test("Markdown makes explicit non-invoice nature and absence of independent labels",()=>{
  const report={sources:[{id:"a",ocr_runs:[{psm:3,
    amount_coverage:{exact_amount_tokens_matched:1,expected_amount_tokens:2},
    expected_total_found_in_ocr:false}]}]};
  const md=safeReport(report);
  assert.match(md,/not a validated real-patient invoice benchmark/i);
  assert.match(md,/independent gold-standard annotation/i);
  assert.match(md,/credits were charged/i);
});
