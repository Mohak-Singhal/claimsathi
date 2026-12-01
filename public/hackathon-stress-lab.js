"use strict";
(() => {
 const root=document.getElementById("synthetic-stress-lab");if(!root)return;
 const select=document.getElementById("stress-sample");
 const button=document.getElementById("stress-run");
 const status=document.getElementById("stress-status");
 const results=document.getElementById("stress-results");
 const section=(title,data)=>{
  const box=document.createElement("div");box.className="bridge-data-block";
  const h=document.createElement("h3");h.textContent=title;
  const pre=document.createElement("pre");pre.textContent=JSON.stringify(data,null,2);
  box.append(h,pre);return box;
 };
 let summary=null;
 async function getJSON(url){
  const r=await fetch(url,{cache:"no-store"});
  const j=await r.json();
  if(!r.ok)throw Error(j.error?.code||"Synthetic stress sample unavailable");
  if(j.synthetic_only!==true)throw Error("Not a verified synthetic stress source");
  return j;
 }
 async function run(){
  results.replaceChildren();button.disabled=true;
  status.textContent="Fresh local parsing; no hosted SIE call is triggered.";
  try{
   const sample=await getJSON("/api/demo/intake/challenge?name="+
    encodeURIComponent(select.value)+"&locale=en");
   if(sample.new_hosted_sie_calls!==0||
      sample.outbound_claimant_message!==null||
      sample.outbound_insurer_message!==null||
      sample.financial_commitment!==false||
      sample.actual_insurer_payable_paise!==null)
    throw Error("Unsafe synthetic stress result");
   status.textContent="Synthetic OCR text · "+sample.case_name+
    " · "+sample.state+
    (sample.extraction_hold_reason?" · "+sample.extraction_hold_reason:"")+
    " · no model charges";
   results.append(section("Source and original text hash",{
    case:sample.case_name,
    provenance:sample.source_type,
    source_ocr_sha256:sample.source_ocr_sha256
   }));
   results.append(section("Newly extracted invoice rows (or extraction hold)",{
    invoice:sample.invoice,extraction_hold:sample.extraction_hold_reason
   }));
   results.append(section("Current fictional rule result",sample.evaluation?{
    status:sample.evaluation.status,
    reason:sample.evaluation.reason||null,
    rows:sample.evaluation.rows,
    after_fictional_rules_paise:sample.evaluation.illustrative_after_policy_paise
   }:{status:"EXTRACTION_HOLD",reason:sample.extraction_hold_reason}));
   results.append(section("No insurer/patient actions",{
    external_messages:false,insurance_payout:null,
    local_export_enabled:sample.local_export_enabled,
    fresh_sie_calls:sample.new_hosted_sie_calls
   }));
  }catch(e){status.textContent="Challenge held: "+e.message;}
  finally{button.disabled=false;}
 }
 button.onclick=run;
 (async()=>{
  try{
   summary=await getJSON("/api/demo/intake/challenges");
   if(summary.fresh_paid_sie_calls!==0||summary.sample_count!==16)
    throw Error("Unexpected synthetic test suite");
   for(const item of summary.outcomes){
    const option=document.createElement("option");
    option.value=item.name;
    option.textContent=item.name+" · "+(item.expected_status==="EXTRACTION_HOLD"?
     "malformed input":item.expected_status==="CLARIFICATION_REQUIRED"?
     "needs clarification":"rule illustration");
    select.append(option);
   }
   status.textContent=summary.passed+"/"+summary.sample_count+
    " checks passed against authored fictional expected outcomes; no hosted SIE inference.";
   await run();
  }catch(e){status.textContent="Synthetic benchmark unavailable: "+e.message;}
 })();
})();
