// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {setImmediate}=require("node:timers");
const {createSIEProvider}=require("../src/sie-provider");
const {
 createSIEBudgetController,budgetedSIEClient,withSIEScope,parseCredits,decimal,
 estimateRequest
}=require("../src/sie-budget-controller");

const actor=(user="u1",tenant="t1")=>({user_id:user,tenant_id:tenant});
function fixture(fn,limits={call:"200",user:"300",tenant:"400",global:"500"}) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-credit-ledger-"));
 const ledger=path.join(dir,"ledger");
 const key=Buffer.alloc(32,0x42);
 const make=()=>createSIEBudgetController({directory:ledger,auditKey:key,limits});
 const result=fn({make,ledger,dir,key,limits});
 return Promise.resolve(result).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
}
function client({cost="120.000000",charge=cost,fail=false,missing=false}={}) {
 const calls=[];
 return {calls,
  async estimate(endpoint,body) {
   calls.push(["estimate",endpoint]);
   assert.ok(body);
   return {estimated_credits_decimal:cost,rate_book_version:"mock-book-1"};
  },
  async extract(model,item,options) {
   calls.push(["extract",model]);
   assert.equal(options.waitForCapacity,false);
   if(fail)throw Object.assign(Error("a synthetic provider failure"),{name:"ProvisioningError"});
   return {data:{text:"Synthetic response"},request:{
    id:"mock-request-123",
    ...(!missing?{creditsDebitedDecimal:charge}:{})
   }};
  },
  async encode(model,items,options) {
   calls.push(["encode",model]);
   assert.equal(options.waitForCapacity,false);
   const response=[{dense:[0.1,0.2]}];
   response.request={id:"mock-request-456",creditsDebitedDecimal:charge};
   return response;
  },
  async score(model,query,items,options) {
   calls.push(["score",model]);
   assert.equal(options.waitForCapacity,false);
   return {scores:[0.7],request:{id:"mock-request-789",creditsDebitedDecimal:charge}};
  },
  async chatCompletions(req,opts) {
   calls.push(["chatCompletions",req.model]);
   assert.equal(opts.waitForCapacity,false);
   return {choices:[{message:{content:"Safe"}}],
    request:{id:"mock-request-aaa",creditsDebitedDecimal:charge}};
  },
  async getModel(model){return {state:"available",inputs:["image"]};},
  async close(){}
 };
}
test("credits are exact integers; invalid numeric formats are rejected",()=>{
 assert.equal(parseCredits("0.000001"),1n);
 assert.equal(parseCredits("200.000001"),200000001n);
 assert.equal(decimal(200000001n),"200.000001");
 for(const x of [undefined,"",1,NaN,"-1","1e3","1.0000001"," 1","1. ","+2"])
  assert.throws(()=>parseCredits(x),/SIE_BUDGET_CREDITS_INVALID/);
});
test("without actor scope not even the SIE quote may send medical text",()=>fixture(async({make})=>{
 const ledger=make(),sdk=client(),wrapped=budgetedSIEClient(sdk,ledger);
 await assert.rejects(wrapped.extract("ocr",{text:"PRIVATE TEST DOC"}),
  /SIE_AUTHENTICATED_SCOPE_REQUIRED/);
 assert.throws(()=>wrapped.estimate("/v1/extract/ocr",{items:[{text:"PRIVATE TEST DOC"}]}),
  /SIE_AUTHENTICATED_SCOPE_REQUIRED/);
 assert.equal(sdk.calls.length,0);
}));
test("reserve, dispatch, settle and private chained audit survive restart",()=>fixture(async({make,ledger})=>{
 const sdk=client({cost:"120.000001",charge:"112.000007"});
 await withSIEScope(actor(),async()=>{
  const result=await budgetedSIEClient(sdk,make()).extract("docling:ocr",{text:"PRIVATE EXAMPLE"});
  assert.equal(result.data.text,"Synthetic response");
  const snapshot=make().snapshot();
  assert.equal(snapshot.global_reserved_or_spent_credits,"112.000007");
  assert.equal(snapshot.user_reserved_or_spent_credits,"112.000007");
  assert.equal(snapshot.attempt_count,1);
  assert.equal(snapshot.event_count,3);
  assert.equal(snapshot.uncertain_billing,false);
 });
 const raw=fs.readFileSync(path.join(ledger,"inference-events.jsonl"),"utf8");
 for(const secret of ["PRIVATE EXAMPLE","u1","t1","mock-request-123"])
  assert.ok(!raw.includes(secret),"Ledger must not contain raw "+secret);
 assert.equal(raw.trim().split("\n").length,3);
 const events=raw.trim().split("\n").map(JSON.parse);
 assert.deepEqual(events.map(x=>x.event),["reserve","dispatch","settle"]);
 assert.equal(events[0].reserved_credits,"120.000001");
 assert.equal(events[2].charged_credits,"112.000007");
}));
test("in-flight reservations constrain concurrent and later requests",()=>fixture(async({make})=>{
 const ledger=make(),sdk=client({cost:"180",charge:"170"});
 let release;
 sdk.extract=async()=>new Promise(resolve=>{release=()=>resolve({
  request:{id:"mock-ok",creditsDebitedDecimal:"170"}
 });});
 await withSIEScope(actor(),async()=>{
  const guarded=budgetedSIEClient(sdk,ledger);
  const pending=guarded.extract("docling:ocr",{text:"first text"});
  await new Promise(setImmediate);
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"180.000000");
  await assert.rejects(guarded.extract("docling:ocr",{text:"a distinct text"}),
    /SIE_USER_BUDGET_EXCEEDED/);
  release();
  await pending;
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"170.000000");
 });
}));
test("per-user, per-tenant and global cumulative caps apply across reopened ledgers",()=>fixture(async({make})=>{
 const sdk=client({cost:"120",charge:"120"});
 const dispatch=async(who,what)=>withSIEScope(who,async()=>
   budgetedSIEClient(sdk,make()).extract("docling:ocr",{text:what}));
 await dispatch(actor("u1","t1"),"A");
 await dispatch(actor("u1","t1"),"B");
 await assert.rejects(dispatch(actor("u1","t1"),"C"),/SIE_USER_BUDGET_EXCEEDED/);
 await dispatch(actor("u2","t1"),"C");
 await assert.rejects(dispatch(actor("u2","t1"),"D"),/SIE_TENANT_BUDGET_EXCEEDED/);
 await dispatch(actor("u3","t2"),"D");
 await assert.rejects(dispatch(actor("u4","t3"),"E"),/SIE_GLOBAL_BUDGET_EXCEEDED/);
 assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,4);
}));
test("unknown failed provider billing freezes all future attempts",()=>fixture(async({make})=>{
 const sdk=client({fail:true}),ledger=make();
 await withSIEScope(actor(),async()=>{
  const guarded=budgetedSIEClient(sdk,ledger);
  await assert.rejects(guarded.extract("ocr-model",{text:"a"}),/synthetic provider failure/);
  assert.equal(ledger.snapshot().uncertain_billing,true);
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"120.000000");
  await assert.rejects(guarded.extract("ocr-model",{text:"b"}),
    /SIE_BILLING_UNCERTAIN_RECONCILIATION_REQUIRED/);
  assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,1);
 });
}));
test("missing provider debit is NOT zero; it freezes all further dispatches",()=>fixture(async({make})=>{
 const sdk=client({missing:true}),ledger=make();
 await withSIEScope(actor(),async()=>{
  const guarded=budgetedSIEClient(sdk,ledger);
  await assert.rejects(guarded.extract("ocr-model",{text:"a"}),
    /SIE_PROVIDER_BILLING_UNKNOWN/);
  assert.equal(ledger.snapshot().uncertain_billing,true);
  await assert.rejects(guarded.extract("ocr-model",{text:"b"}),
    /SIE_BILLING_UNCERTAIN_RECONCILIATION_REQUIRED/);
 });
}));
test("per-dispatch over-quote blocks call before dispatch",()=>fixture(async({make})=>{
 const sdk=client({cost:"200.000001"}),ledger=make();
 await withSIEScope(actor(),async()=>{
  await assert.rejects(budgetedSIEClient(sdk,ledger).extract("ocr-model",{text:"a"}),
    /SIE_CALL_BUDGET_EXCEEDED/);
  assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,0);
  assert.equal(ledger.snapshot().event_count,0);
 });
}));
test("unexpected charge above quote stays visible and freezes new spending",()=>fixture(async({make})=>{
 const sdk=client({cost:"100",charge:"150"}),ledger=make();
 await withSIEScope(actor(),async()=>{
  await budgetedSIEClient(sdk,ledger).extract("ocr-model",{text:"a"});
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"150.000000");
  assert.equal(ledger.snapshot().overquote,true);
  await assert.rejects(budgetedSIEClient(sdk,ledger).extract("ocr-model",{text:"b"}),
    /SIE_OVERQUOTE_CHARGE_RECONCILIATION_REQUIRED/);
 });
}));
test("duplicate unsettled request and crashed reservation block replay",()=>fixture(async({make})=>{
 const ledger=make(),sdk=client({cost:"100"}),guarded=budgetedSIEClient(sdk,ledger);
 await withSIEScope(actor(),async()=>{
  // First successful mock estimate then an already-reserved identical attempt.
  const args=["ocr-model",{text:"same-source"}],r=estimateRequest("extract",args);
  const digest=ledger.inputDigest(JSON.stringify({
   operation:"extract",endpoint:r.endpoint,body:r.body
  }));
  const attempt=ledger.reserve({operation:"extract",model:"ocr-model",
   inputDigest:digest,quote:"100",rateBook:"mock-book-1"});
  ledger.dispatch(attempt); // Simulate process crash before the provider returns.
  await assert.rejects(guarded.extract(...args),/SIE_DUPLICATE_UNSETTLED_REQUEST/);
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"100.000000");
  assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,0);
 });
}));
test("file tamper, stale lock and invalid filesystem permissions fail closed",()=>fixture(async({make,ledger})=>{
 const controller=make();
 await withSIEScope(actor(),async()=>{
  const locked=path.join(ledger,"inference-events.lock");
  fs.writeFileSync(locked,"stale");
  assert.throws(()=>controller.assertReady(),/SIE_LEDGER_BUSY_OR_RECOVERY_REQUIRED/);
  fs.rmSync(locked);
  await budgetedSIEClient(client(),controller).extract("ocr-model",{text:"a"});
  const file=path.join(ledger,"inference-events.jsonl");
  fs.chmodSync(file,0o644);
  assert.throws(()=>controller.assertReady(),/SIE_LEDGER_FILE_PERMISSIONS_OR_SIZE_INVALID/);
  fs.chmodSync(file,0o600);
  fs.appendFileSync(file,"{\"malformed\":true}\n");
  assert.throws(()=>controller.assertReady(),/SIE_LEDGER_/);
 });
}));
test("all four billable SIE SDK surfaces are centrally quoted and settled",()=>fixture(async({make})=>{
 const sdk=client({cost:"10",charge:"9"}),ledger=make();
 sdk.generate=async()=>{throw Error("Unbudgeted mock generation must never run");};
 await withSIEScope(actor(),async()=>{
  const guarded=budgetedSIEClient(sdk,ledger);
  await guarded.encode("BAAI/bge-m3",[{text:"one"}]);
  await guarded.score("Qwen/Qwen3-Reranker-0.6B",{text:"a"},[{text:"b"}]);
  await guarded.extract("fastino/gliner2-base-v1",{text:"some text"},{labels:["NAME"]});
  await guarded.chatCompletions({model:"Qwen/Qwen3Guard-Gen-4B",
    messages:[{role:"user",content:"Safe synthetic input"}],max_completion_tokens:64});
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"36.000000");
  assert.deepEqual(sdk.calls.filter(x=>x[0]==="estimate").map(x=>x[1]),[
   "/v1/encode/BAAI%2Fbge-m3",
   "/v1/score/Qwen%2FQwen3-Reranker-0.6B",
   "/v1/extract/fastino%2Fgliner2-base-v1",
   "/v1/chat/completions"
  ]);
  assert.throws(()=>guarded.generate("model",{}),
    /SIE_UNBUDGETED_OPERATION_FORBIDDEN/);
 });
}));
test("production provider's hosted OCR uses the central guard with a real keyed audit",()=>fixture(async({make,dir,key})=>{
 const file=path.join(dir,"sie-key");
 fs.writeFileSync(file,"fake-test-api-key-123456\n",{mode:0o600});
 const env={
  NODE_ENV:"production",SIE_BASE_URL:"https://api.superlinked.com",
  SIE_API_KEY_FILE:file,SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS:"200",
  CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED:"true",
  CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE:"FICTIONAL_TEST_APPROVAL_ONLY",
  CLAIMSATHI_SIE_CALL_MAX_CREDITS:"200",
  CLAIMSATHI_SIE_USER_MAX_CREDITS:"300",
  CLAIMSATHI_SIE_TENANT_MAX_CREDITS:"400",
  CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS:"500"
 };
 const sdk=client({cost:"100",charge:"95"});
 const provider=createSIEProvider({env,client:sdk,auditKey:key,
   ledgerDirectory:path.join(dir,"production-ledger")});
 const png=Buffer.alloc(24);Buffer.from("89504e470d0a1a0a","hex").copy(png);
 png.writeUInt32BE(1600,16);png.writeUInt32BE(750,20);
 await assert.rejects(provider.ocrImage(png,"png"),
   /SIE_AUTHENTICATED_SCOPE_REQUIRED/);
 assert.equal(sdk.calls.length,0);
 await withSIEScope(actor(),async()=>{
  const result=await provider.ocrImage(png,"png");
  assert.equal(result.quote.estimated_credits,"100.000000");
  assert.equal(result.usage.credits_debited,"95");
 });
 assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,1);
 await provider.close();
}));

