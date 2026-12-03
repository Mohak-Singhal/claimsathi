// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseTesseractTsv, parseCghsCode, reconstructSpatialRateRows } = require("../src/ocr-spatial");
const { reconstructInvoiceTableCandidates } = require("../src/ocr-spatial-invoice");
const { buildTypedBillProposal } = require("../src/ocr-pipeline");
const header = "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";
const word = (x,y,text,c=90) =>
  ["5","1","1","1","1","1",x,y,Math.max(text.length*8,12),12,c,text].join("\t");
test("TSV word geometry retains original code/amount boxes and calibrated range only", () => {
  const data = [header, word(20,20,"LBO25_|",61),word(400,20,"247"),word(500,20,"290"),word(600,20,"290")].join("\n");
  const words = parseTesseractTsv(data, { imageWidth:800, imageHeight:500 });
  const r = reconstructSpatialRateRows(words, {imageWidth:800,imageHeight:500});
  assert.equal(r.rows.length,1);
  assert.equal(r.rows[0].raw_code,"LBO25");
  assert.equal(r.rows[0].proposed_code,"LB025");
  assert.deepEqual(r.rows[0].amount_strings,["247","290","290"]);
  assert.equal(r.rows[0].status,"CODE_ALIAS_AND_SOURCE_IMAGE_REVIEW_REQUIRED");
  assert.deepEqual(r.rows[0].amount_bboxes[1],[500,20,524,32]);
  assert.equal(r.review_required,true);
  assert.equal(r.rows[0].raw_tokens[0],"LBO25_|");
  assert.throws(()=>parseTesseractTsv("bad headers", {imageWidth:800,imageHeight:500}),/HEADER_INVALID/);
});
test("ambiguous, duplicate, and missing cell groups abstain without number repair", () => {
  const tsv=[header,word(30,20,"LB022"),word(400,20,"298"),word(500,20,"350"),
    word(30,65,"LB022"),word(400,65,"680"),word(500,65,"800"),word(600,65,"800")].join("\n");
  const r=reconstructSpatialRateRows(parseTesseractTsv(tsv,{imageWidth:800,imageHeight:500}),
    {imageWidth:800,imageHeight:500});
  assert.equal(r.rows[0].amount_strings,null);
  assert.equal(r.rows[0].status,"MISSING_OR_AMBIGUOUS_RATE_CELLS");
  assert.equal(r.rows[1].duplicate_code,true);
  assert.equal(r.rows[1].status,"DUPLICATE_SOURCE_CODE_REVIEW_REQUIRED");
  assert.equal(parseCghsCode("LBX22"),null);
  assert.equal(parseCghsCode("LB022").code_status,"SOURCE_TOKEN_EXACT");
});
test("geometry-only invoice candidates remain separate from deterministic financial rows", () => {
  const blocks=[];
  for (const [y, tokens] of [
    [10, ["Item","Qty","Rate","Discount","Tax","Amount"]],
    [40, ["CBC","2","300.00","0.00","0.00","600.00"]]
  ]) {
    for (let col=0;col<tokens.length;col++) {
      blocks.push({text: tokens[col], bbox:[col*140+5,y,col*140+95,y+20]});
    }
  }
  const source = "OCR text missed the CBC table row; total requires review.";
  const doc = { id:"invoice", sha256:"a".repeat(64), mime_type:"image/png",
    extraction:{engine:"test-spatial"}, page_count:1, pages:[{
      page_number:1, physical_page:null, text:source, markdown:source,
      blocks, confidence:null, extraction_method:"untrusted-ocr"
    }] };
  const candidates=reconstructInvoiceTableCandidates(doc);
  assert.equal(candidates.candidates.length,1);
  const item=candidates.candidates[0];
  assert.equal(item.raw_values.description,"CBC");
  assert.equal(item.raw_values.total,"600.00");
  assert.equal(item.possible_total_paise,"60000");
  assert.equal(item.source_quote_is_contiguous,false);
  assert.equal(item.source_verified,false);
  assert.equal(item.human_confirmed,false);
  const proposal=buildTypedBillProposal(doc);
  assert.equal(proposal.structured_proposal.line_items.length,0);
  assert.equal(proposal.structured_proposal.spatial_word_candidates.length,1);
  assert.equal(proposal.validation.source_verified,false);
});
test("malformed source boxes cannot become review candidates", () => {
  const doc={id:"s",sha256:"a".repeat(64),pages:[{page_number:1,
    blocks:[{text:"Item",bbox:[3,4,1,5]}, {text:"Total",bbox:[1,2,3,5]}]}]};
  assert.equal(reconstructInvoiceTableCandidates(doc).candidates.length,0);
  assert.throws(()=>reconstructInvoiceTableCandidates(null),/DOCUMENT_REQUIRED/);
});