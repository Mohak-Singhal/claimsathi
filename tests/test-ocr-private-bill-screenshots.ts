// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {
 moneyCents,finalMoneyOnLine,scoreSelected,sourceKey,LABELS
}=require("../scripts/evaluate-private-bill-screenshots");
test("parse exact rupee and paise amounts without floating point or silently correcting negatives",()=>{
 assert.equal(moneyCents("108,171.19"),"10817119");
 assert.equal(moneyCents("0"),"0");
 assert.equal(moneyCents("-0.39"),"-39");
 assert.equal(moneyCents("73,700.00"),"7370000");
 assert.equal(moneyCents("amount unknown"),null);
 assert.equal(finalMoneyOnLine("Pharmacy charges 77 108,171.19"),"10817119");
 assert.equal(finalMoneyOnLine("Round amount -0.39"),"-39");
});
test("partially annotated row scorer requires same-line amount and does not reuse source lines",()=>{
 const gold=[
   {key:"medicine_one",anchor:"medicine",amount_paise:"5000"},
   {key:"medicine_two",anchor:"medicine",amount_paise:"5000"},
   {key:"medicine_return",anchor:"medicine return",amount_paise:"-1000"}
 ];
 const scores=scoreSelected("medicine 50.00\nmedicine return -10.00",gold);
 assert.equal(scores.expected,3);
 assert.equal(scores.exact_same_line_amount,2);
 assert.deepEqual(scores.unmatched_label_keys,["medicine_two"]);
 const swapped=scoreSelected("bed charges 200.00\nnursing charges 100.00",[
  {key:"bed_charges",anchor:"bed charges",amount_paise:"10000"},
  {key:"nursing_charges",anchor:"nursing charges",amount_paise:"20000"}
 ]);
 assert.equal(swapped.exact_same_line_amount,0);
});
test("only valid annotation key and integer paise are accepted",()=>{
 assert.throws(()=>scoreSelected("test 200",[{key:"patient 12",anchor:"test",amount_paise:"20000"}]),/GOLD_ROW_INVALID/);
 assert.throws(()=>scoreSelected("test 200",[{key:"test",anchor:"test",amount_paise:"2.00"}]),/GOLD_ROW_INVALID/);
});
test("classification separates billing images from clinical/insurance supporting documents",()=>{
 assert.equal(LABELS.length,23);
 assert.equal(LABELS.slice(1).filter(x=>x[1]==="BILL").length,13);
 assert.equal(LABELS.slice(1).filter(x=>x[1]==="SUPPORT").length,9);
 assert.equal(new Set(LABELS.slice(1).map(x=>x[0])).size,11);
 assert.ok(sourceKey("Screenshot 2026-12-01 at 4.14.04\u202fAM.png")<
   sourceKey("Screenshot 2026-12-01 at 4.18.44\u202fAM.png"));
});
