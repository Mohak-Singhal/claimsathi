#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Prospective hosted-image OCR on the existing 12 held-out, generated fictional
 * hospital-bill PNGs. No patient images, licensed third-party documents,
 * insurer submission, or fabricated output. Only explicit --execute bills.
 * Model sees image bytes, NEVER the reference invoice/line labels.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {createSIEProvider}=require("../src/sie-provider");
const {parseText,scoreAgainstReference}=require("../src/prospective-image-ocr");
const ROOT=path.resolve(__dirname,"..");
const DATA=path.join(ROOT,"data/evals/prospective-fictional-vision");
const OUT=path.join(ROOT,"work/hackathon-live-recheck-2026-12-02");
const HASH=b=>crypto.createHash("sha256").update(b).digest("hex");
const norm=s=>String(s??"").normalize("NFKC")
 .replace(/(\d),(?=\d{3}\b)/g,"$1").replace(/\s+/g," ").trim().toUpperCase();
function literalEvidence(raw,expected){
 const text=norm(raw);
 const matches=expected.items.filter(item=>
  text.includes(norm(item.description+" "+item.amount_rupees))).length;
 return {invoice_reference_literal_present:text.includes(norm(expected.invoice_reference)),
  total_literal_present:text.includes(norm("TOTAL "+expected.total_rupees)),
  contiguous_line_amount_pairs:matches,
  expected_pairs:expected.items.length,
  disclaimer:"Exact literal sequences in a possibly malformed OCR transcript, NOT a parsed or financially reconciled invoice"};
}
function validateCorpus(){
 const raw=fs.readFileSync(path.join(DATA,"reference-labels.json"));
 const m=JSON.parse(raw);
 if(m?.synthetic_only!==true||m.private_patient_images_used!==false||
    m.independently_sourced_hospital_bills!==false)
  throw Error("SIE_HELDOUT_MANIFEST_NOT_FICTIONAL");
 const items=m.cases.filter(c=>c.split==="heldout").sort((a,b)=>a.id.localeCompare(b.id));
 if(items.length!==12||new Set(items.map(c=>c.id)).size!==12)
  throw Error("SIE_HELDOUT_SAMPLE_SET_INVALID");
 for(const c of items){
  if(!/^heldout-\d{2}-(clean-mono|two-column|light-scan|low-res)$/.test(c.id)||
     c.source_file!==c.id+".png"||!Array.isArray(c.items)||
     !c.items.every(x=>typeof x.description==="string"&&
       typeof x.amount_rupees==="string"))
   throw Error("SIE_HELDOUT_CASE_INVALID");
  const f=path.join(DATA,c.source_file);
  if(HASH(fs.readFileSync(f))!==c.source_image_sha256)
   throw Error("SIE_HELDOUT_SOURCE_SHA256_MISMATCH");
 }
 return {items,manifest_hash:HASH(raw)};
}
async function main(){
 if(process.argv.length!==3||!["--execute","--dry-run"].includes(process.argv[2]))
  throw Error("SIE_HELDOUT_EXPLICIT_MODE_REQUIRED");
 const {items,manifest_hash}=validateCorpus();
 if(process.argv[2]==="--dry-run"){
  console.log(JSON.stringify({status:"SIE_HELDOUT_DRY_RUN_NO_BILLED_CALLS",
    examples:items.length,heldout_only:true,manifest_sha256:manifest_hash,
    synthetic_only:true,paid_calls:0}));return;
 }
 if(!process.env.SIE_API_KEY && !process.env.SIE_API_KEY_FILE){
  const f=path.join(ROOT,".env.local"),s=fs.lstatSync(f);
  if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0)
   throw Error("SIE_HELDOUT_SECRET_FILE_INSECURE");
  process.loadEnvFile(f);
 }
 if(process.env.SIE_BASE_URL!=="https://api.superlinked.com")
  throw Error("SIE_HELDOUT_OFFICIAL_HOST_REQUIRED");
 process.env.SIE_OCR_IMAGE_MODEL="zai-org/GLM-OCR";
 process.env.SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS="250";
 const model="zai-org/GLM-OCR";
 fs.mkdirSync(OUT,{recursive:true,mode:0o700});
 const file=path.join(OUT,
  "heldout-hosted-glm-"+new Date().toISOString().replace(/[:.]/g,"-")+".json");
 const report={
  kind:"CLAIMSATHI_PROSPECTIVE_HOSTED_SIE_OCR_GENERATED_FICTIONAL_HELDOUT_V1",
  synthetic_only:true,images_are_independently_sourced:false,
  reference_annotations_independently_human_authored:false,
  labels_visible_to_provider:false,model,source_manifest_sha256:manifest_hash,
  started_at:new Date().toISOString(),total_images:items.length,
  output_for_human_review_only:true,insurer_submission:false,
  quoted_cap_per_image:"250",results:[]
 };
 // Persist the received page and receipt after each possibly billable call.
 const save=()=>fs.writeFileSync(file,JSON.stringify(report,null,2)+"\n",{
   mode:0o600,flag:fs.existsSync(file)?"w":"wx"});
 save();
 const provider=createSIEProvider();
 try{
  const status=await provider.status();
  if(!status.ready||status.mode!=="hosted-sie")
   throw Error("SIE_HELDOUT_PROVIDER_UNAVAILABLE");
  for(const sample of items){
   const source=fs.readFileSync(path.join(DATA,sample.source_file));
   let result=null,error=null;
   try{result=await provider.ocrImage(source,"png");}
   catch(e){error=e?.code||e?.name||"SIE_PROVIDER_ERROR";}
   const text=String(result?.text||"");
   const record={id:sample.id,split:"heldout",
     source_image_sha256:sample.source_image_sha256,model,
     ocr_sha256:HASH(text),raw_sie_ocr_text:text,
     observed_error:error,quote:result?.quote||null,
     usage:result?.usage||null,
     local_quality_hold:result?.quality_hold?.status||null,
     invoice_parsed:null,parse_error:null,metrics:null,literal_evidence:null};
   report.results.push(record);
   save();
   console.log("HOSTED_SIE_HELDOUT_OCR",JSON.stringify({id:sample.id,
     text_chars:text.length,request_id:record.usage?.request_id||null,
     error,quality_hold:record.local_quality_hold}));
  }
 }finally{await provider.close();}
 // Labels are only consumed by the scorer, after all model calls have ended.
 for(const sample of items){
  const record=report.results.find(r=>r.id===sample.id);
  if(!record)continue;
  let parsed=null;
  try{if(record.raw_sie_ocr_text)parsed=parseText(record.raw_sie_ocr_text);}
  catch(e){record.parse_error=e?.message||"SIE_HELDOUT_PARSER_ERROR";}
  record.invoice_parsed=parsed?{invoice_reference:parsed.invoice_reference,
   total_paise:parsed.total_paise,row_count:parsed.row_count}:null;
  record.metrics=scoreAgainstReference(parsed,sample);
  record.literal_evidence=literalEvidence(record.raw_sie_ocr_text,sample);
 }
 const found=report.results.length,all=report.results.filter(x=>x.metrics?.all_image_fields_exact).length;
 const pairs=report.results.reduce((n,x)=>n+(x.metrics?.line_description_amount_pairs_exact||0),0);
 const expected=report.results.reduce((n,x)=>n+(x.metrics?.expected_line_count||0),0);
 report.completed_at=new Date().toISOString();
 report.summary={images_attempted:found,images_expected:items.length,
  invoice_fully_exact_under_strict_parser:all,
  exact_line_amount_pairs_under_strict_parser:pairs,
  expected_line_amount_pairs:expected,
  readable_ocr_returns:report.results.filter(r=>r.raw_sie_ocr_text.length>0).length,
  provider_or_local_quality_holds:report.results.filter(r=>r.observed_error||r.local_quality_hold).length,
  completely_passing_literal_evidence:report.results.filter(r=>
    r.literal_evidence.invoice_reference_literal_present&&
    r.literal_evidence.total_literal_present&&
    r.literal_evidence.contiguous_line_amount_pairs===r.literal_evidence.expected_pairs).length,
  caveat:"Generated fictional images, not independently sourced medical bills. Literal evidence and strict-parsed results are separate lower-bound diagnostics, never confidence or payable-amount estimates."};
 save();
 console.log("HOSTED_SIE_HELDOUT_REPORT",JSON.stringify({
  report:file,summary:report.summary,synthetic_only:true}));
}
if(require.main===module)main().catch(e=>{
 console.error("SIE_HELDOUT_BENCHMARK_FAILED",e?.code||e?.name||"ERROR");
 process.exitCode=2;
});
module.exports={validateCorpus,literalEvidence,main};
