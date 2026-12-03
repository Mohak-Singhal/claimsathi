// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { recordFact, crosscheckFact, summarizeEvidence } = require("../src/source-evidence");
const { PROFILE } = require("../src/policy-rules");
const SHA = (c) => c.repeat(64);
function fixture(uin = PROFILE.uin) {
  return { confirmed: { uin }, documents: [
    {id:"bill", kind:"hospital_bill", mime_type:"text/plain", sha256:SHA("a"),
      text_content:"SYNTHETIC BILL\nROOM RENT 600.00\nTotal: INR 1200.00\n"},
    {id:"sched", kind:"policy_schedule", mime_type:"text/plain", sha256:SHA("b"),
      text_content:"Synthetic UIN "+uin+"\nRoom allowed: 400.00 per day\n"},
    {id:"ocr", kind:"hospital_bill", mime_type:"application/pdf", sha256:SHA("c"),
      extraction:{ text:"Synthetic OCR Amount 250.00 on uploaded bill" }},
    {id:"unreadable", kind:"hospital_bill", mime_type:"application/pdf", sha256:SHA("d")},
  ] };
}
const event=()=> "2026-11-30T10:00:00.000Z";
function billFact() {return {
  fact_key:"hospital.actual_room_daily_rate", value:"600.00",
  source_document_id:"bill", source_sha256:SHA("a"),
  source_quote:"ROOM RENT 600.00", claimant_acknowledged:true,
};}
function store(claim, value=billFact(), id="evt1") {return recordFact(claim,value,id,event());}
test("literal uploaded text anchored against source ID, kind and SHA; still not authenticated",()=>{
  const claim=fixture();
  const out=store(claim);
  assert.equal(out.status,"AWAITING_HUMAN_CROSSCHECK");
  assert.equal(out.record.source_text_anchor,"EXACT_TEXT_MATCHED_NOT_AUTHENTICATED");
  assert.equal(out.record.source_text_origin,"CLAIMANT_UPLOADED_PLAIN_TEXT");
  assert.equal(out.record.reviewer,null);
  const summary=summarizeEvidence(claim);
  assert.equal(summary.status,"INPUTS_IN_HUMAN_REVIEW");
  assert.equal(summary.items.length,1);
  assert.equal(summary.policy_adjudication_allowed,false);
  assert.equal(summary.estimated_payable_paise,null);
  assert.equal(summary.qualified_insurance_signoff,false);
});
test("human crosscheck is explicit, self-declared and never professional signoff",()=>{
  const claim=fixture();
  store(claim);
  const fail=crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt1",
    decision:"matches_source",reviewer_role:"advisor",reviewer_note:"x"},"evt2",event());
  assert.equal(fail.code,"REVIEW_NOTE_REQUIRED");
  const out=crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt1",
    decision:"matches_source",reviewer_role:"advisor",reviewer_note:"Compared this exact line in the uploaded text."},"evt2",event());
  assert.equal(out.status,"HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED");
  assert.equal(out.record.reviewer.credential_verified,false);
  assert.equal(summarizeEvidence(claim).estimated_payable_paise,null);
  assert.equal(summarizeEvidence(claim).policy_adjudication_allowed,false);
});
test("stale revisions and disputes require re-entry and cannot become source truth",()=>{
  const claim=fixture();
  store(claim);
  const stale=crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt0",
    decision:"matches_source",reviewer_role:"claimant",reviewer_note:"Compared this exact source quote."},"evt2",event());
  assert.equal(stale.code,"STALE_FACT_REVISION");
  const dispute=crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt1",
    decision:"disputed",reviewer_role:"claimant",reviewer_note:"This source amount was entered incorrectly."},"evt2",event());
  assert.equal(dispute.status,"HELD_DISPUTED");
  assert.equal(crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt1",
    decision:"matches_source",reviewer_role:"claimant",reviewer_note:"Changed my mind about this."},"evt3",event()).code,"PENDING_FACT_REQUIRED");
  assert.equal(store(claim).status,"AWAITING_HUMAN_CROSSCHECK");
});
test("quote, value, document kind, hash and missing text each fail closed",()=>{
  const scenarios=[
    [{...billFact(),source_sha256:SHA("f")},"SOURCE_ID_KIND_OR_HASH_MISMATCH"],
    [{...billFact(),source_document_id:"sched",source_sha256:SHA("b")},"SOURCE_ID_KIND_OR_HASH_MISMATCH"],
    [{...billFact(),source_document_id:"unreadable",source_sha256:SHA("d")},"READABLE_TEXT_REQUIRED"],
    [{...billFact(),source_quote:"NOT IN THE BILL 600.00"},"QUOTE_NOT_FOUND_IN_SOURCE"],
    [{...billFact(),value:"700.00"},"VALUE_NOT_PRESENT_IN_QUOTE"],
    [{...billFact(),claimant_acknowledged:false},"ACKNOWLEDGMENT_REQUIRED"],
    [{...billFact(),source_quote:" "},"VALUE_OR_QUOTE_INVALID"],
  ];
  for(const [input,code] of scenarios){
    const claim=fixture(),out=store(claim,input);
    assert.equal(out.code,code);
    assert.equal(claim.financial_context,undefined);
  }
});
test("untrusted OCR text may be anchored but must remain identified as model extraction",()=>{
  const claim=fixture();
  const out=store(claim,{...billFact(),value:"250.00",
    source_document_id:"ocr",source_sha256:SHA("c"),
    source_quote:"Synthetic OCR Amount 250.00"});
  assert.equal(out.record.source_text_origin,"MODEL_EXTRACTED_TEXT_UNVERIFIED");
  assert.equal(out.record.status,"AWAITING_HUMAN_CROSSCHECK");
});
test("exact policy UIN, supported fact contract and reviewer-qualification guard",()=>{
  assert.equal(store(fixture("HDFHLIP26058V082526")).code,"POLICY_IDENTITY_HOLD");
  const conflict=fixture();
  conflict.documents[1].text_content="Synthetic UIN HDFHLIP26058V082526";
  assert.equal(store(conflict).code,"POLICY_IDENTITY_HOLD");
  const endorsement=fixture();
  endorsement.documents.push({id:"end",kind:"endorsement"});
  assert.equal(store(endorsement).code,"POLICY_IDENTITY_HOLD");
  assert.equal(store(fixture(),{...billFact(),fact_key:"any.unknown"}).code,"UNKNOWN_FACT_CONTRACT");
  assert.equal(store(fixture(),{...billFact(),fact_key:"review.human_applicability_opinion"}).code,"QUALIFIED_REVIEW_NOT_SUPPORTED");
});
test("additional schedule fact is held for human review and never computes room adjustment",()=>{
  const claim=fixture();
  const out=store(claim,{fact_key:"schedule.room_limit",value:"400.00",
    source_document_id:"sched",source_sha256:SHA("b"),
    source_quote:"Room allowed: 400.00 per day", claimant_acknowledged:true});
  assert.equal(out.status,"AWAITING_HUMAN_CROSSCHECK");
  assert.equal(summarizeEvidence(claim).verified_admissible_paise,null);
  assert.equal(summarizeEvidence(claim).estimated_payable_paise,null);
});
test("forged reviewer credential strings do not make a qualified insurance review",()=>{
  const claim=fixture();store(claim);
  const result=crosscheckFact(claim,{fact_key:billFact().fact_key,record_id:"evt1",
    decision:"matches_source",reviewer_role:"advisor",credential_verified:true,
    reviewer_note:"I claim domain qualification, but app cannot independently verify it."},"evt2",event());
  assert.equal(result.record.reviewer.credential_verified,false);
  assert.equal(summarizeEvidence(claim).qualified_insurance_signoff,false);
});

