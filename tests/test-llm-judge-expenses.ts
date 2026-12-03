// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {assertModelResponse,systemInstruction,categoriesText}=require("../scripts/llm-judge-expenses");
const catalog=require("../data/expense-catalog/catalog.json");
const demoCases=[
  {id:"case-A",query:"Inpatient oxygen usage"},
  {id:"case-B",query:"Patient laboratory blood count"},
];
function response(){
  return JSON.stringify({items:[
    {id:"case-A",category:"oxygen_ventilator",reason:"Hospital oxygen therapy during admission"},
    {id:"case-B",category:"diagnostics",reason:"Laboratory blood count investigation"},
  ]});
}
test("AI judge schema returns one categorical label and rationale for each original case",()=>{
  const returned=assertModelResponse(response(),demoCases);
  assert.equal(returned.length,2);
  assert.deepEqual(returned.map(x=>x.id),demoCases.map(x=>x.id));
  assert.deepEqual(returned.map(x=>x.category),["oxygen_ventilator","diagnostics"]);
  assert.ok(catalog.categories.length>=20);
  assert.ok(systemInstruction.includes("No insurance policy adjudication"));
  assert.ok(categoriesText.includes("consumables"));
});
test("AI judge fails closed for missing, duplicated, unsupported, unwarranted or unexplained outputs",()=>{
  const data=JSON.parse(response());
  const changes=[
    x=>x.items.pop(),
    x=>x.items[1].id=x.items[0].id,
    x=>x.items[0].id="other-id",
    x=>x.items[0].category="INSURER_PAYABLE",
    x=>x.items[0].reason="yes",
    x=>x.items[0].extra="field",
    x=>x.items[0].reason=null,
    x=>x.items.push(x.items[0]),
    x=>x.extra="gold_label",
  ];
  for(const edit of changes){
    const altered=structuredClone(data);
    edit(altered);
    assert.throws(()=>assertModelResponse(JSON.stringify(altered),demoCases));
  }
  assert.throws(()=>assertModelResponse("not json",demoCases));
});
test("LLM judge source code never loads frozen model predictions or the score as label evidence",()=>{
  const code=fs.readFileSync(require.resolve("../scripts/llm-judge-expenses"),"utf8");
  assert.ok(!code.includes("readFileSync(predictions"));
  assert.ok(!code.includes("scoreInference("));
  assert.match(code,/INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY/);
  assert.match(code,/human_identity_verified:false/);
  assert.match(code,/independent_domain_signoff:false/);
});
