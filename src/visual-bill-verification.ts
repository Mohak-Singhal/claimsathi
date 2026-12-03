// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const crypto=require("node:crypto");
const HASH=/^[a-f0-9]{64}$/;
const VISUAL_STATES=new Set(["yes","no","uncertain"]);
function paiseFromVisual(value){
  if(typeof value!=="string"||!/^(?:0|[1-9]\d{0,10})(?:\.\d{1,2})?$/.test(value))return null;
  const [w,f=""]=value.split(".");
  return (BigInt(w)*100n+BigInt((f+"00").slice(0,2))).toString();
}
function parseVisionResponse(raw){
  if(typeof raw!=="string"||raw.length>2500) return null;
  let parsed;
  try{parsed=JSON.parse(raw.trim());}catch{return null;}
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return null;
  if(!["cropped","complete","uncertain"].includes(parsed.page_edges)||
     !VISUAL_STATES.has(parsed.text_unreadable)||
     !VISUAL_STATES.has(parsed.table_cutoff)||
     !(parsed.visible_final_total===null||paiseFromVisual(parsed.visible_final_total)!==null)||
     typeof parsed.notes!=="string"||parsed.notes.length>400)return null;
  return {page_edges:parsed.page_edges,text_unreadable:parsed.text_unreadable,
    table_cutoff:parsed.table_cutoff,visible_final_total_paise:paiseFromVisual(parsed.visible_final_total),
    notes:parsed.notes.slice(0,400)};
}
function compareVisualBill({rawAnswer,document,billReview,model,estimatedCredits=null,at=new Date().toISOString()}){
  if(!document||!HASH.test(document.sha256)||!billReview||
     billReview.source_sha256!==document.sha256||typeof rawAnswer!=="string")
    throw Error("VISUAL_BILL_SOURCE_INVALID");
  const observed=parseVisionResponse(rawAnswer);
  const ocrTextHash=crypto.createHash("sha256").update(String(document.extraction?.text||"")).digest("hex");
  const ocrTotals=billReview.totals_paise||{};
  const ocr=ocrTotals.grand_total??ocrTotals.total_amount??ocrTotals.bill_total??
    ocrTotals.net_amount??ocrTotals.amount_payable??null;
  const ocrPaise=typeof ocr==="string"&&/^\d+$/.test(ocr)?ocr:null;
  const warnings=[];
  if(!observed)warnings.push("VISUAL_MODEL_OUTPUT_UNUSABLE");
  else{
    if(observed.page_edges==="cropped"||observed.table_cutoff==="yes")warnings.push("POSSIBLY_CROPPED_BILL");
    if(observed.text_unreadable==="yes")warnings.push("POSSIBLY_UNREADABLE_IMAGE");
    if(observed.visible_final_total_paise&&ocrPaise&&observed.visible_final_total_paise!==ocrPaise)
      warnings.push("VISUAL_OCR_TOTAL_DISAGREEMENT");
    if(!observed.visible_final_total_paise||!ocrPaise)warnings.push("TOTAL_NOT_CROSSCHECKABLE");
    if(observed.page_edges==="uncertain"||observed.table_cutoff==="uncertain"||observed.text_unreadable==="uncertain")
      warnings.push("VISUAL_UNCERTAINTY");
  }
  return {status:"HUMAN_REVIEW_REQUIRED",kind:"VISUAL_BILL_VERIFICATION_V1",
    document_id:document.id,source_sha256:document.sha256,ocr_text_sha256:ocrTextHash,
    model,estimated_credits:estimatedCredits,at,observations:observed,warnings,
    comparison:{ocr_total_paise:ocrPaise,visual_suggested_total_paise:observed?.visible_final_total_paise??null,
      status:observed?.visible_final_total_paise&&ocrPaise?
        observed.visible_final_total_paise===ocrPaise?"MATCH_SUGGESTED_NOT_VERIFIED":"DISAGREEMENT_NEEDS_SOURCE_CHECK":"UNAVAILABLE"},
    human_review:null,review_only:true,coverage_decision:null,estimated_payable_paise:null};
}
function visualReviewIsCurrent(doc){
  const v=doc?.visual_verification;
  if(!v||v.source_sha256!==doc.sha256||v.ocr_text_sha256!==
     crypto.createHash("sha256").update(String(doc.extraction?.text||"")).digest("hex"))return false;
  return true;
}
module.exports={parseVisionResponse,compareVisualBill,visualReviewIsCurrent,paiseFromVisual};