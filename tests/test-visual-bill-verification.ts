// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {parseVisionResponse,compareVisualBill,visualReviewIsCurrent,paiseFromVisual}=require("../src/visual-bill-verification");
const {QUESTIONS}=require("../src/sie-image-qa");
const sha="a".repeat(64);
const document={id:"test-image",sha256:sha,mime_type:"image/png",kind:"hospital_bill",extraction:{text:"FINAL TOTAL INR 1200.00"}};
const review={source_sha256:sha,totals_paise:{grand_total:"120000"},source_text_sha256:require("node:crypto").createHash("sha256").update(document.extraction.text).digest("hex")};
function answer(changes={}){
  return JSON.stringify({page_edges:"complete",text_unreadable:"no",table_cutoff:"no",visible_final_total:"1200.00",notes:"Total appears near bottom",...changes});
}
const compare=(a,b=review)=>compareVisualBill({rawAnswer:a,document,billReview:b,model:"mock/vision",estimatedCredits:"0.120000"});
test("verification question is constrained to JSON visual evidence, not coverage decisions",()=>{
  assert.match(QUESTIONS.verification,/ONLY strict JSON/);
  assert.match(QUESTIONS.verification,/Never invent a number/);
  assert.equal(paiseFromVisual("1,200.00"),null);
  assert.equal(paiseFromVisual("-5.00"),null);
  assert.equal(paiseFromVisual("1200.005"),null);
  assert.equal(paiseFromVisual("1200.0"),"120000");
});
test("matching totals are unverified observations and can never approve amounts",()=>{
  const result=compare(answer());
  assert.equal(result.status,"HUMAN_REVIEW_REQUIRED");
  assert.equal(result.comparison.status,"MATCH_SUGGESTED_NOT_VERIFIED");
  assert.equal(result.coverage_decision,null);
  assert.equal(result.estimated_payable_paise,null);
  assert.equal(result.human_review,null);
  assert.equal(result.warnings.length,0);
  assert.equal(visualReviewIsCurrent({...document,visual_verification:result}),true);
});
test("cropped and illegible bills produce explicit warning codes and OCR disagreement",()=>{
  const result=compare(answer({page_edges:"cropped",text_unreadable:"yes",table_cutoff:"yes",visible_final_total:"1300.00"}));
  assert.deepEqual(result.warnings,["POSSIBLY_CROPPED_BILL","POSSIBLY_UNREADABLE_IMAGE","VISUAL_OCR_TOTAL_DISAGREEMENT"]);
  assert.equal(result.comparison.ocr_total_paise,"120000");
  assert.equal(result.comparison.visual_suggested_total_paise,"130000");
  assert.equal(result.comparison.status,"DISAGREEMENT_NEEDS_SOURCE_CHECK");
  assert.equal(review.totals_paise.grand_total,"120000");
  assert.equal(document.extraction.text,"FINAL TOTAL INR 1200.00");
});
test("missing OCR total or blurred visual total cannot become a matching amount",()=>{
  assert.equal(compare(answer({visible_final_total:null})).comparison.status,"UNAVAILABLE");
  const second=compare(answer(),{...review,totals_paise:{}});
  assert.ok(second.warnings.includes("TOTAL_NOT_CROSSCHECKABLE"));
  assert.equal(second.comparison.status,"UNAVAILABLE");
});
test("malformed, prompt-injected and unknown model output remains held",()=>{
  for(const raw of ['not JSON','{}',JSON.stringify({page_edges:"verified",text_unreadable:"no",table_cutoff:"no",visible_final_total:"1200.00",notes:"fine"}),answer({visible_final_total:"NaN"}),answer({notes:42})]){
    assert.equal(parseVisionResponse(raw),null);
    const result=compare(raw);
    assert.deepEqual(result.warnings,["VISUAL_MODEL_OUTPUT_UNUSABLE"]);
    assert.equal(result.observations,null);
  }
});
test("tampered PDF/image hash or changed OCR invalidates previous visual review",()=>{
  const result=compare(answer());
  assert.equal(visualReviewIsCurrent({...document,sha256:"b".repeat(64),visual_verification:result}),false);
  assert.equal(visualReviewIsCurrent({...document,extraction:{text:"CHANGED"},visual_verification:result}),false);
  assert.throws(()=>compareVisualBill({rawAnswer:answer(),document,billReview:{...review,source_sha256:"b".repeat(64)},model:"m"}),/SOURCE_INVALID/);
});
test("real routes enforce source integrity, consent, and human review before local package approval",()=>{
  const server=fs.readFileSync(path.join(PROJECT_ROOT,"server.ts"),"utf8")+
  // Claim action handlers live in claim-routes.js since the router split.
  fs.readFileSync(path.join(PROJECT_ROOT,"src/claim-routes.ts"),"utf8");
  const app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8");
  const docker=fs.readFileSync(path.join(PROJECT_ROOT,"Dockerfile"),"utf8");
  assert.match(server,/"POST sie-visual-bill": handleSieVisualBill,/);
  assert.match(server,/"POST visual-bill-ack": handleVisualBillAck,/);
  assert.match(server,/uploadedSourceBytesIntact\(c,doc.id\)/);
  assert.match(server,/hasPurposeConsent\(c,"third_party_document_processing"/);
  assert.match(server,/VISUAL_BILL_REVIEW_REQUIRED/);
  assert.match(server,/doc\.visual_verification=record/);
  assert.match(app,/function renderVisualBillCheck/);
  assert.match(app,/data-visual-bill-run/);
  assert.match(app,/data-visual-bill-ack/);
  assert.match(app,/sie-visual-bill/);
  assert.match(docker,/COPY src\/ \.\/src\//);
  assert.equal(fs.existsSync(path.join(PROJECT_ROOT,"src/visual-bill-verification.js")),true);
});
