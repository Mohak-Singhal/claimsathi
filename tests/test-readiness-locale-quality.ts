// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {label,buildReadiness,localizedReadiness}=require("../src/claim-readiness");
const {translationRequest,decodeTranslation}=require("../src/readiness-translation");
const {scanPII}=require("../src/privacy-screen");
const keys=Object.keys(label);
const technicalWords=/\b(?:OCR|SIE|UIN|policy|bill|ICU|claim|original|review|rescan)\b/i;
test("all 13 generic checklist actions have aligned English, Hindi and Hinglish",()=>{
 assert.equal(keys.length,13);
 for(const key of keys){
  const values=label[key];
  assert.equal(values.length,3,key);
  assert.ok(values.every(v=>typeof v==="string"&&v.length>=12&&v.length<=230),key);
  assert.ok(/[A-Za-z]/.test(values[0]),key+" English");
  assert.ok(/[\u0900-\u097F]/.test(values[1]),key+" Hindi");
  assert.ok(/[A-Za-z]/.test(values[2]),key+" Hinglish");
  assert.ok(!/[\u0900-\u097F]/.test(values[2]),key+" Hinglish must use Latin");
  assert.ok(!scanPII(values.join(" ")).detected,key+" fixed copy must not contain sensitive identifiers");
  assert.ok(!/\b(?:guaranteed|100%|reimbursed|covered|eligible|payout\s+approved)\b/i.test(values.join(" ")),key+" no automatic outcome");
 }
});
test("every code has one-to-one language mapping and source text is preserved",()=>{
 const claim={documents:[]};
 const first=buildReadiness(claim);
 for(const locale of ["en","hi","hinglish"]){
  const out=localizedReadiness(first,locale);
  assert.deepEqual(out.items.map(i=>i.code),first.checks.map(c=>c.code));
  assert.ok(out.items.every(item=>item.original===label[item.code][0]));
  assert.ok(out.items.every(item=>item.translated===label[item.code][{en:0,hi:1,hinglish:2}[locale]]));
  assert.equal(out.source_document_text_unchanged,true);
  assert.equal(out.translation_quality,"FIXED_HUMAN_REVIEW_REQUIRED");
 }
});
test("model translations cannot introduce a PII value or drop an action silently",()=>{
 const readiness=buildReadiness({documents:[]});
 const {codes,originals}=translationRequest(readiness,"hi","mock/translation");
 const lines=codes.map((_,i)=>(i+1)+". अस्पताल दस्तावेज़ जाँच करें").join("\n");
 const accepted=decodeTranslation(lines,codes,originals);
 assert.equal(accepted.length,codes.length);
 assert.ok(accepted.every(item=>item.verified===false));
 const injected=lines.replace("अस्पताल दस्तावेज़ जाँच करें","Call 9876543210 for results");
 assert.equal(decodeTranslation(injected,codes,originals),null);
 const fewer=lines.split("\n").slice(1).join("\n");
 assert.equal(decodeTranslation(fewer,codes,originals),null);
});
test("localization never promises insurer approval or an automatically payable claim",()=>{
 for(const key of keys){
  const variants=label[key];
  assert.ok(!/automatic approval|guaranteed payout|insurer has approved/i.test(variants.join(" ")),key);
  assert.ok(variants[0]!==variants[1]&&variants[0]!==variants[2],key);
 }
});
