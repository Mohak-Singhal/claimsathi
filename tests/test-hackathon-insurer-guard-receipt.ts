// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");
const {independentlyGuardedInsurerQuery}=require("../scripts/demo-hackathon-requirements");
const sha=s=>crypto.createHash("sha256").update(s).digest("hex");
const draft={outgoing_message:"Claimant: review fictional difference",
 query_draft:"Insurer: provide a source-backed itemized explanation",
 guard:{allowed:true,verdict:"safe",model:"Qwen/Qwen3Guard-Gen-4B"},
 query_guard:{allowed:true,verdict:"safe",model:"Qwen/Qwen3Guard-Gen-4B"}};
const receipts=[
 {message_id:"claimant-one",intended_recipient:"claimant",
  source_sha256:sha(draft.outgoing_message),
  guard:{allowed:true,model:"Qwen/Qwen3Guard-Gen-4B"}},
 {message_id:"insurer-two",intended_recipient:"insurer",
  source_sha256:sha(draft.query_draft),
  guard:{allowed:true,model:"Qwen/Qwen3Guard-Gen-4B"}}
];
test("independent insurer receipt checks recipient, exact draft hash and unique receipt identity",()=>{
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts),true);
 assert.equal(independentlyGuardedInsurerQuery({
  ...draft,query_draft:draft.outgoing_message},receipts),false);
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts.map(x=>({
  ...x,intended_recipient:"claimant"}))),false);
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts.map(x=>({
  ...x,message_id:"same"}))),false);
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts.map(x=>({
  ...x,source_sha256:sha("incorrect draft")}))),false);
});
test("separate safe claimant verdict cannot substitute an unsafe or absent insurer guard",()=>{
 assert.equal(independentlyGuardedInsurerQuery({
  ...draft,query_guard:null},receipts),false);
 assert.equal(independentlyGuardedInsurerQuery({
  ...draft,query_guard:{...draft.query_guard,allowed:false}},receipts),false);
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts.slice(0,1)),false);
 assert.equal(independentlyGuardedInsurerQuery(draft,receipts.map(x=>({
  ...x,guard:{...x.guard,allowed:false}}))),false);
});
