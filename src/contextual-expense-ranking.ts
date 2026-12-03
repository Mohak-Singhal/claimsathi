// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Explicit context signals for medical-bill terminology, not policy eligibility.
// Never infer coverage, payable, admission eligibility, or insurer rules.
// A category is only proposed when a bounded phrase unambiguously establishes it.
const {normalizeExpensePhrase}=require("./workflow-evaluator");
const rules=Object.freeze([
  {id:"EXPLICIT_PRE_ADMISSION_CONTEXT",category:"pre_hospitalization",
    test:t=>/\b(?:before|prior to|preceding|leading up to)\b.{0,80}\b(?:hospital|admission|admitted|hospitalization|hospitalisation|inpatient)\b/.test(t)
      || /\b(?:pre admission|pre hospitalization|pre hospitalisation|preadmission)\b/.test(t)
      || /\b(?:in days|days|week|weeks)\b.{0,50}\b(?:before|prior to)\b.{0,50}\b(?:admission|hospitalization|hospitalisation)\b/.test(t)},
  {id:"EXPLICIT_POST_DISCHARGE_CONTEXT",category:"post_hospitalization",
    test:t=>/\b(?:after|following)\b.{0,80}\b(?:discharge|discharged|leaving hospital|hospital discharge|hospital stay|hospital exit)\b/.test(t)
      || /\b(?:post discharge|postdischarge|post hospitalization|post hospitalisation)\b/.test(t)
      || /\b(?:discharge|discharged)\b.{0,50}\b(?:follow up|followup|recovery|review|aftercare)\b/.test(t)},
  {id:"FAMILY_ATTENDANT_CONTEXT",category:"attendant_expenses",
    test:t=>/\b(?:family|relative|spouse|parent|mother|father|caregiver|companion|attendant|accompanying|visitor)\b/.test(t)
      && /\b(?:cot|bed|bedding|stay|rent|lodging|accommodation|food|meal|diet|visitor pass|overnight|sleep|charges|fee)\b/.test(t)},
  {id:"EXPLICIT_NURSING_SERVICE",category:"nursing_charges",
    test:t=>/\b(?:nurse|nurses|nursing)\b/.test(t)
      && /\b(?:monitoring|staff|care|shift|service|rounds|round|fee|charge|bedside|ward)\b/.test(t)},
]);
function contextualTerm(raw){
  if(typeof raw!=="string" || !raw.trim() || raw.length>400)return null;
  const t=normalizeExpensePhrase(raw).normalized_text;
  // Explicit negation and competing time periods are ambiguous: hold the override.
  if(/\b(?:not|without|excluding|excluded|except|denied|refund)\b/.test(t))return null;
  if(/\b(?:family|relative|attendant|caregiver|companion)\b/.test(t) &&
     /\b(?:nurse|nurses|nursing)\b/.test(t))return null;
  const found=rules.filter(r=>r.test(t));
  // Never override if more than one category-specific context is present.
  if(found.length!==1)return null;
  const r=found[0];
  return {category:r.category,rule_id:r.id,review_required:true,
    insurance_coverage_decision:null,estimated_payable_paise:null};
}
module.exports={contextualTerm};
