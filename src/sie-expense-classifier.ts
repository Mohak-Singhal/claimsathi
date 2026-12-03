// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const crypto=require("node:crypto");
const catalog=require("../data/expense-catalog/catalog.json");
const {selectExpenseTerm}=require("./expense-selection");
const {exactMicrocredits}=require("./sie-image-qa");
const categories=Object.freeze(catalog.categories.map(c=>Object.freeze({
 id:c.id,label:c.label,source_ids:Object.freeze(c.source_ids||[])
})));
const categoryByLabel=new Map(categories.map(c=>[c.label.toLowerCase(),c]));
const categoryById=new Map(categories.map(c=>[c.id,c]));
const LABELS=Object.freeze(categories.map(c=>c.label));
const taxonomyHash=crypto.createHash("sha256").update(JSON.stringify(categories)).digest("hex");
const sha=s=>crypto.createHash("sha256").update(String(s)).digest("hex");
function cleanRowDescription(description){
 if(typeof description!=="string"||!description.trim()||description.length>300)
   throw Error("SIE_EXPENSE_ROW_UNUSABLE");
 const text=description.trim();
 // Avoid sending incidental contact or patient identifiers with an invoice row.
 if(/@|(?:\+?91[\s-]?)?[6-9]\d{9}\b|\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b|\b(?:patient|aadhaar|mobile|phone|email)\s*(?:name|number|id)?\s*[:=]/i.test(text))
   throw Error("SIE_EXPENSE_PII_REVIEW_REQUIRED");
 return text;
}
function parsedCandidate(response){
 if(!Array.isArray(response?.classifications))return {candidates:[],reason:"MALFORMED_MODEL_OUTPUT"};
 const used=new Set(),candidates=[];
 for(const item of response.classifications.slice(0,42)){
  const label=String(item?.label||"").trim();
  const category=categoryByLabel.get(label.toLowerCase())||categoryById.get(label);
  const score=item?.score;
  if(!category||used.has(category.id)||typeof score!=="number"||!Number.isFinite(score))continue;
  used.add(category.id);
  candidates.push({category_id:category.id,label:category.label,raw_score:score,
    score_kind:"raw_model_score_not_calibrated_probability"});
 }
 candidates.sort((a,b)=>b.raw_score-a.raw_score||a.category_id.localeCompare(b.category_id));
 return {candidates:candidates.slice(0,5),reason:candidates.length?"CANDIDATES_FOR_HUMAN_REVIEW":"NO_RECOGNIZED_CLASSIFICATION"};
}
function buildExpenseClassification({document,item,modelResponse,model,estimatedCredits,at=new Date().toISOString()}){
 if(!document||!item||!expenseReviewSourceIsCurrent(document)||
    item.source?.document_sha256!==document.sha256)
  throw Error("SIE_EXPENSE_SOURCE_MISMATCH");
 const text=cleanRowDescription(item.extracted?.description);
 const baseline=selectExpenseTerm(text,{sourceRef:item.source});
 const parsed=parsedCandidate(modelResponse);
 const top=parsed.candidates[0]||null,second=parsed.candidates[1]||null;
 const tied=Boolean(top&&second&&top.raw_score===second.raw_score);
 const baselineId=baseline.selected_catalogue_id||null;
 const modelId=tied?null:top?.category_id||null;
 const discrepancy=Boolean(modelId&&baselineId&&modelId!==baselineId);
 const status=discrepancy?"MODEL_BASELINE_DISAGREEMENT":
   modelId?(baselineId&&modelId===baselineId?"AGREEMENT_REQUIRES_HUMAN_CONFIRMATION":"MODEL_SUGGESTION_REQUIRES_HUMAN_CONFIRMATION"):
   "ABSTAIN_REQUIRES_HUMAN_REVIEW";
 return {
   kind:"CLAIMSATHI_SIE_EXPENSE_CLASSIFICATION_V1",status,
   source_document_id:document.id,source_sha256:document.sha256,
   ocr_text_sha256:document.bill_review.source_text_sha256,
   item_id:item.id,item_description_sha256:sha(text),
   taxonomy_sha256:taxonomyHash,taxonomy_version:catalog.version,
   model,estimated_credits:estimatedCredits||null,at,
   baseline:{category_id:baselineId,match_status:baseline.match_status,
     matching_method:baseline.matching_method},
   model_candidate_category_id:modelId,
   model_candidates:parsed.candidates,model_output_reason:tied?"MODEL_TIED_TOP_SCORES":parsed.reason,
   disagreement:discrepancy,human_confirmation_required:true,
   confirmed_category_id:null,review_only:true,
   insurance_coverage_decision:null,estimated_payable_paise:null
 };
}
function expenseReviewSourceIsCurrent(document){
 return Boolean(document?.extraction&&document?.bill_review&&
   document.bill_review.source_sha256===document.sha256&&
   document.bill_review.source_text_sha256===sha(document.extraction.text||""));
}
function currentExpenseClassification(document,item,model){
 const record=document?.expense_classifications?.[item?.id];
 if(!record||!expenseReviewSourceIsCurrent(document)||record.source_sha256!==document.sha256||
    record.ocr_text_sha256!==document.bill_review?.source_text_sha256||
    record.item_description_sha256!==sha(String(item.extracted?.description||"").trim())||
    record.taxonomy_sha256!==taxonomyHash||
    (model&&record.model!==model))return null;
 return record;
}
async function classifyExpenseRow({client,env,description}){
 const text=cleanRowDescription(description);
 const model=env.SIE_EXPENSE_CLASSIFY_MODEL;
 if(!client||!model||!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{3,180}$/.test(model))throw Error("SIE_EXPENSE_MODEL_NOT_CONFIGURED");
 const cap=exactMicrocredits(env.SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS);
 if(cap<=0n||cap>100000000n)throw Error("SIE_EXPENSE_CREDIT_CAP_INVALID");
 if(typeof client.getModel!=="function"||typeof client.estimate!=="function"||typeof client.extract!=="function")
   throw Error("SIE_EXPENSE_PROVIDER_CAPABILITY_UNAVAILABLE");
 const catalogModel=await client.getModel(model);
 if(catalogModel?.state!=="available"||!catalogModel.inputs?.includes("text")||!catalogModel.outputs?.includes("json"))
   throw Error("SIE_EXPENSE_MODEL_NOT_AVAILABLE");
 const body={items:[{text}],params:{labels:[...LABELS],options:{threshold:0}}};
 const quote=await client.estimate("/v1/extract/"+encodeURIComponent(model),body);
 const estimated=exactMicrocredits(quote?.estimated_credits_decimal??quote?.estimated_credits);
 if(estimated>cap)throw Error("SIE_EXPENSE_QUOTE_OVER_CAP");
 // One SDK extract invocation and no application-level fallback or bulk dispatch.
 // SDK transport may retry internally; reconcile provider charges after dispatch.
 const result=await client.extract(model,{text},{labels:[...LABELS],threshold:0});
 return {result,model,estimated_credits:(Number(estimated)/1e6).toFixed(6),
   rate_book_version:quote?.rate_book_version||null};
}
module.exports={LABELS,taxonomyHash,cleanRowDescription,parsedCandidate,buildExpenseClassification,
 currentExpenseClassification,expenseReviewSourceIsCurrent,classifyExpenseRow};
