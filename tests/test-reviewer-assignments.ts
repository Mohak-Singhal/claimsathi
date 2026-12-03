// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {generateAssignments,checkPlan,validateSubmissions,createAdjudicationPackets,assembleAnnotations}=require("../src/reviewer-assignments");

function manifest(){return {schema_version:"1.0",synthetic_only:true,purpose:"prospective_expense_terminology",split:"new_blind",cases:Array.from({length:42},(_,i)=>({id:`review-${String(i+1).padStart(3,"0")}`,query:`Synthetic reviewer exercise for unseen hospital bill item ${i+1}`}))};}
function submit(packet,category="diagnostics") {return {...packet,items:packet.items.map(item=>({...item,category,note:"Classified using the synthetic expense taxonomy.",independently_reviewed:true}))};}
function setup(){const m=manifest();const roster={schema_version:"1.0",reviewers:["reviewer-a","reviewer-b","reviewer-c"]};return {m,...generateAssignments(m,roster)};}

test("assignment plan gives each case distinct blind reviewers and keeps adjudicator packet sealed",()=>{
  const {m,plan,packets,sealed_adjudicator_packets}=setup();
  assert.equal(checkPlan(plan,m),true);
  assert.equal(plan.credentials_verified,false);
  assert.equal(plan.independence_verified,false);
  assert.equal(plan.assignments.length,42);
  assert.ok(plan.assignments.every(a=>new Set(Object.values(a.roles).map(r=>r.reviewer_id)).size===3));
  assert.ok(packets.every(p=>p.items.every(i=>i.role!=="adjudication")));
  assert.ok(sealed_adjudicator_packets.every(p=>p.items.every(i=>i.role==="adjudication")));
});
test("valid double review assembles annotation contract while identity stays unverified",()=>{
  const {m,plan,packets}=setup();
  const submissions=packets.map(p=>submit(p));
  const checked=validateSubmissions(plan,m,submissions);
  assert.deepEqual(checked.disagreements,[]);
  const annotations=assembleAnnotations(plan,m,submissions);
  assert.equal(annotations.protocol,"EXTERNAL_DUAL_REVIEW_TERMINOLOGY");
  assert.equal(annotations.annotations.length,42);
});
test("bad token, missing independent review, duplicate assignment, and unverified roster fail closed",()=>{
  const {m,plan,packets}=setup();
  const badToken=packets.map(p=>submit(p));
  badToken[0].items[0].token="0".repeat(64);
  assert.throws(()=>validateSubmissions(plan,m,badToken),/token/);
  const missingReview=packets.map(p=>submit(p));
  missingReview[0].items[0].independently_reviewed=false;
  assert.throws(()=>validateSubmissions(plan,m,missingReview),/independent-review statement/);
  assert.throws(()=>generateAssignments(m,{schema_version:"1.0",reviewers:["same","same","third"]}),/unique/);
});
test("disagreement routes only the case to a sealed third reviewer and rejects premature adjudication",()=>{
  const {m,plan,packets,sealed_adjudicator_packets}=setup();
  const submissions=packets.map(p=>submit(p));
  const target=m.cases[0].id;
  const second=submissions.flatMap(p=>p.items).find(x=>x.id===target&&x.role==="reviewer_b");
  second.category="medicines";
  let adjudication=createAdjudicationPackets(plan,m,submissions);
  assert.deepEqual(adjudication.disagreements,[target]);
  assert.equal(Object.hasOwn(adjudication,"primary_categories"),false);
  const sealed=sealed_adjudicator_packets.flatMap(p=>p.items).filter(x=>x.id===target);
  assert.equal(sealed.length,1);
  assert.equal(sealed[0].category,null);
  const thirdPacket=sealed_adjudicator_packets.find(p=>p.items.some(x=>x.id===target));
  assert.ok(thirdPacket);
  const disputedOnly={...thirdPacket,items:thirdPacket.items.filter(x=>x.id===target)};
  const filled=submit(disputedOnly,"diagnostics");
  submissions.push(filled);
  const final=validateSubmissions(plan,m,submissions);
  assert.deepEqual(final.disagreements,[target]);
  const labels=assembleAnnotations(plan,m,submissions);
  assert.equal(labels.annotations[0].final_category,"diagnostics");
});
