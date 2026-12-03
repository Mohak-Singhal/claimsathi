// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {
 auditRegistry,verifyDocument,cghsTerms,pmjayTerms,reviewPlan
}=require("../scripts/prepare-phase2-4-public-references");
const registry=require("../data/policies/public-reference-registry-2026-12-01.json");
const policy=require("../data/policies/manifest.json");
function blind(n=84){
 return {schema_version:"1.0",synthetic_only:true,
  purpose:"prospective_expense_terminology",split:"new_blind",
  cases:Array.from({length:n},(_,i)=>({
    id:"opaque-synthetic-"+String(i+1).padStart(3,"0"),
    query:"New synthetic item "+i+" for blind review"
  }))};
}
test("seven official PDFs have pinned hash, publisher URL, and fail-closed policy isolation",()=>{
 const out=auditRegistry(registry,policy);
 assert.equal(out.source_count,7);
 assert.equal(out.existing_policy_profiles_bound,3);
 assert.equal(out.has_hospital_patient_data,false);
 assert.equal(registry.policy_rule_activation_allowed,false);
 assert.equal(registry.never_use_government_rates_as_private_insurer_benefits,true);
 const ids=registry.source_documents.filter(x=>x.kind==="policy")
   .map(x=>x.uin);
 assert.equal(new Set(ids).size,4);
 assert.ok(registry.source_documents.every(x=>x.insurer_payable_rule_enabled===false));
});
test("wrong UIN/source digest, wrong URL, and payable source flags reject import",()=>{
 const tamper=edit=>{
  const doc=structuredClone(registry);edit(doc);return doc;};
 const first=tamper(x=>x.source_documents[0].uin="WRONG2026");
 assert.throws(()=>auditRegistry(first,policy),/POLICY_EDITION_SOURCE_HASH_CONFLICT/);
 const second=tamper(x=>x.source_documents[1].sha256="a".repeat(64));
 assert.throws(()=>auditRegistry(second,policy),/POLICY_EDITION_SOURCE_HASH_CONFLICT/);
 const third=tamper(x=>x.source_documents[0].source_url="https://elsewhere.invalid/malicious.pdf");
 assert.throws(()=>auditRegistry(third,policy),/INVALID_OR_UNTRUSTED_PUBLIC_SOURCE_ENTRY/);
 const fourth=tamper(x=>x.source_documents[0].insurer_payable_rule_enabled=true);
 assert.throws(()=>auditRegistry(fourth,policy),/INVALID_OR_UNTRUSTED_PUBLIC_SOURCE_ENTRY/);
});
test("CGHS extraction retains names, source page and codes but excludes prices",()=>{
 const input=[
  "CGHS rates for Tier I (X City)",
  "  1  CN001    Consultation OPD      350      350    350",
  "  2  CN002    Consultation for Inpatients      350       350",
  "\f",
  "  1  CN001    Consultation OPD      450      450    450",
  "  3  LB002    Urine Microalbumin         207        243       243"
 ].join("\n");
 const results=cghsTerms(input,registry.source_documents.find(x=>x.id==="cghs-2025-revised").sha256);
 assert.equal(results.length,3);
 assert.deepEqual(results.map(x=>x.code),["CN001","CN002","LB002"]);
 assert.deepEqual(results.map(x=>x.pdf_page),[1,1,2]);
 assert.ok(results.every(x=>x.source_sha256===registry.source_documents.find(d=>d.id==="cghs-2025-revised").sha256));
 assert.throws(()=>cghsTerms(input),/CGHS_VERIFIED_SOURCE_HASH_REQUIRED/);
 assert.equal(results[0].label,"Consultation OPD");
 assert.equal(results[1].private_insurer_rate,null);
 assert.equal(results[1].human_label_reviewed,false);
 assert.doesNotMatch(JSON.stringify(results),/"rate_paise":|"insurer_payable":/);
});
test("PM-JAY extraction keeps source package code and avoids treating scheme rates as private benefits",()=>{
 const input=[
  " 1     Burns Management   BM  BM001  Thermal burns  BM001A     Criteria 1: TBSA  7000    8200",
  " 2     Burns Management   BM  BM001  Thermal burns  BM001B     Criteria 2: TBSA  40000",
  " 3     Burns Management   BM  BM002  Scald burns   BM002A     Criteria 1    7000",
  "\f",
  " 1     Burns Management   BM  BM001  Thermal burns  BM001A     Another tier duplicate"
 ].join("\n");
 const result=pmjayTerms(input,registry.source_documents.find(x=>x.id==="pmjay-hbp-2022").sha256);
 assert.deepEqual(result.map(x=>x.code),["BM001A","BM001B","BM002A"]);
 assert.deepEqual(result.map(x=>x.label),["Thermal burns","Thermal burns","Scald burns"]);
 assert.ok(result.every(x=>x.rate_validity_for_private_policy===false));
 assert.ok(result.every(x=>x.source_sha256===registry.source_documents.find(d=>d.id==="pmjay-hbp-2022").sha256));
 assert.throws(()=>pmjayTerms(input),/PMJAY_VERIFIED_SOURCE_HASH_REQUIRED/);
 assert.ok(result.every(x=>x.human_label_reviewed===false));
});
test("blind review must retain 84 unlabeled cases with no invented professional identities or model results",()=>{
 const result=reviewPlan(blind(84),"f".repeat(64));
 assert.equal(result.synthetic_unlabeled_case_count,84);
 assert.match(result.prospective_manifest_sha256,/^[a-f0-9]{64}$/);
 assert.equal(result.externally_verified_primary_reviewer_count,0);
 assert.equal(result.independent_gold_annotation_count,0);
 assert.equal(result.frozen_model_prediction_count,0);
 assert.equal(result.qualified_95_percent_expense_accuracy_verified,false);
 assert.equal(result.freeze_allowed_without_real_annotations,false);
 assert.equal(result.status,"AWAITING_INDEPENDENT_REVIEWER_ANNOTATIONS_AND_LICENSE_SIGNOFF");
 assert.throws(()=>reviewPlan({...blind(),cases:blind().cases.map(x=>({...x,gold:"diagnostics"}))},"a".repeat(64)),
  /BLIND_UNLABELED_MANIFEST_INVALID/);
});
test("tampered public PDF bytes cannot substitute for a pinned official document",()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-public-pdf-audit-"));
 try{
  const x={...registry.source_documents[0],local_filename:"document.pdf"};
  fs.writeFileSync(path.join(temp,"document.pdf"),Buffer.concat([
    Buffer.from("%PDF-1.7\n"),Buffer.alloc(1500,0x31)]));
  assert.throws(()=>verifyDocument(x,temp),/OFFICIAL_DOCUMENT_BYTES_CHANGED/);
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
test("dataset licenses and independent external processing rights never auto-authorize SIE upload",()=>{
 assert.equal(registry.license_or_vendor_rights_for_SIE_upload,false);
 const hf=registry.external_dataset_candidates.find(x=>x.id==="huggingface-noisy-medical-ocr");
 assert.equal(hf.license,"NOT_SPECIFIED_ON_DATASET_CARD");
 assert.equal(hf.download_state,"METADATA_ONLY_HOLD_LICENSING");
 const india=registry.external_dataset_candidates.find(x=>x.id==="indiaclaimguard");
 assert.equal(india.download_state,"METADATA_ONLY_GENERATOR_NOT_INVOICE_GOLD");
 assert.ok(registry.external_dataset_candidates.every(x=>!x.download_state.startsWith("IMPORTED_FOR_PRODUCTION")));
});
test("original synthetic PNG generator is source-limited and never uses actual tariff prices",()=>{
 const file=fs.readFileSync(path.join(PROJECT_ROOT,"scripts/build-phase2-4-fictional-indian-bills.py"),"utf8");
 assert.match(file,/random\.Random\(20261201\)/);
 assert.match(file,/ORIGINAL_SYNTHETIC_DEVELOPMENT_FIXTURES_NOT_HUMAN_GOLD/);
 assert.match(file,/source_rate_used.*False/);
 assert.match(file,/NOT A REAL PATIENT/);
 assert.match(file,/private_insurer_rate/);
 assert.match(file,/DEST\.exists\(\)/);
 assert.doesNotMatch(file,/requests\.post|SIEClient|client\.extract|apple\\.Vision/i);
});