test("operator evidence can settle an unknown call without erasing audit history",()=>fixture(async({make,ledger})=>{
 const sdk=client({fail:true}),controller=make();
 await withSIEScope(actor(),async()=>{
  await assert.rejects(budgetedSIEClient(sdk,controller).extract("ocr-model",{text:"x"}));
  const rows=fs.readFileSync(path.join(ledger,"inference-events.jsonl"),"utf8")
    .trim().split("\n").map(JSON.parse);
  const id=rows[0].attempt_id;
  assert.throws(()=>controller.reconcile({id,charged:"0",
    statementSha:"invalid",reviewer:"account owner"}),
    /SIE_BILLING_RECONCILIATION_EVIDENCE_REQUIRED/);
  const statementSha="a".repeat(64);
  const done=controller.reconcile({id,charged:"25.000001",statementSha,
    reviewer:"Qualified SIE billing account owner"});
  assert.equal(done.event,"reconcile");
  assert.equal(controller.snapshot().global_reserved_or_spent_credits,"25.000001");
  assert.equal(controller.snapshot().uncertain_billing,false);
  assert.equal(controller.snapshot().event_count,4);
  assert.throws(()=>controller.reconcile({id,charged:"0",statementSha,
    reviewer:"Qualified SIE billing account owner"}),/SIE_LEDGER_RECONCILIATION_STATE_REFUSED/);
  const persisted=fs.readFileSync(path.join(ledger,"inference-events.jsonl"),"utf8");
  assert.ok(!persisted.includes("Qualified SIE billing account owner"));
  assert.ok(!persisted.includes("PRIVATE"));
 });
}));

