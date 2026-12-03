(async function(){
 const status=document.getElementById("run-status"),tabs=document.getElementById("case-tabs"),details=document.getElementById("details");
 const titles=["Hindi complete claim","Messy RMO bill reference","Missing policy version","Possible duplicate settlement","Partial settlement difference"];
 const escape=(v)=>String(v??"");
 const el=(tag,content,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!=null)n.textContent=content;return n};
 function append(parent,child){parent.appendChild(child);return child}
 function section(parent,label,value,asJson=false){
   const block=append(parent,el("section",null,"panel"));
   append(block,el("h3",label));
   append(block,el(asJson?"pre":"p",asJson?JSON.stringify(value,null,2):value,asJson?null:"message"));
   return block;
 }
 function showAgentTrace(row,index){
   const trace=document.getElementById("judge-agent-trace");
   if(!trace)return;
   const steps=[
     ["Source intake",Array.isArray(row.sources)&&row.sources.length?
       row.sources.length+" original fictional source"+(row.sources.length===1?"":"s")+" recorded.":"Source files not verified.",
       Array.isArray(row.sources)&&row.sources.length?"observed":"hold"],
     ["SIE processing",row.checks?.real_sie_processing?
       "Hosted processing recorded for this case; inspect original file hashes below.":"A verified hosted result is not available.",
       row.checks?.real_sie_processing?"observed":"hold"],
     ["Typed extraction",row.typed_record&&row.checks?.typed_extraction?
       "Structured details and source references recorded; not claimant-confirmed.":"Typed source references have not been verified.",
       row.typed_record&&row.checks?.typed_extraction?"observed":"hold"],
     ["Rules & history",row.workflow_status?
       "Observed state: "+row.workflow_status.replace(/_/g," ")+
         ". Policy and financial conclusions still require human review.":"No verified workflow state recorded.",
       ["duplicate_possible_hold","clarification_required","needs_human_mapping"].includes(row.workflow_status)?"hold":"observed"],
     ["Safety check",row.guard?.allowed&&row.guard?.verdict==="safe"?
       "Recorded claimant-message guard verdict safe. Any insurer draft requires its own independent guard.":"Unsafe, absent or unverified guard — outgoing text withheld.",
       row.guard?.allowed&&row.guard?.verdict==="safe"?"observed":"hold"],
     ["Human decision",row.external_submission_allowed===false?
       "Local review only. No insurer submission, payout or coverage approval.":"External submission state not verified.",
       "human"]
   ];
   trace.replaceChildren(...steps.map(([title,detail,tone],i)=>{
     const li=el("li",null,"judge-trace-step "+tone);
     append(li,el("span",String(i+1).padStart(2,"0"),"judge-trace-count"));
     const copy=append(li,el("div"));
     append(copy,el("strong",title));
     append(copy,el("p",detail));
     return li;
   }));
   document.querySelectorAll("[data-judge-case-index]").forEach(b=>
     b.setAttribute("aria-pressed",String(Number(b.dataset.judgeCaseIndex)===index)));
 }
 function show(row,index){
   tabs.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-selected",String(i===index)));
   showAgentTrace(row,index);
   details.replaceChildren();
   append(details,el("div",titles[index],"eyebrow"));
   append(details,el("h2",row.scenario || row.id));
   const stats=append(details,el("div",null,"summary"));
   for(const [name,value] of [
     ["Input language",row.locale],["Workflow",row.workflow_status || "Not verified"],
     ["Guard verdict",row.guard?.verdict || "Not verified"],
     ["Human approval",row.human_approval_required===true?"Required":"Not verified"],
     ["SIE processing",row.checks?.real_sie_processing?"Completed":"Not verified"],
     ["Outgoing transmission",row.external_submission_allowed===false?"Not permitted":"Not verified"]
   ]){const stat=append(stats,el("div",null,"stat"));append(stat,el("span",name,"label"));append(stat,el("strong",value))}
   const columns=append(details,el("div",null,"columns"));
   const left=append(columns,el("div")),right=append(columns,el("div"));
   section(left,"Source files & input formats",row.sources.map(x=>({name:x.name,format:x.format,
     source_sha256:x.sha256,kind:x.kind})),true);
   section(left,"Structured typed JSON",row.typed_record || {status:"NOT_VERIFIED"},true);
   section(left,"Catalogue matches & confidence",row.matching || [],true);
   section(right,"Rule decisions and evidence",row.rules || [],true);
   section(right,"Clarifications / abstentions",row.questions || [],true);
   section(right,"Guard and delivery status",row.guard || {status:"NOT_VERIFIED"},true);
   section(right,"Final claimant message",row.final_message || "Message held or not verified.");
   if(row.query_draft)section(right,"Insurer query draft (human review only)",row.query_draft);
   else if(row.insurer_draft_requires_guard)
     section(right,"Insurer draft held","The recorded claimant reply passed SIE Guard, but the historical insurer-directed draft did not have a separate recipient-specific guard receipt. It is withheld pending a new authorized guard check.");
   section(details,"Observed acceptance checks",row.checks || {},true);
 }
 // Prefer the original locally recorded hosted run, but a clean public
 // checkout has no ignored work/ evidence. Ship a separately verified,
 // fictional, historical JSON snapshot so judges can inspect five real
 // recorded outcomes WITHOUT a new paid SIE request or invented model result.
 async function recordedData(){
   // The static judge bundle has no API by design. If the optional local
   // backend is absent, use only the separately verified public historical
   // snapshot, visibly marked as such. Never relabel it as fresh inference.
   if(document.body?.dataset?.staticEvidence!=="true"){
     try{
       const res=await fetch("/api/demo/hackathon",{cache:"no-store"});
       if(res.ok){
         const data=await res.json();
         if(data.mode==="recorded_hosted_evaluation" && data.cases?.length===5)
           return data;
       }
     }catch{/* Static fallback remains explicitly historical. */}
   }
   const sampleRes=await fetch("./hackathon-recorded-evidence.json",{cache:"no-store"});
   if(!sampleRes.ok)throw Error("Historical synthetic evidence snapshot unavailable");
   const sample=await sampleRes.json();
   if(sample.schema!=="claimsathi-hackathon-submission-evidence-v1"||
      sample.synthetic_only!==true||sample.cases?.length!==5||
      sample.acceptance_checks?.pass!==47||sample.acceptance_checks.total!==47||
      sample.legacy_insurer_drafts_withheld!==1)
     throw Error("Historical synthetic evidence snapshot did not verify");
   return {mode:"recorded_hosted_evaluation_public_snapshot",
     run_id:sample.frozen_run_id,run_at:sample.recorded_at,
     overall_status:"PARTIAL — historical claimant guard, insurer query withheld",
     cases:sample.cases.map((c)=>({
       id:c.id,scenario:c.scenario,locale:c.locale,
       sources:c.input_sources||[],workflow_status:c.observed_workflow_status,
       checks:c.checks||{},typed_record:c.typed_record,
       matching:c.terminology_matches||[],rules:c.rule_results||[],
       guard:{model:c.claimant_message.guard_model,
         verdict:c.claimant_message.guard_verdict,
         allowed:c.claimant_message.guard_verdict==="safe",
         checked_at:c.claimant_message.guard_checked_at},
       questions:[],
       final_message:c.claimant_message.guard_verdict==="safe"?c.claimant_message.text:null,
       query_draft:null,
       insurer_draft_requires_guard:c.insurer_draft_held_for_independent_guard,
       human_approval_required:c.requires_human_approval,
       external_submission_allowed:false
     }))};
 }
 try{
   const data=await recordedData();
   status.textContent=data.mode.startsWith("recorded_hosted_evaluation")?
     "Recorded hosted evaluation"+(data.mode.endsWith("public_snapshot")?
       " · verified public synthetic snapshot (not live inference)":" · original local evidence")+
     " · "+(data.run_at||"time unverified")+" · overall "+(data.overall_status||"unknown")+
     " · "+data.cases.length+" cases":"No recorded hosted evidence is available.";
   const cases=data.cases||[];
   if(!cases.length)return;
   for(let i=0;i<cases.length;i++){
     const b=append(tabs,el("button",null,"case"));b.type="button";b.setAttribute("role","tab");b.setAttribute("aria-selected","false");
     append(b,el("span","CASE "+String(i+1).padStart(2,"0"),"label"));
     append(b,el("strong",titles[i]||cases[i].id));
     append(b,el("small",cases[i].locale+" · "+cases[i].sources.map(s=>s.format.toUpperCase()).join(" / ")));
     b.onclick=()=>show(cases[i],i);
   }
   document.querySelectorAll("[data-judge-case-index]").forEach(button=>{
     button.addEventListener("click",()=>{
       const i=Number(button.dataset.judgeCaseIndex);
       if(!Number.isInteger(i)||i<0||i>=cases.length)return;
       show(cases[i],i);
       document.getElementById("judge-agent-explanation")?.scrollIntoView({
         behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",
         block:"start"
       });
     });
   });
   // Deep-link to one of the five synthetic cases for judge walkthroughs.
   const requested=typeof location!=="undefined"&&typeof URLSearchParams!=="undefined"?
     new URLSearchParams(location.search).get("case"):null;
   const selected=cases.findIndex(c=>c.id===requested);
   show(cases[selected>=0?selected:0],selected>=0?selected:0);
 }catch(err){status.textContent="Recorded evidence unavailable. No successful run is claimed.";details.replaceChildren(el("p",escape(err.message),"notverified"))}
})();
(async function(){
 const status=document.getElementById("pdf-recovery-status"),root=document.getElementById("pdf-recovery-results");
 if(!status||!root)return;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=String(text);return n};
 try{
  const response=await fetch("./hackathon-pdf-offline-evidence.json",{cache:"no-store"});
  if(!response.ok)throw Error("Offline recovery evidence is unavailable");
  const evidence=await response.json();
  if(evidence.schema!=="claimsathi-hackathon-pdf-offline-evidence-v1"||evidence.synthetic_only!==true||evidence.mode!=="OFFLINE_SAVED_EVIDENCE_REPLAY"||evidence.inference_calls!==0||evidence.hosted_inference_replayed!==false||evidence.historical_live_rubric?.passed!==40||evidence.historical_live_rubric?.total!==48||evidence.cases?.length!==2||!evidence.all_scenario_checks_pass)throw Error("Offline recovery evidence did not verify");
  status.textContent=`Local replay · ${evidence.inference_calls} SIE calls · historical hosted result ${evidence.historical_live_rubric.passed}/${evidence.historical_live_rubric.total} ${evidence.historical_live_rubric.status}`;
  for(const item of evidence.cases){
   const card=root.appendChild(el("article",null,"panel"));
   card.appendChild(el("h3",item.id==="case-04-duplicate-settlement"?"Case 4 · Possible duplicate settlement":"Case 5 · Partial settlement"));
   card.appendChild(el("p",`${item.source_hashes_verified} fictional source PDFs verified by SHA-256. Local extraction: pdftotext -layout. Each monetary field remains review-required.`));
   for(const doc of item.source_recovery.documents){
    const block=card.appendChild(el("section",null));
    block.appendChild(el("strong",`${doc.name} · SHA-256 ${doc.source_sha256}`));
    for(const [field,value] of Object.entries(doc.fields||{}))if(value!=null){
     block.appendChild(el("p",`${field}: ${value}`));
     const quote=doc.field_quotes?.[field];if(quote)block.appendChild(el("p",`Source quote, page ${quote.page}: “${quote.source_quote}”`));
    }
   }
   if(item.id==="case-04-duplicate-settlement")card.appendChild(el("p",`Rule ${item.source_recovery.duplicate_rule?.rule_id}: ${item.source_recovery.duplicate_rule?.status}. Submission allowed: ${item.source_recovery.submission_allowed}.`));
   else card.appendChild(el("p",`Exact unexplained difference: ${item.source_recovery.settlement_rule?.unexplained_paise} paise. Policy decision: ${item.source_recovery.policy_decision}; estimated payable: ${item.source_recovery.estimated_payable_paise}. Insurer draft is held without its own safety receipt.`));
  }
 }catch(error){status.textContent="Offline recovery evidence unavailable; no success is claimed.";root.replaceChildren(el("p",error.message,"notverified"));}
})();
