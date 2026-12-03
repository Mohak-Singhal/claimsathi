// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/*
 * Production SIE credit gate. No PHI, model prompts, patient IDs, raw paths,
 * or credentials are stored. Credit units are exact integer microcredits.
 * A single shared POSIX filesystem volume is required for all app instances.
 * Stale lock or corrupted/partial audit record => operator intervention.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");

const scopes = new AsyncLocalStorage();
const SCALE = 1000000n;
const HEX = /^[a-f0-9]{64}$/;
function parseCredits(value) {
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,6})?$/.test(value))
    throw Error("SIE_BUDGET_CREDITS_INVALID");
  const [whole,frac=""] = value.split(".");
  const result = BigInt(whole)*SCALE + BigInt((frac+"000000").slice(0,6));
  if (result > 1000000000000000n) throw Error("SIE_BUDGET_CREDITS_EXCESSIVE");
  return result;
}
function decimal(micro) {
  if (micro < 0n) throw Error("SIE_BUDGET_CREDITS_INVALID");
  return String(micro/SCALE)+"."+String(micro%SCALE).padStart(6,"0");
}
function hmac(key, value) {
  return crypto.createHmac("sha256",key).update(value).digest("hex");
}
function withSIEScope(actor, fn) {
  if (!actor || typeof actor.user_id !== "string" ||
      typeof actor.tenant_id !== "string" ||
      !actor.user_id.trim() || !actor.tenant_id.trim() ||
      actor.user_id.length > 256 || actor.tenant_id.length > 256 ||
      typeof fn !== "function")
    throw Error("SIE_AUTHENTICATED_SCOPE_REQUIRED");
  return scopes.run({ user:actor.user_id, tenant:actor.tenant_id },fn);
}
function scope() {
  const s=scopes.getStore();
  if(!s) throw Error("SIE_AUTHENTICATED_SCOPE_REQUIRED");
  return s;
}
function verifyEvents(events,key) {
  const active=new Map();
  let prev="0".repeat(64);
  for(let i=0;i<events.length;i++) {
    const row=events[i];
    if(!row || row.sequence!==i+1 || row.previous_hash!==prev ||
       typeof row.hash!=="string" || !HEX.test(row.hash))
      throw Error("SIE_LEDGER_CHAIN_INVALID");
    const {hash,...body}=row;
    const expected=hmac(key,JSON.stringify(body));
    if(!crypto.timingSafeEqual(Buffer.from(hash,"hex"),Buffer.from(expected,"hex")))
      throw Error("SIE_LEDGER_HASH_INVALID");
    prev=hash;
    if(row.event==="reserve") {
      if(active.has(row.attempt_id)||!HEX.test(row.tenant_digest)||
         !HEX.test(row.user_digest)||!HEX.test(row.input_digest)||
         !/^[A-Za-z0-9._:/-]{2,128}$/.test(row.model||"")||
         !["extract","encode","score","chatCompletions"].includes(row.operation))
        throw Error("SIE_LEDGER_ROW_INVALID");
      const quoted=parseCredits(row.reserved_credits);
      active.set(row.attempt_id,{...row,quoted,status:"reserved",charged:null});
    } else {
      const old=active.get(row.attempt_id);
      if(!old)throw Error("SIE_LEDGER_ATTEMPT_NOT_FOUND");
      if(row.event==="dispatch" && old.status==="reserved") old.status="dispatched";
      else if(row.event==="settle" && old.status==="dispatched") {
        old.status="settled"; old.charged=parseCredits(row.charged_credits);
      } else if(row.event==="uncertain" && old.status==="dispatched") old.status="uncertain";
      else if(row.event==="reconcile" &&
        ["reserved","dispatched","uncertain"].includes(old.status)) {
        if(!HEX.test(row.provider_statement_sha256)||!HEX.test(row.reviewer_digest))
          throw Error("SIE_LEDGER_RECONCILIATION_EVIDENCE_INVALID");
        old.status="settled";
        old.charged=parseCredits(row.charged_credits);
        old.operator_reconciled=true;
      } else if(row.event==="acknowledge_overquote" &&
        old.status==="settled" && old.charged>old.quoted &&
        !old.overquote_reviewed) {
        if(!HEX.test(row.provider_statement_sha256)||!HEX.test(row.reviewer_digest))
          throw Error("SIE_LEDGER_RECONCILIATION_EVIDENCE_INVALID");
        old.overquote_reviewed=true;
      } else throw Error("SIE_LEDGER_STATE_INVALID");
    }
  }
  return active;
}
function createSIEBudgetController({ directory, auditKey, limits, now=()=>new Date().toISOString() }) {
  if(!Buffer.isBuffer(auditKey) || auditKey.length!==32)
    throw Error("SIE_BUDGET_AUDIT_KEY_REQUIRED");
  if(typeof directory!=="string"||!path.isAbsolute(directory))
    throw Error("SIE_BUDGET_DIRECTORY_REQUIRED");
  if(!limits||typeof limits!=="object")throw Error("SIE_BUDGET_LIMITS_REQUIRED");
  const caps={};
  for(const [k,v] of Object.entries({
    call:limits.call, user:limits.user, tenant:limits.tenant, global:limits.global
  })) {
    caps[k]=parseCredits(v);
    if(caps[k]===0n)throw Error("SIE_BUDGET_CAP_MUST_BE_POSITIVE");
  }
  fs.mkdirSync(directory,{recursive:true,mode:0o700});
  if(fs.lstatSync(directory).isSymbolicLink()||
      (fs.statSync(directory).mode&0o077)!==0)
    throw Error("SIE_LEDGER_DIRECTORY_PERMISSIONS_INVALID");
  const ledgerFile=path.join(directory,"inference-events.jsonl");
  const lockFile=path.join(directory,"inference-events.lock");
  const inputHash=data=>hmac(auditKey,data);
  function load() {
    if(!fs.existsSync(ledgerFile))return {events:[],active:new Map()};
    const stat=fs.lstatSync(ledgerFile);
    if(!stat.isFile()||stat.isSymbolicLink()||
       (stat.mode&0o077)!==0 || stat.size>64*1024*1024)
      throw Error("SIE_LEDGER_FILE_PERMISSIONS_OR_SIZE_INVALID");
    const data=fs.readFileSync(ledgerFile,"utf8");
    if(data && !data.endsWith("\n"))throw Error("SIE_LEDGER_INCOMPLETE_RECORD");
    const events=data?data.trimEnd().split("\n").map(line=>JSON.parse(line)):[];
    return {events,active:verifyEvents(events,auditKey)};
  }
  function locked(fn) {
    let fd;
    try { fd=fs.openSync(lockFile,"wx",0o600); }
    catch { throw Error("SIE_LEDGER_BUSY_OR_RECOVERY_REQUIRED"); }
    try { return fn(); }
    finally {
      fs.closeSync(fd);
      fs.unlinkSync(lockFile);
    }
  }
  function append(events,data) {
    const last=events[events.length-1];
    const row={sequence:events.length+1,previous_hash:last?.hash||"0".repeat(64),
      at:now(),...data};
    const hash=hmac(auditKey,JSON.stringify(row));
    const line=JSON.stringify({...row,hash})+"\n";
    // File append plus fdatasync: no partial or unknown records silently recover.
    const fd=fs.openSync(ledgerFile,"a",0o600);
    try {fs.writeSync(fd,line);fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
    return {...row,hash};
  }
  function used(active,actor) {
    const total={global:0n,tenant:0n,user:0n};
    let uncertain=false,overquote=false;
    for(const row of active.values()) {
      if(row.status==="uncertain")uncertain=true;
      if(row.status==="settled" && row.charged>row.quoted &&
        !row.overquote_reviewed)overquote=true;
      const credits=row.status==="settled"?row.charged:row.quoted;
      total.global+=credits;
      if(row.tenant_digest===actor.tenant) total.tenant+=credits;
      if(row.user_digest===actor.user) total.user+=credits;
    }
    return {total,uncertain,overquote};
  }
  function identity() {
    const s=scope();
    return {tenant:inputHash("tenant\0"+s.tenant),
      user:inputHash("user\0"+s.tenant+"\0"+s.user)};
  }
  function assertReady() {
    return locked(()=>{
      const actor=identity(),{active}=load();
      const current=used(active,actor);
      if(current.uncertain)throw Error("SIE_BILLING_UNCERTAIN_RECONCILIATION_REQUIRED");
      if(current.overquote)throw Error("SIE_OVERQUOTE_CHARGE_RECONCILIATION_REQUIRED");
      return actor;
    });
  }
  function reserve({operation,model,inputDigest,quote,rateBook}) {
    if(!["extract","encode","score","chatCompletions"].includes(operation) ||
       typeof model!=="string" || !/^[A-Za-z0-9._:/-]{2,128}$/.test(model) ||
       !HEX.test(inputDigest)||typeof rateBook!=="string" || !rateBook.trim())
      throw Error("SIE_BUDGET_RESERVATION_METADATA_REQUIRED");
    const cost=parseCredits(quote);
    if(cost>caps.call)throw Error("SIE_CALL_BUDGET_EXCEEDED");
    return locked(()=>{
      const actor=identity(),{events,active}=load();
      const current=used(active,actor);
      if(current.uncertain)throw Error("SIE_BILLING_UNCERTAIN_RECONCILIATION_REQUIRED");
      if(current.overquote)throw Error("SIE_OVERQUOTE_CHARGE_RECONCILIATION_REQUIRED");
      if([...active.values()].some(a=>a.input_digest===inputDigest &&
          a.user_digest===actor.user && a.status!=="settled"))
        throw Error("SIE_DUPLICATE_UNSETTLED_REQUEST");
      for(const key of ["global","tenant","user"])
        if(current.total[key]+cost>caps[key])
          throw Error("SIE_"+key.toUpperCase()+"_BUDGET_EXCEEDED");
      const id=crypto.randomUUID();
      append(events,{event:"reserve",attempt_id:id,operation,model,
        input_digest:inputDigest,tenant_digest:actor.tenant,user_digest:actor.user,
        reserved_credits:decimal(cost),rate_book:rateBook});
      return id;
    });
  }
  function transition(id,event,charged=null,requestId=null,errorName=null) {
    if(typeof id!=="string"||!eventsId(id))throw Error("SIE_ATTEMPT_ID_INVALID");
    return locked(()=>{
      const {events,active}=load();
      const old=active.get(id);
      if(!old||old.status!==(event==="dispatch"?"reserved":"dispatched"))
        throw Error("SIE_LEDGER_TRANSITION_REFUSED");
      const row={event,attempt_id:id};
      if(event==="settle") {
        row.charged_credits=decimal(parseCredits(charged));
        row.provider_request_hash=requestId?inputHash("provider-request\0"+String(requestId)) : null;
      } else if(event==="uncertain")
        row.error_class=typeof errorName==="string"&&/^[A-Za-z0-9_]{1,50}$/.test(errorName)?
          errorName:"PROVIDER_ERROR";
      append(events,row);
    });
  }
  function reconcile({id,charged,statementSha,reviewer}) {
    if(!eventsId(id)||!HEX.test(statementSha)||typeof reviewer!=="string"||
      reviewer.trim().length<3||reviewer.length>256)
      throw Error("SIE_BILLING_RECONCILIATION_EVIDENCE_REQUIRED");
    const credits=decimal(parseCredits(charged));
    return locked(()=>{
      const {events,active}=load(),prior=active.get(id);
      if(!prior)throw Error("SIE_LEDGER_ATTEMPT_NOT_FOUND");
      const event=prior.status==="settled" && prior.charged>prior.quoted &&
        !prior.overquote_reviewed?"acknowledge_overquote":
        ["reserved","dispatched","uncertain"].includes(prior.status)?"reconcile":null;
      if(!event)throw Error("SIE_LEDGER_RECONCILIATION_STATE_REFUSED");
      if(event==="acknowledge_overquote" && credits!==decimal(prior.charged))
        throw Error("SIE_LEDGER_ACKNOWLEDGEMENT_CANNOT_ALTER_SETTLEMENT");
      append(events,{event,attempt_id:id,
        ...(event==="reconcile"?{charged_credits:credits}:{}),
        provider_statement_sha256:statementSha,
        reviewer_digest:inputHash("reconciliation-reviewer\0"+reviewer)});
      return {attempt_id:id,event,settled_credits:credits};
    });
  }
  function eventsId(id){return /^[a-f0-9-]{36}$/.test(id);}
  return Object.freeze({
    inputDigest:inputHash,
    assertReady,
    reserve,
    dispatch:id=>transition(id,"dispatch"),
    settle:(id,charged,requestId)=>transition(id,"settle",charged,requestId),
    uncertain:(id,errorName)=>transition(id,"uncertain",null,null,errorName),
    reconcile,
    snapshot:()=>locked(()=>{
      const {events,active}=load();
      const s=used(active,identity());
      return {event_count:events.length,attempt_count:active.size,
        global_reserved_or_spent_credits:decimal(s.total.global),
        tenant_reserved_or_spent_credits:decimal(s.total.tenant),
        user_reserved_or_spent_credits:decimal(s.total.user),
        uncertain_billing:s.uncertain,overquote:s.overquote};
    })
  });
}

function responseUsage(result) {
  // SDK attaches settled request metadata to EACH element of a batch result.
  // It does not attach it to the result array itself.
  const carrier=Array.isArray(result)?result[0]:result;
  const metadata=carrier?.request||result?.request||{};
  const usage=metadata.usage||carrier?.usage||result?.usage||{};
  const charged=metadata.creditsDebitedDecimal??usage.creditsChargedDecimal??
    usage.credits_charged_decimal??metadata.creditsDebited??
    usage.creditsCharged??usage.credits_charged;
  return {charged:charged==null?null:String(charged),requestId:metadata.id||null};
}
function imageFormat(value) {
  const b=Buffer.from(value);
  if(b.length>=8 && b.subarray(0,8).equals(
    Buffer.from("89504e470d0a1a0a","hex")))return "png";
  if(b.length>=3 && b.subarray(0,3).equals(Buffer.from("ffd8ff","hex")))
    return "jpeg";
  if(b.length>=12 && b.subarray(0,4).toString("ascii")==="RIFF" &&
     b.subarray(8,12).toString("ascii")==="WEBP")return "webp";
  throw Error("SIE_QUOTE_IMAGE_FORMAT_UNRECOGNIZED");
}
function base64Wire(value) {
  if(Buffer.isBuffer(value)||value instanceof Uint8Array)
    return Buffer.from(value).toString("base64");
  if(Array.isArray(value))return value.map(base64Wire);
  if(value&&typeof value==="object"){
    const result={};
    for(const [k,v] of Object.entries(value)) {
      if(k==="images" && Array.isArray(v))
        result[k]=v.map(x=>Buffer.isBuffer(x)||x instanceof Uint8Array?
          {data:Buffer.from(x).toString("base64"),format:imageFormat(x)}:base64Wire(x));
      else if(k==="data"&&(Buffer.isBuffer(v)||v instanceof Uint8Array))
        result[k]=Buffer.from(v).toString("base64");
      else result[k]=base64Wire(v);
    }
    return result;
  }
  return value;
}
function estimateRequest(operation,args){
  if(operation==="chatCompletions")return {endpoint:"/v1/chat/completions",
    model:args[0]?.model,body:{...args[0],stream:false}};
  const [model,input,third,opts={}] = args;
  const endpoint="/v1/"+operation+"/"+encodeURIComponent(model);
  if(operation==="score")return {endpoint,model,body:{
    query:base64Wire(input),items:base64Wire(third),
    ...(opts.instruction!==undefined?{instruction:opts.instruction}:{}),
    ...(opts.adapterOptions?{options:opts.adapterOptions}:{})}};
  const options=third||{};
  const items=base64Wire(Array.isArray(input)?input:[input]);
  const params={};
  if(operation==="extract"){
    if(options.labels!==undefined)params.labels=options.labels;
    if(options.outputSchema!==undefined)params.output_schema=options.outputSchema;
    if(options.instruction!==undefined)params.instruction=options.instruction;
    const a={...(options.adapterOptions||{})};
    if(options.threshold!==undefined)a.threshold=options.threshold;
    if(Object.keys(a).length)params.options=a;
  }else{
    if(options.outputTypes!==undefined)params.output_types=options.outputTypes;
    if(options.instruction!==undefined)params.instruction=options.instruction;
    if(options.outputDtype!==undefined)params.output_dtype=options.outputDtype;
    const a={...(options.adapterOptions||{})};
    if(options.isQuery!==undefined)a.is_query=options.isQuery;
    if(Object.keys(a).length)params.options=a;
  }
  return {endpoint,model,body:{items,...(Object.keys(params).length?{params}:{})}};
}
function budgetedSIEClient(client,controller,{quoteLimit,dispatchEnabled=true}={}) {
  if(!client||!controller)throw Error("SIE_BUDGET_CLIENT_REQUIRED");
  const chargeable=new Set(["extract","encode","score","chatCompletions"]);
  const safe=new Set(["getModel","estimate","close","getBaseUrl"]);
  return new Proxy(client,{get(target,key){
    const original=Reflect.get(target,key,target);
    // Do not expose SDK internals or nested convenience clients that could
    // dispatch inference outside the single metered operation boundary.
    if(typeof original!=="function")return undefined;
    if(key==="estimate")return (...args)=>{
      if(!dispatchEnabled)throw Error("SIE_PRODUCTION_DISPATCH_NOT_APPROVED");
      // Estimate payloads can include source images, audio, or clinical text.
      // Require authenticated scope before ANY patient content leaves process.
      controller.assertReady();
      return original.apply(target,args);
    };
    if(safe.has(key))return original.bind(target);
    if(!chargeable.has(key))return ()=>{throw Error("SIE_UNBUDGETED_OPERATION_FORBIDDEN");};
    return async(...args)=>{
      if(!dispatchEnabled)throw Error("SIE_PRODUCTION_DISPATCH_NOT_APPROVED");
      controller.assertReady(); // no quote or medical-source egress without a valid gate
      const req=estimateRequest(key,args);
      if(!req.model||!req.body)throw Error("SIE_QUOTE_INPUT_INVALID");
      // Payload digest is private-keyed; never write the model input to logs or ledger.
      const digest=controller.inputDigest(JSON.stringify({
        operation:key,endpoint:req.endpoint,body:req.body
      }));
      const estimate=await target.estimate(req.endpoint,req.body);
      const value=estimate?.estimated_credits_decimal??estimate?.estimated_credits;
      const rate=estimate?.rate_book_version||estimate?.rateBookVersion;
      if(typeof quoteLimit==="function") {
        const cap=quoteLimit({operation:key,model:req.model,body:req.body});
        if(cap!==null && cap!==undefined && parseCredits(String(value??""))>
          parseCredits(String(cap)))throw Error("SIE_OPERATION_SPECIFIC_QUOTE_CAP_EXCEEDED");
      }
      const id=controller.reserve({operation:key,model:req.model,inputDigest:digest,
        quote:String(value??""),rateBook:rate});
      controller.dispatch(id); // fsync write-ahead record BEFORE potentially billed call
      const optsIndex=key==="score"?3:key==="chatCompletions"?1:2;
      const safeArgs=[...args];
      safeArgs[optsIndex]={...(safeArgs[optsIndex]||{}),waitForCapacity:false,
        provisionTimeoutMs:1000};
      try{
        const result=await original.apply(target,safeArgs);
        const usage=responseUsage(result);
        if(usage.charged===null) {
          controller.uncertain(id,"MISSING_PROVIDER_SETTLEMENT");
          throw Error("SIE_PROVIDER_BILLING_UNKNOWN");
        }
        controller.settle(id,usage.charged,usage.requestId);
        return result;
      }catch(error){
        // A failed/timed-out dispatch may still be billed. Never refund the
        // reserved credits automatically or repeat the call.
        try{controller.uncertain(id,error?.name||"PROVIDER_ERROR");}
        catch(e){if(e.message!=="SIE_LEDGER_TRANSITION_REFUSED")throw e;}
        throw error;
      }
    };
  }});
}
module.exports={createSIEBudgetController,budgetedSIEClient,withSIEScope,
  parseCredits,decimal,estimateRequest,responseUsage};
