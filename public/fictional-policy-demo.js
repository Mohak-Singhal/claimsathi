"use strict";
(() => {
 const root=document.getElementById("fictional-live-policy");
 if(!root)return;
 const status=document.getElementById("fictional-policy-status");
 const actions=document.getElementById("fictional-policy-actions");
 const result=document.getElementById("fictional-policy-result");
 const language=document.getElementById("fictional-policy-locale");
 const variants=[
  ["complete","Executable caps, exclusions, deductible and copay"],
  ["unmatched","Unknown bill line — no guessed clause"],
  ["unclear","Unknown policy version — ask for schedule"],
  ["duplicate","Prior reimbursement — hold"]
 ];
 const pre=(label,value)=>{
  const title=document.createElement("h3");title.textContent=label;
  const content=document.createElement("pre");
  content.textContent=typeof value==="string"?value:JSON.stringify(value,null,2);
  result.append(title,content);
 };
 async function run(variant){
  status.textContent="Executing fictional rules on the server — no SIE inference or credit usage.";
  result.replaceChildren();
  actions.querySelectorAll("button").forEach(b=>
   b.setAttribute("aria-pressed",String(b.dataset.variant===variant)));
  try{
   const url="/api/demo/fictional-policy?variant="+encodeURIComponent(variant)+
     "&locale="+encodeURIComponent(language.value);
   const response=await fetch(url,{cache:"no-store"});
   if(!response.ok)throw Error("Fictional policy endpoint unavailable ("+response.status+")");
   const data=await response.json();
   if(data.synthetic_only!==true ||
       data.mode!=="LIVE_LOCAL_FICTIONAL_RULES_NOT_SIE_INFERENCE" ||
       data.external_messages_sent!==0 ||
       data.sie_inference_calls!==0)
    throw Error("Unsafe or mislabeled example");
   status.textContent=data.status+" · executable LOCAL rules only · SIE calls: 0 · "+
     "insurer submission: never";
   pre("Evidence-bound source IDs and hashes",data.sources);
   pre("Line-by-line terminology, fictional policy clauses and exact paise",
    data.rows);
   if(data.status==="CLARIFICATION_REQUIRED")
    pre("Clarification / abstention",data.clarifications);
   else{
    pre("Fictional policy calculations",{
     billed_total_paise:data.billed_total_paise,
     after_line_caps_and_exclusions_paise:data.after_line_caps_and_exclusions_paise,
     deductible_paise:data.deductible_paise,
     illustrative_copay_paise:data.illustrative_copay_paise,
     illustrative_after_policy_paise:data.illustrative_after_policy_paise,
     insurer_estimated_payable_paise:data.insurer_estimated_payable_paise
    });
    pre("Clause-by-clause calculation trail",data.calculation_steps);
    pre("Localized preview — NOT externally sent",
      data.claimant_message_draft_for_review_only);
   }
   pre("Review/guard safety boundary",{
    human_approval_required:data.human_approval_required,
    message_guard:data.outgoing_guard_status,
    message_sent:false,
    financial_commitment:false,
    no_real_policy_coverage_conclusion:true
   });
  }catch(err){
   status.textContent="Cannot execute fictional demo. No success claimed.";
   pre("Error",err.message);
  }
 }
 for(const [variant,label] of variants){
  const b=document.createElement("button");b.type="button";b.textContent=label;
  b.dataset.variant=variant;b.setAttribute("aria-pressed","false");
  b.onclick=()=>run(variant);
  actions.appendChild(b);
 }
 language.onchange=()=>{
  const selected=[...actions.querySelectorAll("button")].find(b=>
    b.getAttribute("aria-pressed")==="true");
  run(selected?.dataset.variant||"complete");
 };
 run("complete");
})();
