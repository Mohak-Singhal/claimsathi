// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const crypto=require("node:crypto");
const {safeDecisionPayload,scanPII}=require("./privacy-screen");
const {exactMicrocredits}=require("./sie-image-qa");
const label={
 bill_missing:["Upload an itemized hospital bill","आइटमवार अस्पताल बिल अपलोड करें","Itemized hospital bill upload karein"],
 bill_ocr_pending:["Extract the hospital bill and inspect the original","अस्पताल बिल का विवरण निकालें और मूल बिल जाँचें","Hospital bill extract karke original check karein"],
 bill_review_pending:["Review each OCR bill line against the original","हर OCR बिल पंक्ति को मूल बिल से मिलाएँ","Har OCR bill line original se verify karein"],
 bill_discrepancy:["Resolve arithmetic discrepancies against the original bill","मूल बिल से राशि के अंतर की जाँच करें","Original bill se amount difference check karein"],
 bill_visual_warning:["Review visual bill warnings and rescan if necessary","बिल की तस्वीर में चेतावनियाँ जाँचें; ज़रूरत हो तो फिर स्कैन करें","Bill image warnings dekhein; zarurat ho to rescan karein"],
 expense_disagreement:["Resolve conflicting expense categories manually","खर्च की अलग-अलग श्रेणी सुझावों की जाँच करें","Expense categories ka disagreement manually check karein"],
 policy_schedule_missing:["Add the applicable policy schedule and endorsements","लागू पॉलिसी शेड्यूल और एंडोर्समेंट जोड़ें","Applicable policy schedule aur endorsements add karein"],
 policy_wording_missing:["Provide exact policy wording for clause checking","क्लॉज़ जाँच के लिए सही पॉलिसी शब्दावली दें","Exact policy wording clause check ke liye dein"],
 discharge_summary_missing_conditional:["Check whether the insurer requires a discharge summary","जाँचें कि बीमाकर्ता को डिस्चार्ज सारांश चाहिए या नहीं","Check karein insurer ko discharge summary chahiye ya nahi"],
 source_integrity_unverified:["Verify the original file and source version","मूल फ़ाइल और उसका संस्करण जाँचें","Original source file aur version verify karein"],
 financial_rule_review_pending:["Qualified reviewer must verify financial-rule applicability","वित्तीय नियमों की लागू होने की स्थिति विशेषज्ञ से जँचवाएँ","Financial rules qualified reviewer se verify karvayein"],
 expert_review_pending:["Independent professional review remains pending","स्वतंत्र विशेषज्ञ की समीक्षा अभी बाकी है","Independent expert review abhi pending hai"],
 no_blockers_detected:["No checklist blockers detected; human confirmation is still required","इस सूची में रुकावट नहीं मिली; फिर भी मानव जाँच ज़रूरी है","Checklist me blocker nahi mila; human verification phir bhi zaruri hai"]
};
const allowed=new Set(Object.keys(label));
const hash=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
function buildReadiness(claim,{sourceIntegrity=null}={}){
 if(!claim||!Array.isArray(claim.documents))throw Error("READINESS_CLAIM_REQUIRED");
 const docs=claim.documents;
 const bill=docs.filter(x=>x.kind==="hospital_bill");
 const checks=[];
 function add(code,blocking=true,documentId=null){
  if(!allowed.has(code))throw Error("READINESS_CODE_INVALID");
  if(!checks.some(x=>x.code===code&&x.document_id===documentId))
   checks.push({code,severity:blocking?"action_required":"conditional",document_id:documentId});
 }
 if(!bill.length)add("bill_missing");
 for(const doc of bill){
  if(typeof sourceIntegrity==="function"&&sourceIntegrity(doc)===false)
    add("source_integrity_unverified",true,doc.id);
  const revision=doc.bill_review?.source_text_sha256;
  if(!doc.extraction?.text||!doc.bill_review)add("bill_ocr_pending",true,doc.id);
  else if(doc.bill_review.source_sha256!==doc.sha256||
          revision!==crypto.createHash("sha256").update(String(doc.extraction.text)).digest("hex"))
    add("source_integrity_unverified",true,doc.id);
  else{
   if(doc.bill_review.status!=="RECONCILED_AFTER_CLAIMANT_REVIEW")
     add("bill_review_pending",true,doc.id);
   if(doc.bill_review.status==="DISCREPANCY_HOLD"||doc.bill_review.arithmetic_status==="DISCREPANCY_HOLD")
     add("bill_discrepancy",true,doc.id);
  }
  if(doc.visual_verification?.source_sha256===doc.sha256&&
    Array.isArray(doc.visual_verification.warnings)&&
    doc.visual_verification.warnings.length&&!doc.visual_verification.human_review)
     add("bill_visual_warning",true,doc.id);
  if(Object.values(doc.expense_classifications||{}).some(x=>x&&
    x.source_sha256===doc.sha256&&x.ocr_text_sha256===revision&&x.disagreement))
    add("expense_disagreement",true,doc.id);
 }
 if(!docs.some(d=>d.kind==="policy_schedule"))add("policy_schedule_missing");
 const referencedWording=(claim.policy_checks||[]).some(check=>
    (check.evidence_refs||[]).some(ref=>typeof ref.source_url==="string"&&ref.source_url.startsWith("https://"))||
    typeof check.source_reference?.source_url==="string");
 if(!referencedWording)add("policy_wording_missing",false);
 if(!docs.some(d=>d.kind==="discharge_summary"))
    add("discharge_summary_missing_conditional",false);
 const rules=claim.financial_rule_readiness;
 if(rules&&rules.status!=="APPROVED_BY_QUALIFIED_REVIEWER")
    add("financial_rule_review_pending",true);
 // A claimant's draft-package approval is not an independent expert sign-off.
 add("expert_review_pending",false);
 if(!checks.length)add("no_blockers_detected",false);
 const critical=checks.filter(c=>c.severity==="action_required");
 return {protocol:"CLAIMSATHI_PREPARATION_READINESS_V1",
  status:critical.length?"ACTION_REQUIRED":"CHECKLIST_NO_BLOCKERS_HUMAN_REVIEW_REQUIRED",
  action_required:critical.length,checks,original_document_count:docs.length,
  source_state_sha256:hash({documents:docs.map(d=>({id:d.id,sha256:d.sha256,
    actual_ocr_text_sha256:hash(String(d.extraction?.text||"")),ocr_revision:d.bill_review?.source_text_sha256||null,
    review_revision:d.bill_review?.review_revision||0,review_status:d.bill_review?.status||null,
    visual_warning_codes:d.visual_verification?.warnings||[],visual_reviewed:!!d.visual_verification?.human_review,
    expense_statuses:Object.values(d.expense_classifications||{}).map(v=>({status:v.status,disagreement:v.disagreement}))})),
    source_integrity_checks:typeof sourceIntegrity==="function"?docs.map(d=>({id:d.id,intact:sourceIntegrity(d)})):null,
    financial_rule_status:claim.financial_rule_readiness?.status||null,
    expert_review_status:claim.approved_at||null,
    policy_check_statuses:(claim.policy_checks||[]).map(x=>x.status||null)}),
  review_only:true,external_submission_allowed:false,
  insurance_coverage_decision:null,estimated_payable_paise:null,
  disclaimer:"Readiness is a document-preparation checklist, not policy eligibility, insurer approval or a payable estimate."};
}
function localizedReadiness(readiness,locale){
 if(!["en","hi","hinglish"].includes(locale))throw Error("READINESS_LOCALE_UNSUPPORTED");
 const index={en:0,hi:1,hinglish:2}[locale];
 return {locale,source_state_sha256:readiness.source_state_sha256,
  status:readiness.status,items:readiness.checks.map(c=>({
    code:c.code,severity:c.severity,document_id:c.document_id,
    original:label[c.code][0],translated:label[c.code][index],
    official_source_text_replaced:false
  })),review_only:true,translation_quality:"FIXED_HUMAN_REVIEW_REQUIRED",
  source_document_text_unchanged:true};
}
function decodeDecision(result){
 // Provider response is advisory. Never accept a model assertion that evidence is ready.
 const raw=result?.decision??result?.data?.decision??result?.classifications?.[0]?.label??null;
 const candidate=typeof raw==="string"?raw.trim().toLowerCase():null;
 return ["needs_manual_review","request_missing_documents","unknown"].includes(candidate)?
  candidate:"unknown";
}
async function askDecide({client,env,readiness}){
 if(!client||!env.SIE_READINESS_DECIDE_MODEL)throw Error("READINESS_DECIDE_DISABLED");
 const cap=exactMicrocredits(env.SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS);
 if(cap<=0n||cap>100000000n)throw Error("READINESS_DECIDE_CAP_INVALID");
 if(!client.getModel||!client.estimate||!client.extract)throw Error("READINESS_DECIDE_API_UNAVAILABLE");
 const model=env.SIE_READINESS_DECIDE_MODEL;
 const metadata=await client.getModel(model);
 if(metadata?.state!=="available"||!metadata.inputs?.includes("text")||!metadata.outputs?.includes("json"))
  throw Error("READINESS_DECIDE_MODEL_UNAVAILABLE");
 // Restricted enums, not patient data, exact wording, amounts or identifiers.
 const payload=safeDecisionPayload(readiness.checks);
 const input={text:JSON.stringify(payload)};
 if(scanPII(input.text).detected)throw Error("READINESS_DECIDE_PII_BLOCKED");
 const options={labels:["needs_manual_review","request_missing_documents","unknown"],threshold:0};
 const quote=await client.estimate("/v1/extract/"+encodeURIComponent(model),
  {items:[input],params:{labels:options.labels,options:{threshold:0}}});
 const credits=exactMicrocredits(quote?.estimated_credits_decimal??quote?.estimated_credits);
 if(credits>cap)throw Error("READINESS_DECIDE_OVER_CAP");
 const result=await client.extract(model,input,options);
 return {status:"ADVISORY_ONLY",suggestion:decodeDecision(result),
  model,estimated_credits:(Number(credits)/1e6).toFixed(6),
  checklist_status_unchanged:readiness.status,
  checklist_hash:readiness.source_state_sha256,
  no_patient_text_sent:true,can_clear_blockers:false,
  insurance_coverage_decision:null,estimated_payable_paise:null};
}
module.exports={buildReadiness,localizedReadiness,askDecide,decodeDecision,label};
