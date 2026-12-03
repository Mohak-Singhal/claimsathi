// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {CASES,getLastAmount,scoreRows,summarize}
  =require("../scripts/evaluate-indian-public-bill-ocr");
test("pinned Indian sample inputs explicitly exclude real patient data",()=>{
  assert.equal(CASES.length,3);
  assert.ok(CASES.every(x=>x.real_patient_bill===false));
  assert.ok(CASES.every(x=>/^[0-9a-f]{64}$/.test(x.sha256)));
  assert.ok(CASES.every(x=>x.rows.length>0));
  assert.equal(CASES.reduce((n,x)=>n+x.rows.length,0),19);
  assert.equal(CASES.reduce((n,x)=>n+x.totals.length,0),6);
});
test("all rupee amounts use exact integer paise arithmetic, including medicine returns",()=>{
  for(const [input,value]of [
    ["General Ward Charges 500 1 500","50000"],
    ["XXX medicine 50 2 100","10000"],
    ["XXX Medicine Return 50 1 -50","-5000"],
    ["Surgeon's fee 1 18,000 18,000","1800000"],
    ["Room / days 2 1,500.00 3,000.00","300000"],
    ["Total of all charges 48,500","4850000"],
  ])assert.equal(getLastAmount(input),value);
  assert.equal(getLastAmount("No amount here"),null);
});
test("same-line source description and exact last monetary token are both required",()=>{
  const labels=[{label:"ward",match:/ward bed/i,amount:"3600"},
    {label:"consult",match:/consultant charge/i,amount:"500"}];
  const good=scoreRows("Ward bed 3 days 1,200 3,600\nConsultant charge 500 1 500",labels);
  assert.equal(summarize(good).exact_description_and_amount,2);
  const swapped=scoreRows("Ward bed 3 days 1,200 500\nConsultant charge 500 1 3,600",labels);
  assert.equal(summarize(swapped).exact_description_and_amount,0);
});
test("duplicated OCR lines and omitted amounts cannot earn unverified credit",()=>{
  const labels=[{label:"medicine",match:/\bmedicine\b/i,reject:/return/i,amount:"100"},
    {label:"medicine_return",match:/medicine\s*return/i,amount:"-50"}];
  const result=scoreRows("medicine 50 2 100\nmedicine return 50 1 -50",labels);
  assert.equal(summarize(result).exact_description_and_amount,2);
  const wrong=scoreRows("medicine 50 2 100\nmedicine return 50 1 50",labels);
  assert.equal(summarize(wrong).exact_description_and_amount,1);
});
