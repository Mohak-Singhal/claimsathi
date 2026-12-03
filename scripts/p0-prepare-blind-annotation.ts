#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {assertUnlabeledManifest}=require("../src/prospective-expense-benchmark");
const {LABELS}=require("../src/sie-expense-classifier");
const root=path.resolve(__dirname,"..");
const src="work/prospective-expense/unlabeled.json";
const sha=x=>crypto.createHash("sha256").update(x).digest("hex");
const roles=["reviewer_a","reviewer_b","independent_adjudicator"];
function prepare(manifest){
 assertUnlabeledManifest(manifest);
 if(manifest.cases.length!==84)throw Error("P0_EXPECTED_84_CASES");
 const canonical=sha(JSON.stringify(manifest));
 const rows=manifest.cases.map(item=>{
  const query=String(item.query??"");
  if(!query||query.length>500||/@|\b(?:patient|aadhaar|phone|dob)\s*(?:name|number)?\s*[:=]/i.test(query))
   throw Error("P0_POTENTIAL_PERSONAL_DATA_IN_ANNOTATION_PROMPT");
  return {case_id:item.id,fictional_expense_description:query,
   proposed_category_id:null,abstain_reason:null,ambiguous_categories:[],
   evidence_or_reason:null,annotated_at:null};
 });
 if(new Set(rows.map(r=>r.case_id)).size!==84)throw Error("P0_DUPLICATE_CASES");
 const tasks=Object.fromEntries(roles.map(role=>[role,{
  protocol:"CLAIMSATHI_P0_INDEPENDENT_ANNOTATION_WORKSHEET_V1",
  role,status:"UNASSIGNED_UNSIGNED",approval:false,verified_reviewer_identity:false,
  reviewer_identity_reference:null,qualifications_reference:null,reviewer_signature_reference:null,
  model_predictions_visible:false,previous_reviewer_labels_visible:false,
  prospective_manifest_canonical_sha256:canonical,case_count:84,
  fixed_terminology_catalog_labels:[...LABELS],
  disclaimer:"Choose a terminology category, not policy coverage, insurer approval or reimbursement. Uncertain items may abstain. The adjudicator must remain blind to model predictions; provenance of actual independent reviews requires external verification.",
  cases:rows.map(row=>({...row}))
 }]));
 return {manifest_sha256:canonical,case_count:84,worksheets:tasks};
}
function write(){
 const abs=path.join(root,src),stat=fs.lstatSync(abs);
 if(!stat.isFile()||stat.isSymbolicLink())throw Error("P0_MANIFEST_SOURCE_NOT_REGULAR");
 const manifest=JSON.parse(fs.readFileSync(abs,"utf8"));
 const data=prepare(manifest);
 const dir=path.join(root,"work","p0-external-review");
 const targets=roles.map(role=>path.join(dir,"prospective-84-"+role+"-unsigned.json"));
 if(targets.some(file=>fs.existsSync(file)))throw Error("P0_ANNOTATION_FILES_ALREADY_EXIST");
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 for(const role of roles)
  fs.writeFileSync(path.join(dir,"prospective-84-"+role+"-unsigned.json"),
   JSON.stringify(data.worksheets[role],null,2)+"\n",{flag:"wx",mode:0o600});
 console.log(JSON.stringify({status:"BLIND_REVIEW_WORKSHEETS_UNSIGNED",
  manifest_sha256:data.manifest_sha256,case_count:84,independent_reviewers_verified:0,
  gold_labels_created:0,model_inference_calls:0,roles}));
}
if(require.main===module)try{write();}catch(e){console.error("P0_ANNOTATION_PREP_FAILED",e.message);process.exitCode=2;}
module.exports={prepare,roles};
