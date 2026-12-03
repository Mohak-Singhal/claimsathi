// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {exactMicrocredits}=require("./sie-image-qa");
const {safeDecisionPayload,scanPII}=require("./privacy-screen");
const {label}=require("./claim-readiness");
function translationRequest(readiness,locale,model){
 if(!["hi","hinglish"].includes(locale))throw Error("READINESS_TRANSLATION_LOCALE_INVALID");
 if(!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{3,180}$/.test(model||""))throw Error("READINESS_TRANSLATION_MODEL_INVALID");
 const safe=safeDecisionPayload(readiness.checks);
 const codes=safe.codes.slice(0,20);
 const originals=codes.map(code=>label[code][0]);
 const source=originals.map((value,i)=>(i+1)+". "+value).join("\n");
 if(scanPII(source).detected)throw Error("READINESS_TRANSLATION_PII_BLOCKED");
 const language=locale==="hi"?"Hindi written in Devanagari":"conversational Hinglish written in Latin script";
 return {codes,originals,request:{model,messages:[
  {role:"system",content:"Translate administrative document-preparation checklist phrases only. No medical advice, coverage assessment or numbers. Return exactly the same number of numbered lines in the same order; no extra text."},
  {role:"user",content:"Translate these generic checklist actions to "+language+":\n"+source}
 ],max_completion_tokens:700,temperature:0}};
}
function decodeTranslation(text,codes,originals){
 if(typeof text!=="string"||text.length>6000)return null;
 const lines=text.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(lines.length!==codes.length)return null;
 const out=[];
 for(let i=0;i<lines.length;i++){
  const match=lines[i].match(new RegExp("^"+(i+1)+"[.)]\\s+(.+)$"));
  if(!match||!match[1]||match[1].length>280||scanPII(match[1]).detected)return null;
  out.push({code:codes[i],original:originals[i],translated:match[1],
   verified:false,source_document_text_unchanged:true});
 }
 return out;
}
async function translateWithSIE({client,env,readiness,locale}){
 const model=env.SIE_READINESS_TRANSLATION_MODEL;
 const cap=exactMicrocredits(env.SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS);
 if(cap<=0n||cap>1000000000n)throw Error("READINESS_TRANSLATION_CAP_INVALID");
 if(!client?.getModel||!client?.estimate||!client?.chatCompletions)throw Error("READINESS_TRANSLATION_API_UNAVAILABLE");
 const {codes,originals,request}=translationRequest(readiness,locale,model);
 const meta=await client.getModel(model);
 if(meta?.state!=="available"||!meta.inputs?.includes("text"))
   throw Error("READINESS_TRANSLATION_MODEL_UNAVAILABLE");
 const quote=await client.estimate("/v1/chat/completions",request);
 const micro=exactMicrocredits(quote?.estimated_credits_decimal??quote?.estimated_credits);
 if(micro>cap)throw Error("READINESS_TRANSLATION_OVER_CAP");
 const response=await client.chatCompletions(request);
 const translated=decodeTranslation(response?.choices?.[0]?.message?.content,codes,originals);
 if(!translated)throw Error("READINESS_TRANSLATION_UNALIGNED");
 return {locale,model,estimated_credits:(Number(micro)/1e6).toFixed(6),
  source_state_sha256:readiness.source_state_sha256,items:translated,
  quality:"UNVERIFIED_MODEL_TRANSLATION",source_document_text_unchanged:true,
  no_patient_data_sent:true,insurance_coverage_decision:null};
}
module.exports={translationRequest,decodeTranslation,translateWithSIE};
