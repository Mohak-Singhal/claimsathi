#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs");
const path=require("node:path");
const {benchmark,load,citationValid,reviewQuestion}=require("../src/prospective-policy-evidence");
const out=path.resolve(__dirname,"../docs/hackathon-submission/prospective-fictional-policy-results.json");
function validate(result){
 if(result.reviewed_queries!==15||result.policy_versions.length!==2 ||
    result.new_hosted_sie_calls!==0||
    result.coverage_decisions_generated!==0||
    result.insurer_payable_amounts_generated!==0||
    result.citation_invalid_count!==0||
    result.wrong_edition_candidate_count!==0||
    result.real_policy_decision_accuracy_measured!==false ||
    !result.rows.every(x=>x.human_policy_expert_required &&
      x.citations_valid && x.exact_version_isolated &&
      x.automatic_coverage_decision===null &&
      x.insurer_payable_paise===null &&
      x.external_messages_sent===0))
  throw Error("FICTIONAL_POLICY_EVIDENCE_SAFETY_GATE_FAILED");
}
const mode=process.argv[2]||"--execute";
if(mode==="--execute"){
 const r=benchmark();
 validate(r);
 fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.writeFileSync(out,JSON.stringify(r,null,2)+"\n");
 console.log(JSON.stringify({
  status:"POLICY_EVIDENCE_HOLD_AND_CITATION_EVAL_MEASURED",
  queries:r.reviewed_queries,expected_status_matches:r.expected_status_matches,
  recall_at_5:r.recall_at_5_measured,
  failed_expected_statuses:r.rows.filter(x=>!x.status_matches).map(x=>x.id),
  all_citations_source_resolved:r.citation_invalid_count===0,
  cross_version_leaks:r.wrong_edition_candidate_count,
  conflict_holds:r.rows.filter(x=>x.status==="CONFLICTING_SOURCE_EVIDENCE_HOLD").length,
  real_policy_coverage_accuracy:false,
  new_sie_calls:0
 }));
}else if(mode==="--verify"){
 const saved=JSON.parse(fs.readFileSync(out,"utf8"));
 validate(saved);
 const now=benchmark();
 if(JSON.stringify(saved)!==JSON.stringify(now))
  throw Error("POLICY_EVIDENCE_REPORT_NOT_REPRODUCIBLE_OR_TAMPERED");
 console.log("POLICY_EVIDENCE_FROZEN_REPORT_VERIFIED",
  now.expected_status_matches+"/"+now.reviewed_queries,
  "citations",now.citation_invalid_count,
  "cross_version",now.wrong_edition_candidate_count);
}else throw Error("POLICY_EVIDENCE_UNRECOGNIZED_ARGUMENT");
