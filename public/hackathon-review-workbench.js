"use strict";
(() => {
 const host=document.getElementById("reviewer-workbench");if(!host)return;
 const $=id=>document.getElementById(id);
 const kind=$("review-kind"),scenario=$("review-scenario"),amount=$("review-amount");
 const alias=$("review-name"),note=$("review-note"),message=$("review-message");
 const preview=$("review-preview"),confirm=$("review-confirm"),result=$("review-result");
 let current=null,request=null;
 function clear(){
  current=null;request=null;confirm.disabled=true;result.replaceChildren();
  message.textContent="The current revision changed; rerun rules before approval.";
 }
 for(const input of [kind,scenario,amount,alias,note])
  input.addEventListener("input",clear);
 function draft(){
  const reviewer_alias=alias.value.trim(),evidence_note=note.value.trim();
  const c=kind.value==="category"?
   {kind:"category",line_id:"OCR-2",
    category:"fictional_operating_procedures",clause_id:"FS2-PROC-02",
    reviewer_alias,evidence_note}:
   {kind:"amount",line_id:"OCR-2",amount_rupees:amount.value.trim(),
    reviewer_alias,evidence_note};
  return {variant:scenario.value,locale:"en",corrections:[c]};
 }
 function pane(title,value){
  const box=document.createElement("div");box.className="bridge-data-block";
  const label=document.createElement("h3");label.textContent=title;
  const pre=document.createElement("pre");pre.textContent=JSON.stringify(value,null,2);
  box.append(label,pre);result.append(box);
 }
 async function requestJSON(url,body){
  const response=await fetch(url,{method:"POST",cache:"no-store",
   headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error?.code||"REVIEW_REQUEST_REJECTED");
  if(data.synthetic_only!==true||data.new_hosted_sie_calls!==0||
     data.external_submission_performed!==false||
     data.financial_commitment_performed!==false||
     data.outgoing_messages.claimant!==null||
     data.outgoing_messages.insurer!==null)
    throw Error("Unsafe reviewer response rejected");
  return data;
 }
 preview.onclick=async()=>{
  clear();message.textContent="Re-evaluating a source-preserving fictional review revision…";
  try{
   const values=draft();
   const data=await requestJSON("/api/demo/reviewer/preview",values);
   request=values;current=data;
   message.textContent=data.ready_for_local_export?
    "Revision recalculated. Human-attested fictional mapping, not an SIE prediction. New approval required.":
    "HOLD — "+(data.evaluated_fictional_policy.reason||"Unresolved evidence")+
    ". No payout, communication or local JSON approval.";
   pane("Original image, OCR and revision digests",{
    original_image_sha256:data.original_invoice_image_sha256,
    original_ocr_sha256:data.original_recorded_ocr_sha256,
    previous_review_sha256:data.original_package_review_digest_sha256,
    revision_sha256:data.revision_digest_sha256,
    originally_billed_paise:data.original_ocr_amount_total_paise
   });
   pane("Human changes (NOT hosted SIE predictions)",data.proposed_corrections);
   pane("Re-evaluated fictional rules and holds",data.evaluated_fictional_policy);
   pane("Approval and external action safety",{
    review_status:data.reviewer_action,
    ready_for_local_export:data.ready_for_local_export,
    new_sie_calls:data.new_hosted_sie_calls,
    insurer_payable_paise:data.insurer_payable_paise,
    outgoing_messages:data.outgoing_messages,
    external_submission_performed:data.external_submission_performed
   });
   confirm.disabled=!data.ready_for_local_export;
  }catch(err){
   message.textContent="Review held: "+err.message;
  }
 };
 confirm.onclick=async()=>{
  if(!current||!request||!current.ready_for_local_export)return;
  const send={...request,
   reviewer_alias:alias.value.trim(),confirmed:true,
   expected_revision_digest_sha256:current.revision_digest_sha256};
  confirm.disabled=true;
  try{
   const data=await requestJSON("/api/demo/reviewer/approve",send);
   if(data.local_package_approval_status!==
     "SYNTHETIC_CORRECTED_REVIEW_ACKNOWLEDGED_FOR_LOCAL_EXPORT" ||
     data.local_export_only!==true)
    throw Error("Corrected JSON export not authorized");
   const blob=new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"});
   const url=URL.createObjectURL(blob),link=document.createElement("a");
   link.href=url;link.download="claimsathi-reviewed-fictional-revision.json";
   link.click();URL.revokeObjectURL(url);
   message.textContent="Revised fictional JSON downloaded locally after human confirmation. "+
    "Original hosted SIE OCR unchanged; no payment or insurer message.";
  }catch(err){
   message.textContent="Approval held: "+err.message;
  }finally{confirm.disabled=!current?.ready_for_local_export;}
 };
})();
