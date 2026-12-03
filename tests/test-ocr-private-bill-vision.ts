// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const {aggregate}=require("../scripts/evaluate-private-bill-vision");
function row(id,sr,fr,candidates=0){
 return {page_id:id,run:{
   selected_charge_lines:{expected:sr[1],exact_same_line_amount:sr[0]},
   selected_financial_summaries:{expected:fr[1],exact_same_line_amount:fr[0]},
   parser_unverified_item_candidates:candidates
 }};
}
test("Vision aggregate uses exact frozen page denominators, never model candidate counts",()=>{
 const v=aggregate([row("p01",[12,12],[3,4],120),row("p04",[9,9],[6,7],500)]);
 assert.equal(v.selected_charge_matches,21);
 assert.equal(v.selected_charge_expected,21);
 assert.equal(v.selected_financial_summary_matches,9);
 assert.equal(v.selected_financial_summary_expected,11);
 assert.equal(v.parser_unverified_item_candidates,620);
 assert.equal(v.no_full_invoice_accuracy_claim,true);
});
test("Missing or unscored references do not become successes",()=>{
 const v=aggregate([{page_id:"clinical",run:{parser_unverified_item_candidates:5}},
    row("bill",[0,2],[0,3])]);
 assert.equal(v.pages_processed,2);
 assert.equal(v.selected_charge_expected,2);
 assert.equal(v.selected_charge_matches,0);
 assert.equal(v.selected_financial_summary_expected,3);
 assert.equal(v.selected_financial_summary_matches,0);
});
test("Native Vision source is offline, emits OCR to stdout and has no automatic hosted fallback",()=>{
 const fs=require("node:fs"),path=require("node:path");
 const source=fs.readFileSync(path.join(PROJECT_ROOT,"scripts/local-vision-ocr.swift"),"utf8");
 assert.match(source,/import Vision/);
 assert.match(source,/VNRecognizeTextRequest/);
 assert.match(source,/FileHandle\.standardOutput/);
 assert.doesNotMatch(source,/URLSession|https?:\/\/|SIEClient|fetch\(/);
 assert.doesNotMatch(source,/write\(to:|createFile|FileManager\.default\.create/);
});
