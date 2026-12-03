// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Exact CGHS service-code + printed 3-column integer-rupee benchmark.
// Accept text/Markdown/HTML line rendering; abstain on missing, duplicate,
// mixed numeric context, or unverified OCR aliases. No source-based correction.
const { TRUTH } = require("./evaluate-indian-cghs-rates");
const RE = /\b(LB0(?:2[2-9]|3\d|4[0-6]))\b/g;
const LOOSE = /\b(LB[0O](?:2[2-9]|3\d|4[0-6]))\b/g;
function sourceRows(raw) {
  const normalized = String(raw || "")
    .replace(/<\/tr\s*>/gi,"\n").replace(/<\/t[dh]\s*>/gi," | ")
    .replace(/<[^>]*>/g," ")
    .replace(/\r\n?/g,"\n");
  const result = new Map();
  const aliases = new Set();
  const extraCodes = new Set();
  let duplicateCount = 0;
  for (const original of normalized.split("\n")) {
    const line = original.trim();
    for (const alias of line.matchAll(LOOSE)) {
      if (alias[1].includes("O")) aliases.add(alias[1]);
    }
    const codes=[...line.matchAll(RE)];
    if (!codes.length) continue;
    if (codes.length !== 1) {
      for (const code of codes) extraCodes.add(code[1]);
      continue;
    }
    const code = codes[0][1];
    if (result.has(code)) { result.set(code,{duplicate:true});duplicateCount++;continue; }
    const tail=line.slice(codes[0].index+code.length);
    // Look for one *uninterrupted group of three numeric source tokens*,
    // not arbitrary numerals within investigation names ("11 Cells Panel").
    // Four adjacent numbers, competing groups, or split cells abstain.
    const groups=[],active=[];
    const flush=()=>{if(active.length)groups.push([...active]);active.length=0;};
    for (const token of tail.split(/[\s|]+/u).filter(Boolean)) {
      const match=/^(?:₹)?(\d{1,3}(?:,\d{2})*,\d{3}|\d{1,6})(?:\.00)?$/u.exec(token);
      if(match)active.push(Number(match[1].replace(/,/g,"")));
      else if(token!=="₹")flush();
    }
    flush();
    const triples=groups.filter(g=>g.length===3);
    const numbers=triples.length===1&&groups.filter(g=>g.length>3).length===0?
      triples[0]:null;
    result.set(code,{raw_amounts:numbers,
      numeric_group_lengths:groups.map(g=>g.length),
      exact_read_order:Boolean(numbers),
      raw_line:original});
  }
  return {rows:result, aliases:[...aliases], ambiguous_code_lines:[...extraCodes],
    duplicate_code_lines:duplicateCount};
}
function scoreHostedCghs(text) {
  const parsed=sourceRows(text);
  const rows=TRUTH.map(([code,...expected])=>{
    const value=parsed.rows.get(code), actual=value?.raw_amounts||null;
    const correct=Boolean(!value?.duplicate&&actual&&
      expected.every((v,i)=>actual[i]===v));
    return {code, expected, actual, raw_code_detected:!!value,
      exactly_three_numeric_source_tokens:!!value?.exact_read_order,
      exact_three_rate_values:correct,
      matching_cells:actual?expected.map((v,i)=>Number(actual[i]===v)): [0,0,0],
      status:!value?"SOURCE_CODE_MISSING":value.duplicate?"DUPLICATE_CODE_AMBIGUOUS":
        !actual?"NUMERIC_CONTEXT_NOT_THREE_TOKENS":
        correct?"EXACT_PRINTED_CODE_AND_RATES":"RATE_VALUE_MISMATCH" };
  });
  return {expected_source_rows:rows.length,
    recognized_source_codes:rows.filter(r=>r.raw_code_detected).length,
    exact_complete_rate_rows:rows.filter(r=>r.exact_three_rate_values).length,
    exact_monetary_cells:rows.reduce((n,r)=>n+r.matching_cells.reduce((a,b)=>a+b,0),0),
    expected_monetary_cells:rows.length*3,
    exact_row_recall:rows.filter(r=>r.exact_three_rate_values).length/rows.length,
    exact_cell_recall:rows.reduce((n,r)=>n+r.matching_cells.reduce((a,b)=>a+b,0),0)/(rows.length*3),
    duplicate_code_lines:parsed.duplicate_code_lines,
    alias_tokens_not_accepted:parsed.aliases,
    ambiguous_code_lines:parsed.ambiguous_code_lines,
    by_row:rows};
}
module.exports={sourceRows,scoreHostedCghs};
