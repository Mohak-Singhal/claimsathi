"use strict";
(() => {
 const panel=document.getElementById("sie-policy-bridge");
 if(!panel)return;
 const $=id=>document.getElementById(id);
 const status=$("bridge-status");
 const outcomes=$("bridge-outcome");
 const evidence=$("bridge-evidence");
 const detail=$("bridge-evidence-detail");
 const stage=$("bridge-stages");
 const approval=$("bridge-approve");
 const feedback=$("bridge-feedback");
 const locale=$("bridge-locale");
 const scenarios=$("bridge-scenarios");
 const display=$("bridge-json");
 const reviewer=$("bridge-reviewer");
 const modelNote=$("bridge-model-note");
 const image=$("bridge-source-image");
 const controls=[
  ["complete","1 · Complete review draft"],
  ["without-alias","2 · Unknown abbreviation"],
  ["duplicate","3 · Duplicate hold"],
  ["unverified-policy","4 · Missing policy"]
 ];
 let active=null,variant="complete",loaded=false;
 const el=(name,cls,textValue)=>{
  const n=document.createElement(name);
  if(cls)n.className=cls;
  if(textValue!==undefined)n.textContent=String(textValue);
  return n;
 };
 const section=(label,value)=>{
  const div=el("div","bridge-data-block");
  div.append(el("h3","",label),el("pre","",JSON.stringify(value,null,2)));
  return div;
 };
 const rupees=p=>p==null?"Unknown":
  "₹"+(Number(BigInt(p))/100).toLocaleString("en-IN",
    {minimumFractionDigits:2,maximumFractionDigits:2});
 const setStage=(label,description,done)=>{
  const item=el("div","bridge-stage"+(done?" verified":""));
  item.append(el("strong","",label),el("small","",description));
  stage.append(item);
 };
 const renderRow=(row)=>{
  detail.replaceChildren();
  detail.append(el("h3","","Evidence for "+row.line_id));
  detail.append(el("p","muted","The image is the original fictional PNG. No pixel coordinates were recorded by SIE for this OCR row, so no fabricated box is shown."));
  detail.append(section("SIE OCR row excerpt",{
   row_index:row.ocr_source_row_index,
   text:row.ocr_source_excerpt,
   source_image_sha256:row.invoice_document_sha256
  }));
  detail.append(section("Terminology selection and confidence basis",row.terminology));
  detail.append(section("Exact fictional policy clause",row.selected_fictional_clause||
   {status:"No exact source-linked clause. Human clarification required."}));
  detail.append(section("Line computation (integer paise)",{
   billed_amount_paise:row.billed_amount_paise,
   illustrative_allowed_paise:row.illustrative_line_allowed_paise,
   illustrative_reduction_paise:row.illustrative_line_reduction_paise,
   status:row.status,
   amount_is_real_insurer_payable:false
  }));
 };
 function paint(r){
  outcomes.replaceChildren();evidence.replaceChildren();
  stage.replaceChildren();feedback.textContent="";
  approval.disabled=!r.ready_for_local_export;
  image.src="/api/demo/sie-policy-bridge/source-image";
  modelNote.textContent="Original hosted SIE OCR recorded earlier. This request re-parses its saved transcript "+
   "and executes local fictional rules. New SIE credits: 0. Original SHA-256: "+
   r.evidence_sources[0].sha256.slice(0,12)+"…";
  setStage("1 · Source", "Fictional PNG SHA-256 verified against original fixture",true);
  setStage("2 · Recorded SIE OCR",r.sie_receipts.model_names.join(" + ")+
   " · NOT a new hosted call",true);
  setStage("3 · Typed JSON",r.typed_invoice.extracted_items.length+
   " source-linked rows, amount crosscheck passed",true);
  const applied=r.financial_rule_review.clauses_executed===true;
  setStage("4 · Fictional policy rules",applied?
    "Exact clauses, caps, deductible, copay":"Held because source or history is uncertain",applied);
  setStage("5 · SIE Guard", "Not rerun for new drafts; outward messages withheld",false);
  setStage("6 · Human approval",r.ready_for_local_export?
    "Reviewer acknowledgement required for local JSON export":
    "Cannot approve an unresolved claim",false);
  status.textContent=r.ready_for_local_export?
    "Prepared from historical hosted OCR → current executable fictional policy · human review required":
    "On hold: "+(r.financial_rule_review.reason||r.state);
  for(const [label,text] of [
   ["Source billed total",rupees(r.typed_invoice.bill_total_paise)],
   ["Illustrative after fictional rules",rupees(r.financial_rule_review.illustrative_after_policy_paise)],
   ["Human review",r.ready_for_local_export?"Required before export":"HOLD — fix evidence first"],
   ["Insurer approved amount","Unknown / not decided"]
  ]){
   const box=el("div","stat");
   box.append(el("small","label",label),el("strong","",text));
   outcomes.append(box);
  }
  const table=el("table","bridge-table");
  const head=el("thead");
  const hr=el("tr");
  for(const label of ["OCR invoice item","Billed","Fictional clause","Illustrative","Match"]){
   hr.append(el("th","",label));
  }
  head.append(hr);table.append(head);
  const body=el("tbody");
  for(const row of r.financial_rule_review.rows){
   const tr=el("tr");
   tr.tabIndex=0;
   tr.setAttribute("role","button");
   tr.setAttribute("aria-label","Inspect source for "+row.original_description);
   for(const value of [
    row.original_description,rupees(row.billed_amount_paise),
    row.selected_fictional_clause?.id||"Unresolved",
    rupees(row.illustrative_line_allowed_paise),
    row.terminology.match_status]){
    tr.append(el("td","",value));
   }
   tr.onclick=()=>{
    for(const prior of body.querySelectorAll("tr"))prior.setAttribute("aria-selected","false");
    tr.setAttribute("aria-selected","true");
    renderRow(row);
   };
   tr.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();tr.click();}};
   body.append(tr);
  }
  table.append(body);evidence.append(table);
  if(r.financial_rule_review.rows.length)body.firstChild.click();
  else{
   detail.replaceChildren();
   detail.append(el("h3","","Review hold"));
   detail.append(section("Questions needed to proceed",r.financial_rule_review.clarifications||[]));
  }
  display.textContent=JSON.stringify({
   processing_mode:r.processing_mode,source_evidence:r.evidence_sources,
   typed_invoice:r.typed_invoice,financial_rule_review:r.financial_rule_review,
   guard:r.guard,approval:r.local_package_approval_status,
   review_digest_sha256:r.review_digest_sha256
  },null,2);
 }
 async function run(v){
  variant=v;active=null;loaded=false;approval.disabled=true;
  status.textContent="Verifying the frozen OCR source and executing fictional policy rules…";
  outcomes.replaceChildren();evidence.replaceChildren();detail.replaceChildren();
  feedback.textContent="";
  for(const b of scenarios.querySelectorAll("button"))
   b.setAttribute("aria-pressed",String(b.dataset.variant===v));
  try{
   const response=await fetch("/api/demo/sie-policy-bridge?variant="+
     encodeURIComponent(v)+"&locale="+encodeURIComponent(locale.value),
     {cache:"no-store"});
   const parsed=await response.json();
   if(!response.ok)throw Error(parsed.error?.code||"Unverified evidence");
   if(parsed.synthetic_only!==true||
     parsed.processing_mode!=="RECORDED_HOSTED_SIE_OUTPUT_NOT_LIVE"||
     parsed.sie_inference_triggered_by_this_request!==false ||
     parsed.external_submission_performed!==false ||
     parsed.financial_commitment_performed!==false ||
     parsed.messages.outgoing_claimant!==null||
     parsed.messages.outgoing_insurer!==null)
    throw Error("Unsafe or mislabeled demo response");
   active=parsed;loaded=true;paint(parsed);
  }catch(e){
   status.textContent="Demo evidence could not be verified. No approval or message released.";
   feedback.textContent=e.message;active=null;approval.disabled=true;
  }
 }
 for(const [id,label] of controls){
  const b=el("button","",label);
  b.type="button";b.dataset.variant=id;
  b.onclick=()=>run(id);
  scenarios.append(b);
 }
 locale.onchange=()=>run(variant);
 approval.onclick=async()=>{
  if(!loaded||!active||!active.ready_for_local_export){
   feedback.textContent="No reviewable package is available.";return;
  }
  const alias=reviewer.value.trim();
  if(!/^[A-Za-z0-9 _-]{2,40}$/.test(alias)){
   feedback.textContent="Enter a fictional reviewer alias (2–40 simple characters).";return;
  }
  approval.disabled=true;feedback.textContent="Checking the latest evidence digest…";
  try{
   const res=await fetch("/api/demo/sie-policy-bridge/approve",{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({
     variant,locale:locale.value,
     expected_review_digest_sha256:active.review_digest_sha256,
     confirmed:true,reviewer_alias:alias
    })
   });
   const j=await res.json();
   if(!res.ok)throw Error(j.error?.code||"Approval rejected");
   if(j.local_package_approval_status!=="SYNTHETIC_REVIEWER_ACKNOWLEDGED_FOR_LOCAL_EXPORT"||
     j.external_submission_performed!==false||
     j.messages.outgoing_claimant!==null||j.messages.outgoing_insurer!==null)
    throw Error("Unsafe export rejected");
   // Browser only, deliberately no insurer API, network upload or payment.
   const blob=new Blob([JSON.stringify(j,null,2)+"\n"],{type:"application/json"});
   const link=document.createElement("a");
   link.href=URL.createObjectURL(blob);
   link.download="claimsathi-fictional-human-reviewed-"+j.variant+".json";
   link.click();URL.revokeObjectURL(link.href);
   feedback.textContent="Fictional package acknowledged and downloaded locally. "+
     "This does NOT approve an insurance claim, send a message or move money.";
  }catch(e){
   feedback.textContent="Approval/JSON export held: "+e.message;
  }finally{approval.disabled=!active?.ready_for_local_export;}
 };
 // Stable deep-link for judges and the browser-captured abstention demo.
 const initial=typeof location!=="undefined"&&typeof URLSearchParams!=="undefined"?
  new URLSearchParams(location.search).get("bridge"):null;
 run(controls.some(([id])=>id===initial)?initial:"complete");
})();
