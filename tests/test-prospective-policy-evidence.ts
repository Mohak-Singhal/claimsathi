// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {benchmark,load,select,citationValid,reviewQuestion,sign}=
 require("../src/prospective-policy-evidence");
const {policyIntegrityValid,retrieveClauses}=require("../src/policy-fulltext");
const root=PROJECT_ROOT;
test("two different fictional policy editions are source-hashed and have distinct amounts",()=>{
 const {corpus,policies}=load();
 assert.equal(corpus.no_real_insurer_policy,true);
 assert.equal(corpus.source_urls_are_placeholder_invalid_domains,true);
 assert.equal(policies.length,2);
 assert.notEqual(policies[0].document_hash,policies[1].document_hash);
 assert.match(policies[0].pages[0].text,/INR 4500/);
 assert.match(policies[1].pages[0].text,/INR 3000/);
 assert.ok(policies.every(p=>policyIntegrityValid(p)));
});
test("heldout authored 15 questions execute and preserve all expected outcomes",()=>{
 const b=benchmark();
 assert.equal(b.reviewed_queries,15);
 assert.equal(b.expected_status_matches,15);
 assert.equal(b.expected_status_mismatches,0);
 assert.equal(b.recall_at_5_measured,1);
 assert.equal(b.citation_invalid_count,0);
 assert.equal(b.wrong_edition_candidate_count,0);
 assert.equal(b.new_hosted_sie_calls,0);
 assert.equal(b.coverage_decisions_generated,0);
 assert.equal(b.real_policy_decision_accuracy_measured,false);
});
test("intentionally contradictory home oxygen wording is surfaced as conflict hold",()=>{
 const {policies}=load();
 const q=reviewQuestion({policies,version:"2026-B",
  query:"home oxygen concentrator equipment eligible after discharge",
  anchor:"home oxygen concentrator"});
 assert.equal(q.status,"CONFLICTING_SOURCE_EVIDENCE_HOLD");
 assert.equal(q.conflicting_positive_negative_for_same_topic,true);
 assert.deepEqual(q.passage_signs.map(s=>s.editorial_wording_classification).sort(),
  ["NEGATIVE","POSITIVE"]);
 assert.equal(q.human_policy_expert_required,true);
 assert.equal(q.insurer_payable_paise,null);
 assert.equal(q.external_messages_sent,0);
});
test("exact edition hash prevents 2026-B clauses leaking into 2026-A review",()=>{
 const {policies}=load();
 const q=reviewQuestion({policies,version:"2026-A",query:"room accommodation limit"});
 assert.equal(q.status,"HUMAN_REVIEW_REQUIRED");
 assert.ok(q.candidates.length>=1);
 assert.ok(q.candidates.every(x=>x.source_version==="2026-A"));
 assert.equal(q.candidates[0].citation_verified,true);
});
test("wrong policy edition or document hash is an evidence gap",()=>{
 const {policies}=load();
 for(const options of [
  {version:"2027-C-MISSING",query:"room limit"},
  {version:"2026-B",query:"room limit",tamper_identity:true}
 ]){
  const r=reviewQuestion({policies,...options});
  assert.equal(r.status,"EVIDENCE_GAP");
  assert.equal(r.candidates.length,0);
  assert.equal(r.insurer_payable_paise,null);
 }
});
test("source quotation citations are verified against actual page offsets",()=>{
 const {policies}=load();
 const r=retrieveClauses(policies,select(policies[0]),"resident medical officer visit fees");
 assert.ok(r.candidates.length>=1);
 assert.ok(r.candidates.every(c=>citationValid(c,policies)));
 const top=r.candidates[0];
 assert.equal(citationValid({...top,source:{...top.source,start_offset:top.source.start_offset+1}},policies),false);
 assert.equal(citationValid({...top,source:{...top.source,document_hash:"0".repeat(64)}},policies),false);
 assert.equal(citationValid({...top,passage:"Invented insurance payable is guaranteed."},policies),false);
});
test("mutating a policy page after hashing invalidates the candidate source",()=>{
 const {policies}=load();
 const mutated=structuredClone(policies[0]);
 mutated.pages[0].text=mutated.pages[0].text.replace("4500","9500");
 assert.equal(policyIntegrityValid(mutated),false);
 const q=reviewQuestion({policies:[mutated,policies[1]],
  version:"2026-A",query:"room accommodation limit"});
 assert.equal(q.status,"EVIDENCE_GAP");
});
test("unsupported queries and blank questions refuse policy conclusions",()=>{
 const {policies}=load();
 for(const query of ["quantum levitation teleportation benefit",""]){
  const q=reviewQuestion({policies,version:"2026-A",query});
  assert.equal(q.status,"EVIDENCE_GAP");
  assert.equal(q.automatic_coverage_decision,null);
  assert.equal(q.insurer_payable_paise,null);
 }
});
test("direct lexical polarity flags are not used to auto decide insurer coverage",()=>{
 assert.equal(sign("This home oxygen device is eligible for fictional reimbursement"),"POSITIVE");
 assert.equal(sign("This home oxygen device is not reimbursable"),"NEGATIVE");
 assert.equal(sign("Provider must check the exact policy schedule"),"UNDETERMINED");
 for(const row of benchmark().rows){
  assert.equal(row.automatic_coverage_decision,null);
  assert.equal(row.human_policy_expert_required,true);
 }
});
test("frozen fictional policy evaluation matches newly executed source evidence",()=>{
 const saved=JSON.parse(fs.readFileSync(path.join(root,"docs/hackathon-submission/prospective-fictional-policy-results.json"),"utf8"));
 assert.deepEqual(saved,benchmark());
});
