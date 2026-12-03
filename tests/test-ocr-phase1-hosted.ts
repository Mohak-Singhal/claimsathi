// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),cp=require("node:child_process");
const {sourceRows,scoreHostedCghs}=require("../scripts/score-hosted-cghs");
const {amountMicro,formatMicro,paramsForQuote,readText}=require("../scripts/evaluate-ocr-phase1-hosted");
test("price parser works in integer microcredits without floating point or negative values",()=>{
  assert.equal(formatMicro(amountMicro("25")),"25.000000");
  assert.equal(formatMicro(amountMicro("186.42")),"186.420000");
  assert.equal(formatMicro(amountMicro("420.000000")),"420.000000");
  for(const value of ["-1","NaN","1e4","1.0000001","","420,000"])
    assert.throws(()=>amountMicro(value),/UNPRICED_CREDIT_QUOTE/);
  assert.equal(amountMicro("25.000000")+amountMicro("200.000000")+amountMicro("186.000000")<=amountMicro("420.000000"),true);
  assert.equal(amountMicro("1757.000000")>amountMicro("250"),true);
});
test("flat and Markdown table renderings accept only exact source code and three printed amounts",()=>{
  const original=[
    "25 LB022 Bone marrow test 298 350 350 Laboratory Investigation",
    "| 26 | LB023 | Bone marrow smear | 680 | 800 | 800 | Laboratory Investigation |",
    "<tr><td>27</td><td>LB024</td><td>Some test</td><td>10,200</td><td>12000</td><td>12000</td></tr>"
  ].join("\n");
  const score=scoreHostedCghs(original);
  assert.equal(score.recognized_source_codes,3);
  assert.equal(score.exact_complete_rate_rows,3);
  assert.equal(score.exact_monetary_cells,9);
  assert.equal(score.expected_source_rows,25);
  assert.equal(score.exact_row_recall,3/25);
});
test("never repair OCR O/0 codes, missing rate cells, spurious prices or duplicates",()=>{
  const source=[
    "LB022 marrow 298 350 350",
    "LB022 marrow 298 350 350",
    "LBO23 marrow 680 800 800",
    "LB024 marrow 10200 12000",
    "LB025 sample 3 247 290 290",
    "LB026 test 85 100 100"
  ].join("\n");
  const s=scoreHostedCghs(source);
  assert.equal(s.exact_complete_rate_rows,1);
  assert.equal(s.duplicate_code_lines,1);
  assert.ok(s.alias_tokens_not_accepted.includes("LBO23"));
  assert.equal(s.by_row.find(r=>r.code==="LB022").status,"DUPLICATE_CODE_AMBIGUOUS");
  assert.equal(s.by_row.find(r=>r.code==="LB024").status,"NUMERIC_CONTEXT_NOT_THREE_TOKENS");
  assert.equal(s.by_row.find(r=>r.code==="LB025").status,"NUMERIC_CONTEXT_NOT_THREE_TOKENS");
});
test("production quote params match SDK documented extract params",()=>{
  assert.deepEqual(paramsForQuote({labels:[],adapterOptions:{task:"<OCR>"}}),{
    labels:[],options:{task:"<OCR>"}});
  assert.deepEqual(paramsForQuote({labels:[]}),{labels:[]});
});
test("response decoder does not stringify arbitrary private provider metadata into OCR text",()=>{
  assert.equal(readText({data:{markdown:" public pricing\n"}})," public pricing\n");
  assert.equal(readText({data:{pages:[{markdown:"a"},{text:"b"}]}}),"a\nb");
  assert.equal(readText({entities:[{text:"tariff"}]}),"tariff");
  assert.equal(readText({data:{unrelatedSecret:"secret"}}),"");
});
test("genuine original government source reference is correctly recovered by exact scanner",()=>{
  const source="work/ocr-upgrade/indian-cghs-2025.pdf";
  const output=cp.execFileSync("pdftotext",["-f","8","-l","8","-layout",source,"-"],
    {timeout:20000,encoding:"utf8"});
  const comparison=scoreHostedCghs(output);
  assert.equal(comparison.exact_complete_rate_rows,25);
  assert.equal(comparison.exact_monetary_cells,75);
  assert.equal(sourceRows(output).rows.size,25);
  assert.equal(fs.existsSync(source),true);
});