test("Phase 3 rejects partial monetary tokens while permitting exact INR values",()=>{
 const {containsLiteralValue}=require("../src/source-evidence");
 assert.equal(containsLiteralValue("daily room charge 1,400.00","400.00"),false);
 assert.equal(containsLiteralValue("daily room charge 1400.00","400.00"),false);
 assert.equal(containsLiteralValue("daily room charge 400.00","400"),false);
 assert.equal(containsLiteralValue("daily room charge INR 400.00","400.00"),true);
 assert.equal(containsLiteralValue("Bed Room Rent 600.00","Room Rent"),true);
 assert.equal(containsLiteralValue("Bedroom Rent 600.00","Room Rent"),false);
 assert.equal(containsLiteralValue("Doctor 600.00; Nursing 400.00","400.00"),true);
 const c=fixture();
 const payload={...billFact(),source_quote:"ROOM RENT 600.00",value:"00.00"};
 assert.equal(store(c,payload).code,"VALUE_NOT_PRESENT_IN_QUOTE");
 assert.equal(c.financial_context,undefined);
});
test("Phase 3 prevents reviewer crosscheck of a changed text origin or stale source",()=>{
 const c=fixture();
 store(c);
 c.documents[0].text_content="SYNTHETIC BILL\nRoom Rent deleted 600.00";
 const summary=summarizeEvidence(c);
 assert.equal(summary.status,"INPUTS_SOURCE_STALE_REVIEW_REQUIRED");
 assert.equal(summary.stale_source_record_count,1);
 assert.equal(summary.items[0].source_anchor_state,"SOURCE_RECORD_STALE_REVIEW_REQUIRED");
 const review=crosscheckFact(c,{fact_key:billFact().fact_key,record_id:"evt1",
  decision:"matches_source",reviewer_role:"claimant",
  reviewer_note:"I compared the words in my saved upload."},"evt2",event());
 assert.equal(review.code,"EVIDENCE_CHANGED");
 assert.equal(c.financial_context.facts[billFact().fact_key].status,"AWAITING_HUMAN_CROSSCHECK");
 assert.equal(summary.estimated_payable_paise,null);
});
test("Phase 3 source-record summary marks a still-present quote only as unverified",()=>{
 const c=fixture();
 store(c);
 let summary=summarizeEvidence(c);
 assert.equal(summary.stale_source_record_count,0);
 assert.equal(summary.items[0].source_anchor_state,
  "LITERAL_SOURCE_TEXT_STILL_PRESENT_NOT_AUTHENTICATED");
 c.documents[0].sha256=SHA("f");
 summary=summarizeEvidence(c);
 assert.equal(summary.stale_source_record_count,1);
 assert.equal(summary.qualified_insurance_signoff,false);
 assert.equal(summary.policy_adjudication_allowed,false);
});
