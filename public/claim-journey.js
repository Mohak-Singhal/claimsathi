"use strict";
/*
 * ClaimSathi's presentation-only journey. It reads actual claim state: it
 * never runs inference, changes financial facts, authorizes a message, or
 * substitutes a model verdict. No user-supplied document text is injected
 * into HTML. Works both in a browser and in Node offline regression tests.
 */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.ClaimSathiJourney=api;
})(typeof window==="undefined"?null:window,function(){
 const STAGES=[
  {key:"story",label:"Tell your story",short:"Story",target:"#story-input"},
  {key:"documents",label:"Add documents",short:"Files",target:"#upload-grid"},
  {key:"analysis",label:"Check details",short:"Check",target:"#process-btn"},
  {key:"review",label:"Fix & review",short:"Review",target:"#review-panel"},
  {key:"export",label:"Prepare package",short:"Export",target:"#approve-check"}
 ];
 const finished=new Set(["USER_APPROVED","PACKAGE_EXPORTED"]);
 const reviewStates=new Set(["NEEDS_CLARIFICATION","ON_HOLD","READY_FOR_REVIEW",
   "USER_APPROVED","PACKAGE_EXPORTED"]);
 function derive(claim){
  const c=claim||{},docs=Array.isArray(c.documents)?c.documents:[],
   runs=Array.isArray(c.inference_runs)?c.inference_runs:[],
   status=String(c.status||"INTAKE"),
   story=Boolean(String(c.intake_text||"").trim())||
     Object.values(c.confirmed||{}).some(v=>typeof v==="string"&&v.trim()),
   analyzed=reviewStates.has(status),
   released=finished.has(status),
   action=released?"export":analyzed?"review":
     !story?"story":!docs.length?"documents":"analysis",
   active=STAGES.findIndex(s=>s.key===action);
  const stages=STAGES.map((s,i)=>({...s,
   state:i<active?"done":i===active?"current":"upcoming"}));
  const transcript=[];
  if(story)transcript.push({type:"source",title:"Story captured",
   detail:"Your answers are editable. No insurer decision was made."});
  if(docs.length)transcript.push({type:"source",title:docs.length+" source file"+(docs.length===1?"":"s")+" added",
   detail:"Original uploads stay available for verification; extracted values are suggestions."});
  const modelRuns=runs.filter(r=>r&&typeof r==="object"&&
   (r.operation==="document_ocr_and_extraction"||
    r.operation==="transcription_and_extraction"||
    r.operation==="message_guard"||
    r.operation==="policy_clause_candidate_retrieval"||
    r.operation==="document_processing"||
    r.operation==="ocr"||
    r.operation==="extraction"||
    r.operation==="classification"));
  const successful=modelRuns.filter(r=>r.status==="success");
  const failed=modelRuns.filter(r=>["failed","held","unavailable","error"].includes(r.status));
  if(successful.length)transcript.push({type:"ai",title:successful.length+" recorded model step"+(successful.length===1?"":"s"),
   detail:"OCR, extraction or safety results are recorded as evidence, not approved claim facts."});
  else if(analyzed)transcript.push({type:"rule",title:"Local document checks completed",
   detail:"The app checked available details. This does not prove hosted AI inference ran."});
  if(c.workflow_preview?.status && typeof c.workflow_preview.status==="string")
   transcript.push({type:"rule",title:"Workflow review state: "+safeStatus(c.workflow_preview.status),
    detail:"Policy/history matching is provisional and remains subject to human verification."});
  if(failed.length)transcript.push({type:"hold",title:failed.length+" model action"+(failed.length===1?"":"s")+" held or unavailable",
   detail:"No unverified provider result is treated as approved."});
  if((c.questions||[]).length || (c.findings||[]).some(f=>f.status==="hold"))
   transcript.push({type:"hold",title:"Human clarification requested",
    detail:"Review the open questions and verify them against your original sources."});
  const guard=c.workflow_preview?.guard;
  if(guard && typeof guard.allowed==="boolean")
   transcript.push({type:guard.allowed?"ai":"hold",
    title:guard.allowed?"Claimant-message safety check passed":"Claimant message withheld",
    detail:guard.allowed?"A safe verdict does not grant insurer approval or permit automatic delivery.":
     "The message cannot be released until its separate safety check passes."});
  const queryGuard=c.workflow_preview?.query_guard;
  if(queryGuard && typeof queryGuard.allowed==="boolean")
   transcript.push({type:queryGuard.allowed?"ai":"hold",
    title:queryGuard.allowed?"Insurer-draft safety check passed":"Insurer draft withheld",
    detail:"Insurer-directed text requires its own safety check and human approval. No message is sent."});
  if(released)transcript.push({type:"human",title:"Claim preparation approved",
    detail:"The downloadable preparation package is local; it has not been submitted to an insurer."});
  if(!transcript.length)transcript.push({type:"source",title:"Ready to begin",
   detail:"Tell us what happened or add a fictional sample. No model has been called."});
  const recovery=nextRecovery(c,status,docs,runs,story,analyzed);
  const guidance={
   story:"Tell us what happened. Speak in Hindi/Hinglish or type instead.",
   documents:"Add a hospital bill and any other available documents. You can add more later.",
   analysis:"Check what is ready. SIE inference is optional and requires separate consent.",
   review:"Read the findings, verify source files and resolve open issues before approving.",
   export:"Your reviewed preparation package is ready for download. It is not submitted automatically."
  };
  return {stages,action,active,progress:Math.round(active/4*100),
   guidance:guidance[action],documents:docs.length,transcript:transcript.slice(-9),
   recovery,source_review_required:true,can_submit_to_insurer:false,
   output_is_coverage_decision:false};
 }
 function safeStatus(status){
  const map={ready_for_human_review:"ready for human review",needs_human_mapping:"mapping needs review",
   review_query_draft:"draft query needs review",duplicate_possible_hold:"possible duplicate held",
   clarification_required:"clarification required",review_required:"review required",ON_HOLD:"on hold"};
  return map[status]||"requires review";
 }
 function nextRecovery(c,status,docs,runs,story,analyzed){
  const failures=docs.some(d=>d.extraction?.quality_hold?.status==="RESCAN_REQUIRED"||
    d.extraction?.status==="failed"||d.processing_status==="failed");
  const providerHeld=runs.some(r=>["failed","unavailable","error"].includes(r?.status));
  const preview=c.workflow_preview||{};
  if(preview.guard?.allowed===false||preview.query_guard?.allowed===false)
   return {kind:"guard",title:"A message is on hold",
    detail:"An unavailable or unsafe safety verdict cannot authorize this message.",
    steps:["Review the original source and consent.","Retry the safety check only when the service is available; never send an unguarded draft."],
    target:"#review-panel"};
  if(failures)return {kind:"scan",title:"Some source pages need a clearer copy",
   detail:"Poor-quality OCR must not be used to guess prices, dates or diagnoses.",
   steps:["Upload a full-resolution photo with the corners visible.","Open the original and enter any verified details manually; then check again."],
   target:"#upload-grid"};
  if(preview.status==="duplicate_possible_hold")
   return {kind:"duplicate",title:"Possible duplicate settlement",
    detail:"Matching invoice/history is a review hold, not an accusation of fraud.",
    steps:["Compare the invoice number and hospital with prior settlement evidence.","Confirm the amounts against both originals before taking any next step."],
    target:"#review-panel"};
  if(preview.status==="review_query_draft")
   return {kind:"settlement",title:"Settlement difference needs an explanation",
    detail:"The recorded arithmetic difference is not proof of an invalid deduction.",
    steps:["Compare each source amount with the bill and settlement.","Review the neutral insurer query before any voluntary manual submission."],
    target:"#review-panel"};
  if(preview.status==="clarification_required"||
    status==="NEEDS_CLARIFICATION"||(c.questions||[]).length)
   return {kind:"missing",title:"A detail needs confirmation",
    detail:"Missing policy identity or evidence should be clarified rather than guessed.",
    steps:["Check the original policy schedule and invoice dates.","Upload missing documents or update the verified fields, then run the check again."],
    target:docs.length?"#review-panel":"#upload-grid"};
  if(providerHeld)return {kind:"provider",title:"An AI service is unavailable",
   detail:"The app will preserve originals and hold uncertain results. It will not invent extracted values.",
   steps:["Keep working with the local document and field review.","Retry SIE only with consent when it is available again."],
   target:"#upload-grid"};
  if(!story)return {kind:"story",title:"Start with what you know",
   detail:"You can speak naturally or type. You may leave uncertain details for later.",
   steps:["Choose Hindi, Hinglish or English before starting.","Tell us about the hospitalization and what documents you have."],
   target:"#voice-conversation-panel"};
  if(!docs.length)return {kind:"documents",title:"Add one document to begin",
   detail:"A photograph or PDF can be reviewed. Missing files are not invented.",
   steps:["Start with a hospital bill.","Add a receipt, discharge summary or policy schedule if available."],
   target:"#upload-grid"};
  if(!analyzed)return {kind:"analysis",title:"Ready for a document check",
   detail:"You control when processing begins; hosted model calls require consent.",
   steps:["Confirm the source files are correct.","Select Check what's ready, then inspect anything held."],
   target:"#process-btn"};
  return {kind:"review",title:"Review before you prepare",
   detail:"Do not approve until the originals and open questions are checked.",
   steps:["Inspect outstanding source references and policy questions.","Prepare and download only after your own review."],
   target:"#review-panel"};
 }
 function element(tag,klass,value){
  const node=document.createElement(tag);
  if(klass)node.className=klass;
  if(value!==undefined)node.textContent=value;
  return node;
 }
 function render(claim){
  if(typeof document==="undefined")return;
  const model=derive(claim),progress=document.getElementById("journey-progress"),
   steps=document.getElementById("journey-steps"),
   timeline=document.getElementById("agent-activity"),
   recovery=document.getElementById("recovery-guidance"),
   next=document.getElementById("journey-next");
  if(!progress||!steps||!timeline||!recovery||!next)return;
  progress.value=model.progress;
  progress.setAttribute("aria-valuetext",model.stages[model.active].label+"; "+model.progress+" percent");
  const guidance=document.getElementById("journey-guidance");
  if(guidance)guidance.textContent=model.guidance;
  steps.replaceChildren(...model.stages.map((s,i)=>{
   const li=element("li","journey-stage "+s.state);
   li.append(element("span","journey-stage-number",s.state==="done"?"✓":String(i+1)),
     element("span","journey-stage-label",s.short));
   if(s.state==="current")li.setAttribute("aria-current","step");
   return li;
  }));
  timeline.replaceChildren(...model.transcript.map(event=>{
   const li=element("li","agent-event "+event.type);
   li.append(element("strong",null,event.title),element("p",null,event.detail));
   return li;
  }));
  recovery.replaceChildren(element("strong",null,model.recovery.title),
   element("p",null,model.recovery.detail));
  const guidanceList=element("ol","recovery-steps");
  for(const step of model.recovery.steps)
   guidanceList.append(element("li",null,step));
  recovery.append(guidanceList);
  const label=model.action==="export"?"Go to downloads":
    model.action==="review"?"Review issues & documents":
    model.action==="analysis"?"Check what's ready":
    model.action==="documents"?"Add a document":"Tell my story";
  next.textContent=label+" →";
  const target=model.action==="export"?"#export-links":
    model.action==="review"?"#review-panel":
    model.action==="analysis"?"#process-btn":
    model.recovery.target;
  next.dataset.target=document.querySelector(target)?target:
    model.stages[model.active].target;
  next.setAttribute("aria-label",label+"; scroll to the relevant part of this claim");
 }
 return {STAGES,derive,nextRecovery,render};
});
