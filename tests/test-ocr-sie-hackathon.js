"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {toMicro,fmt,outputText,amountRegex,scoreSynthetic}
 =require("../scripts/evaluate-sie-hackathon-bill");
test("SIE invoice quote arithmetic uses exact integer microcredits",()=>{
 assert.equal(toMicro("186"),186000000n);
 assert.equal(toMicro("186.000001"),186000001n);
 assert.equal(fmt(200000000n),"200.000000");
 assert.equal(fmt(toMicro("0.123456")),"0.123456");
 for(const x of ["?","-1","1.1234567","1e2",null,undefined])
  assert.throws(()=>toMicro(x),/UNPRICED_CREDIT_QUOTE/);
});
test("fictional INR row scoring checks same-line descriptions and amounts",()=>{
 const gold={
   rows:[{label:"General ward bed",total_inr:5400},
         {label:"Medicines and pharmacy",total_inr:2430}],
   financial:{subtotal:7830,discount:500,tax:0,
      grand_total:7330,advance:5000,balance_due:2330}
 };
 const accurate=[
  "| General ward bed | 3 | 1,800.00 | 5,400.00 |",
  "| Medicines and pharmacy | 1 | 2,430.00 | 2,430.00 |",
  "SUBTOTAL 7,830.00","DISCOUNT 500.00","TAX 0.00",
  "GRAND TOTAL 7,330.00","ADVANCE PAID 5,000.00",
  "BALANCE DUE 2,330.00"
 ].join("\n");
 const exact=scoreSynthetic(accurate,gold);
 assert.equal(exact.rows_exact_same_line,2);
 assert.equal(exact.financial_fields_exact_same_line,6);
 assert.equal(exact.independently_annotated,false);
 const swapped=accurate.replace("5,400.00 |","6,400.00 |")
    .replace("GRAND TOTAL 7,330.00","GRAND TOTAL 9,330.00");
 const error=scoreSynthetic(swapped,gold);
 assert.equal(error.rows_exact_same_line,1);
 assert.equal(error.financial_fields_exact_same_line,5);
});
test("amount matching prevents partial digits, invented totals and exponential notation",()=>{
 assert.equal(amountRegex(1200).test("service 1,200.00"),true);
 assert.equal(amountRegex(1200).test("service 12,000.00"),false);
 assert.equal(amountRegex(500).test("service 5,000.00"),false);
 assert.equal(amountRegex(0).test("TAX 0.00"),true);
});
test("SIE OCR output can be text, markdown or page markdown, without native Apple runtime",()=>{
 assert.equal(outputText({data:{markdown:"| table |"}}),"| table |");
 assert.equal(outputText({data:{text:"OCR lines"}}),"OCR lines");
 assert.equal(outputText({data:{pages:[{markdown:"one"},{text:"two"}]}}),"one\ntwo");
 assert.equal(outputText({data:{}}),"");
});
