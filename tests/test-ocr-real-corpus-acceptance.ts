// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {validateSourceManifest,scoreLockedPredictions,wilsonLowerBound,
  safeFile,hash,labelShape}=require("../src/ocr-real-corpus-acceptance");
const X="a".repeat(64);
function sandbox(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-real-corpus-tests-"));
  const add=(name,bytes)=>{
    fs.writeFileSync(path.join(dir,name),bytes,{flag:"wx",mode:0o600});
    return {path:name,sha256:hash(bytes)};
  };
  const pdf=add("fake-private.pdf",Buffer.from("%PDF-1.4\n%DELIBERATELY_NON_REAL_SYNTHETIC\n%%EOF\n"));
  const truth={
    items:[{description:"Lab test",source_page:1,quantity:"1.5",
      unit_price_paise:"5000",discount_paise:"0",tax_paise:"0",
      reported_total_paise:"7500"}],
    stated_total_paise:"7500"
  };
  const docs=["A","B","C"].map(s=>add("annotation-"+s+".json",
    Buffer.from(JSON.stringify(truth))));
  const manifest={
    schema_version:"1.0",source_kind:"GENUINE_INDIAN_ITEMIZED_HOSPITAL_BILLS",
    synthetic_only:false,
    data_permissions:{status:"APPROVED",evidence_sha256:X},
    privacy_review:{status:"APPROVED",deidentified:true,report_sha256:X},
    annotations:{status:"DUAL_BLIND_ADJUDICATED",protocol_sha256:X},
    frozen_before_inference:true,split:"HELD_OUT",holdout_lock_sha256:X,
    processing:{mode:"LOCAL_ONLY"},
    documents:[{id:"fixture_001",...pdf,mime_type:"application/pdf",
      expected_pages:1,quality:"born_digital",city_tier:"I",
      hospital_type:"public",language:"en",
      consent_or_license_ref:"permission_001",
      deidentification_review_ref:"privacy_001",
      annotation_a:{reviewer:"annotatorA",...docs[0]},
      annotation_b:{reviewer:"annotatorB",...docs[1]},
      adjudication:{reviewer:"adjudicatorC",...docs[2]}}]
  };
  return {dir,manifest,truth,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
test("missing or forged real-source inputs cannot receive production acceptance",()=>{
  const empty=validateSourceManifest({schema_version:"1.0",
    synthetic_only:true,source_kind:"synthetic_only",documents:[]},"/tmp");
  assert.equal(empty.independent_real_world_acceptance_granted,false);
  assert.ok(empty.failures.includes("GENUINE_INDIAN_BILL_SOURCE_NOT_ATTESTED"));
  assert.ok(empty.failures.includes("NO_VALID_DOCUMENTS"));
  assert.equal(empty.eligible_for_hosted_inference,false);
});
test("source, licensed rights and privacy references must be document-specific and complete",()=>{
  const {dir,manifest,cleanup}=sandbox();
  try{
    const result=validateSourceManifest(manifest,dir);
    assert.equal(result.status,"BLOCKED_NOT_PRODUCTION_ACCEPTED");
    assert.equal(result.documents,1);
    assert.equal(result.independent_real_world_acceptance_granted,false);
    assert.equal(result.eligible_for_hosted_inference,false);
    assert.ok(result.failures.includes("INSUFFICIENT_REAL_DOCUMENT_COUNT_FOR_FINANCIAL_CONFIDENCE"));
    assert.ok(result.failures.includes("GEOGRAPHIC_TIERS_NOT_REPRESENTED"));
    assert.ok(result.failures.includes("DOCUMENT_QUALITY_VARIATION_INSUFFICIENT"));
    assert.ok(result.warnings.includes("MANIFEST_ASSERTIONS_REQUIRE_HUMAN_DATA_GOVERNANCE_CONFIRMATION"));
    const blocked=scoreLockedPredictions(manifest,[],{root:dir});
    assert.equal(blocked.acceptance_passed,false);
    assert.equal(blocked.status,"BLOCKED_CORPUS_INTAKE");
  }finally{cleanup();}
});
test("annotation hashes are pinned, annotators distinct and page data consistent",()=>{
  const {dir,manifest,cleanup}=sandbox();
  try{
    assert.equal(labelShape({items:[{description:"CBC",source_page:1,
      quantity:"1.5",unit_price_paise:"200",discount_paise:"0",
      tax_paise:"0",reported_total_paise:"300"}],stated_total_paise:"300"}),true);
    manifest.documents[0].annotation_b.reviewer="annotatorA";
    assert.ok(validateSourceManifest(manifest,dir).failures.includes("ANNOTATOR_INDEPENDENCE_UNVERIFIED"));
    manifest.documents[0].annotation_b.reviewer="annotatorB";
    fs.appendFileSync(path.join(dir,"annotation-A.json"),"tampered");
    assert.ok(validateSourceManifest(manifest,dir).failures.includes("DOCUMENT_OR_ANNOTATION_FILES_UNVERIFIED"));
  }finally{cleanup();}
});
test("symlink escape and parent traversal cannot read arbitrary local/private data",()=>{
  const {dir,manifest,cleanup}=sandbox();
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-other-"));
  try{
    const content=Buffer.from("private-not-an-ocr-file");
    fs.writeFileSync(path.join(outside,"sensitive.pdf"),content);
    assert.throws(()=>safeFile(dir,"../other.pdf",hash(content)),
      /UNSAFE_CORPUS_RELATIVE_PATH/);
    fs.symlinkSync(path.join(outside,"sensitive.pdf"),path.join(dir,"escape.pdf"));
    assert.throws(()=>safeFile(dir,"escape.pdf",hash(content)),
      /CORPUS_FILE_OUTSIDE_APPROVED_DIRECTORY/);
    assert.equal(safeFile(dir,"fake-private.pdf",manifest.documents[0].sha256)
      .subarray(0,5).toString(),"%PDF-");
  }finally{cleanup();fs.rmSync(outside,{recursive:true,force:true});}
});
test("review confidence lower bound prevents small sample 99% claims",()=>{
  assert.ok(wilsonLowerBound(300,300)>0.99);
  assert.ok(wilsonLowerBound(100,100)<0.99);
  assert.ok(wilsonLowerBound(99,100)<0.99);
  assert.throws(()=>wilsonLowerBound(2,1),/INVALID_BINOMIAL_COUNTS/);
});
test("copying the same source file under different IDs cannot pad denominators",()=>{
  const {dir,manifest,cleanup}=sandbox();
  try{
    const second=structuredClone(manifest.documents[0]);
    second.id="fixture_002";
    manifest.documents.push(second);
    assert.ok(validateSourceManifest(manifest,dir).failures.includes("DUPLICATE_DOCUMENT_SOURCE_HASH"));
    assert.equal(validateSourceManifest(manifest,dir).independent_real_world_acceptance_granted,false);
  }finally{cleanup();}
});
