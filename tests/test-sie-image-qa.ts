// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {makeVisionRequest,askImage}=require("../src/sie-image-qa");
const img=Buffer.from([137,80,78,71,13,10,26,10]);
const env={SIE_IMAGE_QA_MODEL:"test/vision-image-qa",SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS:"0.5"};
function client(changes={}){
 const calls=[];
 const value={
  getModel:async()=>({state:"available",inputs:["image","text"]}),
  estimate:async(_,r)=>{calls.push("estimate");return {estimated_credits_decimal:"0.12"}},
  chatCompletions:async r=>{calls.push("dispatch");return {choices:[{message:{content:"The right edge is cut off."}}]}},
  ...changes
 };
 return {calls,...value};
}
test("Only bounded preselected document-visual questions are allowed",()=>{
 const req=makeVisionRequest({model:env.SIE_IMAGE_QA_MODEL,bytes:img,mime:"image/png",questionKey:"completeness"});
 assert.equal(req.messages[0].content[1].type,"image_url");
 assert.match(req.messages[0].content[0].text,/visible pixels/);
 assert.throws(()=>makeVisionRequest({model:env.SIE_IMAGE_QA_MODEL,bytes:img,mime:"image/png",questionKey:"approve_claim"}),/QUESTION_INVALID/);
 assert.throws(()=>makeVisionRequest({model:env.SIE_IMAGE_QA_MODEL,bytes:img,mime:"image/webp",questionKey:"layout"}),/IMAGE_INVALID/);
});
test("Availability and credit quote must pass before image inference",async()=>{
 for(const [changes,patch] of [
 [{getModel:async()=>({state:"unavailable",inputs:["image"]})},{}],
 [{getModel:async()=>({state:"available",inputs:["text"]})},{}],
 [{estimate:async()=>({estimated_credits_decimal:"0.8"})},{}],
 [{estimate:async()=>({})},{}],
 [{}, {SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS:undefined}]
 ]){
  const mocked=client(changes);
  await assert.rejects(()=>askImage({client:mocked,env:{...env,...patch},bytes:img,mime:"image/png",questionKey:"layout"}));
  assert.equal(mocked.calls.includes("dispatch"),false);
 }
});
test("One authorized mock visual inference produces review-only source-neutral answer",async()=>{
 const mocked=client();
 const out=await askImage({client:mocked,env,bytes:img,mime:"image/png",questionKey:"legibility"});
 assert.equal(out.answer,"The right edge is cut off.");
 assert.equal(out.estimated_credits,"0.120000");
 assert.equal(out.coverage_decision,null);
 assert.equal(out.estimated_payable_paise,null);
 assert.deepEqual(mocked.calls,["estimate","dispatch"]);
});
test("ClaimSathi interface and route require explicit consent and verified image source",()=>{
 const server=fs.readFileSync(path.join(PROJECT_ROOT,"server.ts"),"utf8")+
  // Claim action handlers live in claim-routes.js since the router split.
  fs.readFileSync(path.join(PROJECT_ROOT,"src/claim-routes.ts"),"utf8");
 const html=fs.readFileSync(path.join(PROJECT_ROOT,"public/index.html"),"utf8");
 const app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8");
 assert.match(server,/"POST sie-image-qa": handleSieImageQa,/);
 assert.match(server,/uploadedSourceBytesIntact\(c,doc.id\)/);
 assert.match(server,/hasPurposeConsent\(c,"third_party_document_processing"/);
 assert.match(html,/id="sie-image-qa-question"/);
 assert.match(app,/runSIEImageQA/);
 assert.match(app,/esc\(response.answer\)/);
});
