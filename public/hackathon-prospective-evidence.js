"use strict";
(() => {
 const panel=document.getElementById("prospective-evidence-lab");
 if(!panel)return;
 const $=id=>document.getElementById(id);
 const summary=$("prospective-summary"),imageCases=$("prospective-image-case");
 const policyCases=$("prospective-policy-case"),photo=$("prospective-original-image");
 const state=$("prospective-image-state"),ocr=$("prospective-vision-ocr");
 const cited=$("prospective-policy-evidence");
 let report=null;
 const box=(title,data)=>{
  const section=document.createElement("section");
  section.className="bridge-data-block";
  const h=document.createElement("h3");h.textContent=title;
  const p=document.createElement("pre");
  p.textContent=typeof data==="string"?data:JSON.stringify(data,null,2);
  section.append(h,p);return section;
 };
 function imageView(){
  const row=report?.image_cases.find(x=>x.id===imageCases.value);
  if(!row)return;
  if(!/^\/vision-evidence\/heldout-\d{2}-(?:clean-mono|two-column|light-scan|low-res)\.png$/.test(row.image_path))
   throw Error("Unexpected synthetic image source");
  photo.src=row.image_path;
  state.textContent=row.status+" · "+(row.reason||"All fields exact on this authored image")+
    " · Original image SHA-256 "+row.source_sha256+
    " · "+row.metrics.line_description_amount_pairs_exact+
    "/"+row.metrics.expected_line_count+" exact item/amount pairs";
  ocr.textContent="ACTUAL PREVIOUSLY MEASURED LOCAL APPLE VISION OUTPUT\n"+
   row.actual_local_vision_ocr_transcript+
   "\nNo automatic insurer claim or local export approval.";
 }
 function policyView(){
  const row=report?.policy_cases.find(x=>x.id===policyCases.value);
  if(!row)return;
  cited.replaceChildren();
  cited.append(box("Fictional exact-version source review",{
   selected_version:row.selected_version,question:row.question,
   status:row.status,conflicting_evidence:row.conflicting_evidence,
   cited_pages_verified:row.all_sources_verified,
   human_review_required:row.human_review_required,
   coverage_decision:null,insurer_payable_paise:null
  }));
  if(row.source_pages.length){
   for(const source of row.source_pages)
    cited.append(box("Original fictional wording · Page "+source.page_number,{
     version:source.source_version,
     clause:source.clause_id,source_document_sha256:source.document_sha256,
     exact_source_page_offsets:[source.exact_page_start_offset,source.exact_page_end_offset],
     source_quote:source.quote,source_verified:source.citation_verified
    }));
  }else cited.append(box("No exact source wording",{
   state:"EVIDENCE_GAP_NO_COVERAGE_ASSUMED",
   message:"The selected fictional version or query has no verifiable passage."
  }));
 }
 function createOption(select,value,label){
  const node=document.createElement("option");
  node.value=value;node.textContent=label;
  select.append(node);
 }
 imageCases.onchange=imageView;
 policyCases.onchange=policyView;
 (async()=>{
  try{
   const response=await fetch("/hackathon-prospective-evidence.json",
    {cache:"no-store"});
   if(!response.ok)throw Error("Evidence file is unavailable");
   const json=await response.json();
   if(json.schema!=="claimsathi-prospective-evidence-preview-v1"||
      json.new_hosted_superlinked_calls!==0||
      json.real_patient_records_used!==false||
      json.automatic_insurer_submission!==false||
      json.heldout_image_ocr_summary?.image_count!==12||
      !json.policy_cases?.length)
    throw Error("Synthetic provenance and safety check failed");
   report=json;
   const images=json.heldout_image_ocr_summary;
   const policy=json.fictional_policy_summary;
   const publicCount=json.independently_labeled_public_text_blocks?.dataset_sample_count;
   summary.textContent="Actual Apple Vision on NEW fictional PNGs: "+
    images.fully_exact_images+"/"+images.image_count+
    " exact invoices, "+images.exact_description_amount_pairs+
    "/"+images.expected_description_amount_pairs+
    " exact row/amount pairs. 1 failed invoice is held. "+
    "Fictional policy source checks: "+policy.authored_expected_matches+
    "/"+policy.reviewed_queries+
    "; conflict held; no real coverage decision. "+
    (publicCount?publicCount+" separate CC BY 4.0 public text crops scored with local Tesseract.":"");
   for(const row of json.image_cases)
    createOption(imageCases,row.id,row.id+
     (row.reason?" · OCR hold":" · exact synthetic image extraction"));
   for(const row of json.policy_cases)
    createOption(policyCases,row.id,row.id+" · "+row.status);
   imageView();policyView();
  }catch(error){
   summary.textContent="The prospective source evidence could not be verified: "+error.message;
   photo.removeAttribute("src");cited.replaceChildren();
  }
 })();
})();
