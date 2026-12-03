// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {validateCorpus,literalEvidence}=require("../scripts/benchmark-sie-fictional-heldout");
test("synthetic prospective image manifests pin exactly twelve held-out image hashes",()=>{
 const {items,manifest_hash}=validateCorpus();
 assert.equal(items.length,12);
 assert.match(manifest_hash,/^[0-9a-f]{64}$/);
 assert.ok(items.every(c=>c.split==="heldout"&&c.source_file.endsWith(".png")));
});
test("literal OCR evidence benchmark distinguishes exact source pairs from unmatched text",()=>{
 const sample={invoice_reference:"FS/H/26-101",total_rupees:"8666.00",
  items:[{description:"ROOM CHARGE",amount_rupees:"889.00"},
   {description:"RMO VIS CHG",amount_rupees:"1009.00"}]};
 const good=literalEvidence("Bill ref FS/H/26-101\nROOM CHARGE 889.00\nRMO VIS CHG 1,009.00\nTOTAL 8,666.00",sample);
 assert.equal(good.invoice_reference_literal_present,true);
 assert.equal(good.total_literal_present,true);
 assert.equal(good.contiguous_line_amount_pairs,2);
 const bad=literalEvidence("Bill ref FS/H/26-101\nROOM CHARGE 888.00\nTOTAL 8666.00",sample);
 assert.equal(bad.contiguous_line_amount_pairs,0);
});
test("prospective live hosted benchmark is inert by default and dry-run never accesses SIE",()=>{
 const r=spawnSync(process.execPath,[
  "scripts/benchmark-sie-fictional-heldout.js","--dry-run"
 ],{cwd:PROJECT_ROOT,encoding:"utf8",timeout:10000,
   env:{PATH:process.env.PATH,HOME:process.env.HOME}});
 assert.equal(r.status,0,r.stderr);
 const value=JSON.parse(r.stdout);
 assert.equal(value.paid_calls,0);
 assert.equal(value.examples,12);
 assert.equal(value.synthetic_only,true);
});