test("overquote acknowledgement requires the exact already settled charge",()=>fixture(async({make,ledger})=>{
 const sdk=client({cost:"100",charge:"130"}),controller=make();
 await withSIEScope(actor(),async()=>{
  await budgetedSIEClient(sdk,controller).extract("ocr-model",{text:"x"});
  const rows=fs.readFileSync(path.join(ledger,"inference-events.jsonl"),"utf8")
    .trim().split("\n").map(JSON.parse);
  const id=rows[0].attempt_id,statementSha="b".repeat(64);
  assert.throws(()=>controller.reconcile({id,charged:"120",statementSha,
    reviewer:"SIE account admin"}),/SIE_LEDGER_ACKNOWLEDGEMENT_CANNOT_ALTER_SETTLEMENT/);
  assert.equal(controller.snapshot().overquote,true);
  const confirmed=controller.reconcile({id,charged:"130.000000",statementSha,
    reviewer:"SIE account admin"});
  assert.equal(confirmed.event,"acknowledge_overquote");
  assert.equal(controller.snapshot().overquote,false);
  assert.equal(controller.snapshot().global_reserved_or_spent_credits,"130.000000");
 });
}));
test("SDK batch metadata on first result is recognized for settled encode",()=>fixture(async({make})=>{
 const ledger=make(),sdk=client({cost:"19",charge:"17"});
 await withSIEScope(actor(),async()=>{
  const data=await budgetedSIEClient(sdk,ledger).encode("BAAI/bge-m3",[{text:"a"},{text:"b"}]);
  assert.ok(Array.isArray(data));
  assert.equal(ledger.snapshot().global_reserved_or_spent_credits,"17.000000");
  assert.equal(ledger.snapshot().uncertain_billing,false);
 });
}));
test("image quote retains JPEG format rather than falsely quoting PNG",()=>{
 const jpeg=Buffer.from("ffd8ffe000104a4649460001","hex");
 const png=Buffer.from("89504e470d0a1a0a01020304","hex");
 const jpegReq=estimateRequest("extract",["docling:ocr",{images:[jpeg]}]);
 const pngReq=estimateRequest("extract",["docling:ocr",{images:[png]}]);
 assert.equal(jpegReq.body.items[0].images[0].format,"jpeg");
 assert.equal(pngReq.body.items[0].images[0].format,"png");
 assert.throws(()=>estimateRequest("extract",["docling:ocr",{images:[Buffer.from("random")]}]),
   /SIE_QUOTE_IMAGE_FORMAT_UNRECOGNIZED/);
});

test("a refreshed model quote cannot exceed its original modality-specific cap",()=>fixture(async({make})=>{
 const sdk=client({cost:"120",charge:"120"}),ledger=make();
 await withSIEScope(actor(),async()=>{
  const guarded=budgetedSIEClient(sdk,ledger,{
   quoteLimit:()=> "100.000000"
  });
  await assert.rejects(guarded.extract("docling:ocr",{text:"fictional input"}),
   /SIE_OPERATION_SPECIFIC_QUOTE_CAP_EXCEEDED/);
  assert.equal(sdk.calls.filter(x=>x[0]==="extract").length,0);
  assert.equal(ledger.snapshot().event_count,0);
 });
}));
