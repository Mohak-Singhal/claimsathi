#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/**
 * Offline evidence packager for the *recorded* five-case hosted SIE demo.
 * Does not call SIE or silently rerun a paid case. Never reads real hospital
 * bill staging, the local .env or the SIE API key.
 *
 * Only publish reviewed, fictional demo artifacts, never private OCR corpora.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");

const root=path.resolve(__dirname,"..");
const EVIDENCE_RUN="run-2026-11-30T18-02-49-352Z";
// SHA-256 of the reviewed, fictional preview. A clean public checkout can
// verify this immutable sample without the ignored historical HTTP run.
const FROZEN_PUBLIC_PREVIEW_SHA256="ec7bc85be13777de2b4f69822e9b2cb309d3928a15435a87af5da23def061f47";
const CASE_IDS=Object.freeze([
 "case-01-hindi-complete","case-02-messy-references",
 "case-03-policy-ambiguous","case-04-duplicate-settlement",
 "case-05-partial-settlement"
]);
const hash=buffer=>crypto.createHash("sha256").update(buffer).digest("hex");
function readJson(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
function requireGate(ok,code){if(!ok)throw Error(code);}
function relativeTo(base,relative){
 const target=path.resolve(base,relative);
 requireGate(target.startsWith(path.resolve(base)+path.sep),"HACKATHON_EVIDENCE_PATH_ESCAPE");
 return target;
}
function caseName(id){return id.replace("case-","case_").replaceAll("-","_")+".json";}
function buildPackage({projectRoot=root}={}){
 const evidence=path.join(projectRoot,"work","hackathon-final-evidence",EVIDENCE_RUN);
 const reportFile=relativeTo(evidence,"execution-report.json");
 const manifestFile=relativeTo(evidence,"evidence-manifest.json");
 const formatsFile=relativeTo(evidence,"input-language-format-manifest.json");
 const report=readJson(reportFile),manifest=readJson(manifestFile),fmt=readJson(formatsFile);
 requireGate(report.synthetic_only===true&&manifest.synthetic_only===true,
   "HACKATHON_EVIDENCE_NOT_EXCLUSIVELY_SYNTHETIC");
 requireGate(report.run_id===EVIDENCE_RUN && report.cases?.length===5,
   "HACKATHON_FROZEN_RUN_OR_CASE_COUNT_INVALID");
 requireGate(manifest.status==="PARTIAL"&&report.overall_status==="PARTIAL",
   "HACKATHON_HISTORICAL_STATUS_UNEXPECTED");
 requireGate(fmt.formats?.length>=3&&fmt.locales?.length>=2,
   "HACKATHON_INPUT_DIVERSITY_MISSING");
 const caseFormats=new Map();
 let nSource=0;
 for(const c of fmt.cases||[]){
  requireGate(CASE_IDS.includes(c.id)&&!caseFormats.has(c.id),
    "HACKATHON_UNKNOWN_OR_DUPLICATED_INPUT_CASE");
  const fileFormats=new Set();
  for(const s of c.sources||[]){
   const original=relativeTo(path.join(projectRoot,"data","evals","m2",c.id),s.name);
   const buf=fs.readFileSync(original);
   requireGate(hash(buf)===s.sha256&&buf.length===s.size_bytes,
     "HACKATHON_SOURCE_SHA256_MISMATCH");
   fileFormats.add(s.format);
   nSource++;
  }
  caseFormats.set(c.id,fileFormats);
 }
 requireGate(caseFormats.size===5,"HACKATHON_INPUT_MANIFEST_INCOMPLETE");
 const seen=new Set(),cases=[];
 let passing=0,checkCount=0,insurerDraftsHeld=0;
 for(const entry of report.cases){
  requireGate(CASE_IDS.includes(entry.id)&&!seen.has(entry.id),
    "HACKATHON_CASE_ID_INVALID");
  seen.add(entry.id);
  const checks=entry.checks||{},values=Object.values(checks);
  requireGate(values.length>0&&values.every(x=>x===true),
    "HACKATHON_RECORDED_CASE_FAILED");
  passing+=values.filter(Boolean).length;checkCount+=values.length;
  const recordPath=relativeTo(evidence,caseName(entry.id));
  const record=readJson(recordPath);
  const preview=record.outcome?.workflow_preview||{};
  requireGate(record.id===entry.id&&record.locale===entry.locale &&
    JSON.stringify(record.checks)===JSON.stringify(checks),
    "HACKATHON_CASE_RECORD_NOT_MATCHED");
  requireGate(preview.guard?.allowed===true&&preview.guard.verdict==="safe"&&
    preview.guard.model==="Qwen/Qwen3Guard-Gen-4B"&&
    typeof preview.guard.checked_at==="string"&&
    typeof preview.outgoing_message==="string"&&preview.outgoing_message.trim()&&
    preview.human_approval_required!==false&&
    preview.submission_allowed===false,
    "HACKATHON_GUARD_OR_APPROVAL_EVIDENCE_MISSING");
  requireGate(preview.typed_record?.source_references &&
    Array.isArray(preview.typed_record.document_ids),
    "HACKATHON_TYPED_RECORD_NOT_PRESENT");
  const typed=preview.typed_record;
  const selected={};
  for(const key of [
   "invoice_reference","admission_date","discharge_date","policy_uin",
   "bill_amount_paise","paid_amount_paise","reimbursed_amount_paise",
   "extraction_status"
  ])selected[key]=typed[key]??null;
  // Don't disclose stored insurer drafts from historical evidence: their
  // claimant-message guard did not separately check the insurer recipient.
  const separateInsurerVerdict=preview.query_guard?.allowed===true;
  if(preview.query_draft&&!separateInsurerVerdict)insurerDraftsHeld++;
  const matches=(preview.expense_mappings||[]).map(m=>({
   source_phrase:m.source_phrase||null,
   selected_catalogue_id:m.terminology_selection?.selected_catalogue_id||null,
   match_status:m.terminology_selection?.match_status||null,
   raw_score:m.terminology_selection?.raw_score??null,
   confidence_interpretation:m.terminology_selection?.confidence_interpretation||null,
   human_confirmation_required:m.terminology_selection?.human_confirmation_required!==false
  }));
  const row={
   id:entry.id,scenario:entry.scenario,locale:entry.locale,
   input_formats:[...caseFormats.get(entry.id)].sort(),
   input_sources:(fmt.cases.find(c=>c.id===entry.id)?.sources||[]).map(
     ({name,format,kind,sha256})=>({name,format,kind,sha256})),
   checks:{...checks},
   checks_passed:values.length,checks_total:values.length,
   source_record_sha256:hash(fs.readFileSync(recordPath)),
   observed_workflow_status:entry.workflow_status,
   typed_record:selected,
   terminology_matches:matches,
   rule_results:(preview.rule_results||[]).map(rule=>({
    rule_id:rule.rule_id??null,status:rule.status??null
   })),
   claimant_message:{
    intended_recipient:"claimant",language:entry.locale,
    guard_model:preview.guard.model,guard_verdict:preview.guard.verdict,
    guard_checked_at:preview.guard.checked_at,
    text:preview.outgoing_message
   },
   insurer_message:separateInsurerVerdict?{
    intended_recipient:"insurer",guard_verdict:"safe",
    guard_checked_at:preview.query_guard.checked_at,
    text:preview.query_draft
   }:null,
   insurer_draft_held_for_independent_guard:Boolean(preview.query_draft&&!separateInsurerVerdict),
   requires_human_approval:true,external_submission_performed:false
  };
  cases.push(row);
 }
 requireGate(seen.size===5&&checkCount===47&&passing===47&&
   report.checks_passed===47&&report.checks_total===47,
   "HACKATHON_FROZEN_ACCEPTANCE_NOT_47_OF_47");
 requireGate(cases.find(x=>x.id==="case-02-messy-references")?.terminology_matches
   .some(m=>m.selected_catalogue_id==="resident_medical_officer_visits" &&
      m.match_status==="EXACT_ALIAS_MATCH"),
   "HACKATHON_MESSY_REFERENCE_NOT_VERIFIED");
 requireGate(cases.find(x=>x.id==="case-03-policy-ambiguous")?.observed_workflow_status===
   "clarification_required","HACKATHON_MISSING_ABSTENTION_CASE");
 requireGate(cases.find(x=>x.id==="case-04-duplicate-settlement")?.observed_workflow_status===
   "duplicate_possible_hold","HACKATHON_MISSING_RULE_HOLD");
 const result={
  schema:"claimsathi-hackathon-submission-evidence-v1",
  evidence_mode:"VERIFIED_HISTORICAL_HOSTED_SIE_NOT_A_NEW_RUN",
  frozen_run_id:EVIDENCE_RUN,recorded_at:report.finished_at,
  synthetic_only:true,
  track:"Agentic Businesses in India",
  project:"ClaimSathi",
  use_case:"B2C Indian medical reimbursement claim preparation for human approval",
  formats:[...fmt.formats].sort(),languages:[...fmt.locales].sort(),
  input_source_count:nSource,
  acceptance_checks:{pass:passing,total:checkCount},
  verified_evidence_sha256:{
   manifest:hash(fs.readFileSync(manifestFile)),
   execution_report:hash(fs.readFileSync(reportFile)),
   formats_manifest:hash(fs.readFileSync(formatsFile))
  },
  hosted_models_recorded:report.observed_sie_models||[],
  cases,
  legacy_insurer_drafts_withheld:insurerDraftsHeld,
  legacy_insurer_draft_caveat:"Recorded five-case run tested guarded claimant replies; it did not separately record insurer-recipient guard verdicts. Those drafts are deliberately omitted from this shareable package.",
  source_data_policy:"Synthetic fixtures only; never real patient bill screenshots.",
  live_pilot_credits_used_this_verification:"0.000000",
  live_provider_inference_this_verification:false,
  actual_insurer_submission_performed:false,
  coverage_or_payout_decision_performed:false,
  submission_is_sent:false,
  organizer_registration_and_final_rules_verified:false
 };
 return result;
}
function verifyFrozenSnapshot({projectRoot=root}={}){
 const publicPath=path.join(projectRoot,"public","hackathon-recorded-evidence.json");
 const docsPath=path.join(projectRoot,"docs","hackathon-submission",
   "verified-recorded-demo-sample.json");
 const bytes=fs.readFileSync(publicPath);
 requireGate(hash(bytes)===FROZEN_PUBLIC_PREVIEW_SHA256 &&
   hash(fs.readFileSync(docsPath))===FROZEN_PUBLIC_PREVIEW_SHA256,
   "HACKATHON_PUBLIC_SNAPSHOT_SHA256_NOT_PINNED");
 const data=JSON.parse(bytes);
 requireGate(data.schema==="claimsathi-hackathon-submission-evidence-v1" &&
   data.synthetic_only===true &&
   data.evidence_mode==="VERIFIED_HISTORICAL_HOSTED_SIE_NOT_A_NEW_RUN" &&
   data.frozen_run_id===EVIDENCE_RUN && data.cases?.length===5 &&
   data.acceptance_checks.pass===47 && data.acceptance_checks.total===47 &&
   data.legacy_insurer_drafts_withheld===1,
   "HACKATHON_PUBLIC_SNAPSHOT_METADATA_INVALID");
 let totalFiles=0;
 for(const c of data.cases){
   requireGate(CASE_IDS.includes(c.id) &&
     c.claimant_message.guard_model==="Qwen/Qwen3Guard-Gen-4B" &&
     c.claimant_message.guard_verdict==="safe" &&
     !c.insurer_message &&
     c.external_submission_performed===false &&
     c.requires_human_approval===true,
     "HACKATHON_PUBLIC_SNAPSHOT_UNGUARDED_MESSAGE");
   for(const file of c.input_sources||[]){
     const original=relativeTo(path.join(projectRoot,"data","evals","m2",c.id),file.name);
     requireGate(hash(fs.readFileSync(original))===file.sha256,
       "HACKATHON_FROZEN_SYNTHETIC_SOURCE_MISMATCH");
     totalFiles++;
   }
 }
 requireGate(totalFiles===15,"HACKATHON_PUBLIC_SNAPSHOT_SOURCE_COUNT_INVALID");
 return data;
}
function main(){
 const originalRunPath=path.join(root,"work","hackathon-final-evidence",
   EVIDENCE_RUN,"execution-report.json");
 const hasOriginal=fs.existsSync(originalRunPath);
 const result=hasOriginal?buildPackage():verifyFrozenSnapshot();
 const out=path.join(root,"work","hackathon-submission-final-20261201");
 fs.mkdirSync(out,{recursive:true,mode:0o700});
 const target=path.join(out,"five-case-evidence-public-preview.json");
 const bytes=Buffer.from(JSON.stringify(result,null,2)+"\n");
 fs.writeFileSync(target,bytes,{mode:0o600});
 // Versioned, exclusively fictional snapshot used by a clean Git checkout:
 // the ignored original hosted evidence does not ship in public repositories.
 const publicPath=path.join(root,"public","hackathon-recorded-evidence.json");
 const docsPath=path.join(root,"docs","hackathon-submission",
   "verified-recorded-demo-sample.json");
 fs.writeFileSync(publicPath,bytes,{mode:0o644});
 fs.writeFileSync(docsPath,bytes,{mode:0o644});
 console.log(JSON.stringify({status:hasOriginal?
    "RECORDED_FIVE_CASE_EVIDENCE_VERIFIED":
    "FROZEN_SYNTHETIC_PREVIEW_VERIFIED_NO_ORIGINAL_HOSTED_RUN",
  original_run_file_present:hasOriginal,
  source_run:result.frozen_run_id,checks:result.acceptance_checks,
  formats:result.formats,languages:result.languages,
  insurer_drafts_held:result.legacy_insurer_drafts_withheld,
  new_paid_calls:0,output_path:target,output_sha256:hash(bytes)}));
}
if(require.main===module)try{main();}catch(err){
 console.error(/^HACKATHON_[A-Z0-9_]+$/.test(err.message||"")?
  err.message:"HACKATHON_PACKAGE_VERIFICATION_FAILED");
 process.exitCode=2;
}
module.exports={buildPackage,verifyFrozenSnapshot,CASE_IDS,EVIDENCE_RUN};
