// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Public reference audit for ClaimSathi Phases 2-4.
 * Operates OFFLINE on individually downloaded official public PDFs.
 * No SIE calls, no patient data, no model uploads, no payable rule activation.
 * Raw documents, extracted tables and reviewer work stay in ignored work/.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
// Desktop agents and CI may omit Homebrew's Poppler tools from PATH.
// Only add a known directory when both required executables are installed.
for (const dir of ["/opt/homebrew/bin","/usr/local/bin"]) {
  if (fs.existsSync(path.join(dir,"pdfinfo")) &&
      fs.existsSync(path.join(dir,"pdftotext")) &&
      !(process.env.PATH||"").split(path.delimiter).includes(dir)) {
    process.env.PATH=(process.env.PATH?process.env.PATH+path.delimiter:"")+dir;
  }
}
const ROOT=path.resolve(__dirname,"..");
const REGISTRY_FILE=path.join(ROOT,"data/policies/public-reference-registry-2026-12-01.json");
const INPUT_DIR=path.join(ROOT,"work/public-phase2-4/originals");
const OUTPUT_DIR=path.join(ROOT,"work/public-phase2-4");
const sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const pdfPageCount=p=>{
  const t=execFileSync("pdfinfo",[p],{encoding:"utf8",timeout:25000,maxBuffer:1024*1024});
  const n=/^Pages:\s+(\d+)\s*$/m.exec(t);
  if(!n)throw Error("PDFINFO_PAGES_NOT_AVAILABLE");
  return Number(n[1]);
};
function auditRegistry(registry,policyManifest) {
  if(registry?.schema_version!=="1.0"||
    !Array.isArray(registry.source_documents)||registry.source_documents.length!==7||
    registry.policy_rule_activation_allowed!==false||
    registry.never_use_government_rates_as_private_insurer_benefits!==true)
    throw Error("PUBLIC_SOURCE_REGISTRY_GUARDS_CHANGED");
  const ids=new Set(),files=new Set();
  for(const x of registry.source_documents){
    if(!/^[a-z0-9-]{8,64}$/.test(x.id)||ids.has(x.id)||
       !/^[a-z0-9-]+\.pdf$/.test(x.local_filename)||files.has(x.local_filename)||
       !/^[a-f0-9]{64}$/.test(x.sha256)||
       !Number.isInteger(x.pdf_pages)||x.pdf_pages<1||x.pdf_pages>500||
       !["policy","government_rates","customer_information"].includes(x.kind)||
       !x.source_url.startsWith("https://")||
       !["customer-portal-assets.hdfcergo.com","d28c6jni2fmamz.cloudfront.net",
          "nha.gov.in","nta.esic.gov.in"].includes(new URL(x.source_url).hostname)||
       x.insurer_payable_rule_enabled!==false)
      throw Error("INVALID_OR_UNTRUSTED_PUBLIC_SOURCE_ENTRY");
    ids.add(x.id);files.add(x.local_filename);
    if(x.existing_policy_profile_id){
      const p=policyManifest.profiles?.find(p=>p.id===x.existing_policy_profile_id);
      // Star FHO 2026 includes a cover page not counted in its 43
      // internally printed pages, while pdfinfo correctly reports 44.
      const pageCountConsistent=p?.source_pages===x.pdf_pages||
        (x.id==="star-family-optima-2026"&&p?.source_pages===43&&x.pdf_pages===44);
      if(!p||p.source_url!==x.source_url||p.source_sha256!==x.sha256||
        p.uin!==x.uin||!pageCountConsistent)
        throw Error("POLICY_EDITION_SOURCE_HASH_CONFLICT");
    }
  }
  if(!registry.external_dataset_candidates?.every(x=>x.download_state!=="IMPORTED_FOR_PRODUCTION" &&
       !x.license_or_vendor_rights_for_SIE_upload))
    throw Error("EXTERNAL_DATASET_RIGHTS_NOT_ESTABLISHED");
  return {source_count:ids.size,existing_policy_profiles_bound:3,has_hospital_patient_data:false};
}
function verifyDocument(x,dir=INPUT_DIR) {
  const root=fs.realpathSync(dir);
  const full=path.join(root,x.local_filename);
  const real=fs.realpathSync(full),stat=fs.lstatSync(full);
  if(stat.isSymbolicLink()||!stat.isFile()||path.dirname(real)!==root)
    throw Error("UNAPPROVED_SOURCE_FILE");
  if(stat.size<1000||stat.size>12_000_000)
    throw Error("UNAPPROVED_SOURCE_DOCUMENT_SIZE");
  const raw=fs.readFileSync(real);
  if(raw.subarray(0,5).toString()!=="%PDF-"||sha(raw)!==x.sha256)
    throw Error("OFFICIAL_DOCUMENT_BYTES_CHANGED");
  if(pdfPageCount(real)!==x.pdf_pages)
    throw Error("OFFICIAL_DOCUMENT_PAGE_COUNT_CHANGED");
  const text=execFileSync("pdftotext",["-f","1","-l","2",real,"-"],
    {encoding:"utf8",timeout:25000,maxBuffer:5*1024*1024});
  if(x.uin&&!text.includes(x.uin))
    throw Error("OFFICIAL_DOCUMENT_PRINTED_UIN_MISMATCH");
  if(x.id==="cghs-2025-revised"&&!/CGHS rates applicable for treatment/i.test(text))
    throw Error("CGHS_OFFICIAL_TITLE_MISMATCH");
  if(x.id==="pmjay-hbp-2022") {
    // The NHA PDF first two pages have page numbers as their only embedded
    // text. Verify the first searchable package-master table header instead.
    const table=execFileSync("pdftotext",["-f","3","-l","3","-layout",real,"-"],
      {encoding:"utf8",timeout:25000,maxBuffer:5*1024*1024});
    if(!/AB PMJAY|HBP 2022/i.test(table))
      throw Error("PMJAY_PACKAGE_MASTER_STRUCTURE_MISMATCH");
  }
  return {id:x.id,title:x.title,source_url:x.source_url,sha256:x.sha256,
    bytes:stat.size,pdf_pages:x.pdf_pages,printed_uin_verified:x.uin?true:null,
    source_kind:x.kind,requires_human_clause_interpretation:true,
    insurer_payable_rule_enabled:false,patient_data:false};
}
function cleanedLabel(s) {
  return String(s).normalize("NFKC").replace(/\s+/g," ").trim()
    .replace(/^\W+|\W+$/g,"").trim();
}
function cghsTerms(source,sourceSha256) {
  if(!/^[a-f0-9]{64}$/.test(sourceSha256||""))throw Error("CGHS_VERIFIED_SOURCE_HASH_REQUIRED");
  const seen=new Set(),out=[];
  const rx=/^\s*\d{1,4}\s+([A-Z]{2,4}\d{3,5})\s+(.{4,140}?)\s{2,}(?:\d[\d,.]*)(?:\s{2,}|$)/;
  source.split("\f").forEach((page,i)=>{
    for(const line of page.split(/\r?\n/)){
      const m=line.match(rx);
      if(!m||seen.has(m[1]))continue;
      const name=cleanedLabel(m[2]);
      if(name.length<4||name.length>105||/^[\d,.;\s]+$/.test(name)||
        /https?:|@|\\/.test(name))continue;
      seen.add(m[1]);
      out.push({source_id:"cghs-2025-revised",code:m[1],label:name,
        pdf_page:i+1,source_sha256:sourceSha256,
        kind:"REFERENCE_ONLY_MEDICAL_TERMINOLOGY",private_insurer_rate:null,
        rate_validity_for_private_policy:false,human_label_reviewed:false});
    }
  });
  return out;
}
function pmjayTerms(source,sourceSha256) {
  if(!/^[a-f0-9]{64}$/.test(sourceSha256||""))throw Error("PMJAY_VERIFIED_SOURCE_HASH_REQUIRED");
  const seen=new Set(),out=[];
  const rx=/\b([A-Z]{2}\d{3})\s+(.{4,100}?)\s+([A-Z]{2}\d{3}[A-Z])\b/;
  source.split("\f").forEach((page,i)=>{
    for(const line of page.split(/\r?\n/)){
      const m=line.match(rx);
      if(!m||m[1]!==m[3].slice(0,5)||seen.has(m[3]))continue;
      const name=cleanedLabel(m[2]);
      if(name.length<5||name.length>90||/^[0-9\s-]+$/.test(name)||
        /https?:|@|\\/.test(name))continue;
      seen.add(m[3]);
      out.push({source_id:"pmjay-hbp-2022",code:m[3],
        package_code:m[1],label:name,pdf_page:i+1,
        source_sha256:sourceSha256,
        kind:"REFERENCE_ONLY_PMJAY_PACKAGE_TERMINOLOGY",private_insurer_rate:null,
        rate_validity_for_private_policy:false,human_label_reviewed:false});
    }
  });
  return out;
}
function reviewPlan(manifest,sourceRegistryHash) {
  if(manifest?.schema_version!=="1.0"||manifest.synthetic_only!==true||
    manifest.split!=="new_blind"||!Array.isArray(manifest.cases)||
    manifest.cases.length<42||manifest.cases.length>1000||
    manifest.cases.some(x=>typeof x.id!=="string"||typeof x.query!=="string"||
      Object.keys(x).some(k=>!["id","query"].includes(k))))
    throw Error("BLIND_UNLABELED_MANIFEST_INVALID");
  return {
    protocol:"CLAIMSATHI_PUBLIC_SOURCE_AND_REVIEW_READINESS_V1",
    synthetic_unlabeled_case_count:manifest.cases.length,
    prospective_manifest_sha256:sha(Buffer.from(JSON.stringify(manifest))),
    public_registry_sha256:sourceRegistryHash,
    externally_verified_primary_reviewer_count:0,
    externally_verified_adjudicator_count:0,
    independent_gold_annotation_count:0,
    frozen_model_prediction_count:0,
    paid_sie_calls:0,original_patient_images_uploaded:0,
    reviewer_roster_to_be_supplied_by_actual_people:true,
    freeze_allowed_without_real_annotations:false,
    qualified_95_percent_expense_accuracy_verified:false,
    qualified_insurer_adjudication_verified:false,
    next_step:"Collect independently authenticated reviewer identities/consent and blind annotations; only then freeze label commitments before hosted SIE inference",
    status:"AWAITING_INDEPENDENT_REVIEWER_ANNOTATIONS_AND_LICENSE_SIGNOFF"
  };
}
function assemble({registry,policyManifest,filesDir=INPUT_DIR,manifest,termText}){
  const audited=auditRegistry(registry,policyManifest);
  const sources=registry.source_documents.map(x=>verifyDocument(x,filesDir));
  const byId=new Map(registry.source_documents.map(x=>[x.id,x]));
  const terms=[
    ...cghsTerms(termText?.cghs??execFileSync("pdftotext",["-layout",
      path.join(filesDir,byId.get("cghs-2025-revised").local_filename),"-"],
      {encoding:"utf8",timeout:50000,maxBuffer:48*1024*1024}),
      byId.get("cghs-2025-revised").sha256),
    ...pmjayTerms(termText?.pmjay??execFileSync("pdftotext",["-layout",
      path.join(filesDir,byId.get("pmjay-hbp-2022").local_filename),"-"],
      {encoding:"utf8",timeout:50000,maxBuffer:48*1024*1024}),
      byId.get("pmjay-hbp-2022").sha256)
  ];
  if(terms.filter(x=>x.source_id==="cghs-2025-revised").length<1000||
     terms.filter(x=>x.source_id==="pmjay-hbp-2022").length<500)
    throw Error("REFERENCE_TERMINOLOGY_EXTRACTION_TOO_SMALL_REVIEW_REQUIRED");
  const registryHash=sha(fs.readFileSync(REGISTRY_FILE));
  return {
    sources:{status:"PUBLIC_PDFS_LOCALLY_HASH_AND_PRINTED_UIN_VERIFIED_NOT_CLAUSE_APPROVED",
      ...audited,source_registry_sha256:registryHash,sources},
    glossary:{schema_version:"1.0",usage:"LOCAL_RESEARCH_TERMINOLOGY_ONLY_NOT_INSURANCE_RULES",
      candidates:terms,independent_term_label_review_completed:false,
      government_price_values_discarded:true,
      private_insurer_admissible_or_payable_inference_forbidden:true,
      benchmark_gold_generated:false},
    reviewer:reviewPlan(manifest,registryHash)
  };
}
function writeReport(filename,body){
  fs.writeFileSync(filename,JSON.stringify(body,null,2)+"\n",
    {flag:"wx",mode:0o600,encoding:"utf8"});
}
function main(){
  const version=process.argv[2]||"v1";
  if(!/^v[1-9]\d*$/.test(version)||process.argv.length>3)
    throw Error("USAGE_PUBLIC_PHASE24_VERSION_VN");
  const registry=JSON.parse(fs.readFileSync(REGISTRY_FILE,"utf8"));
  const policyManifest=JSON.parse(fs.readFileSync(path.join(ROOT,
    "data/policies/manifest.json"),"utf8"));
  const manifest=JSON.parse(fs.readFileSync(path.join(ROOT,
    "work/prospective-expense/unlabeled.json"),"utf8"));
  const {sources,glossary,reviewer}=assemble({registry,policyManifest,manifest});
  fs.mkdirSync(OUTPUT_DIR,{recursive:true,mode:0o700});
  const output=[
    [path.join(OUTPUT_DIR,"verified-public-sources-"+version+".json"),sources],
    [path.join(OUTPUT_DIR,"public-terminology-"+version+".json"),glossary],
    [path.join(OUTPUT_DIR,"blind-review-readiness-"+version+".json"),reviewer]
  ];
  if(output.some(([file])=>fs.existsSync(file)))
    throw Error("PUBLIC_REFERENCE_OUTPUT_EXISTS_NO_OVERWRITE");
  for(const [file,body] of output)writeReport(file,body);
  console.log("PHASE2_4_PUBLIC_REFERENCE_AUDIT",JSON.stringify({
    status:sources.status,verified_public_pdfs:sources.sources.length,
    official_government_term_candidates:glossary.candidates.length,
    by_source:Object.fromEntries(["cghs-2025-revised","pmjay-hbp-2022"]
      .map(x=>[x,glossary.candidates.filter(y=>y.source_id===x).length])),
    blind_queries:reviewer.synthetic_unlabeled_case_count,
    independent_gold_annotations:0,
    hosted_sie_requests:0,private_insurer_rate_inference:false,
    production_ready:false,
    public_source_registry:"data/policies/public-reference-registry-2026-12-01.json"
  }));
}
if(require.main===module)try{main()}catch(e){
  console.error("PUBLIC_PHASE2_4_REFERENCE_ERROR",
    /^[A-Z0-9_]{6,100}$/.test(e?.message||"")?e.message:"PUBLIC_REFERENCE_AUDIT_FAILED");
  process.exitCode=1;
}
module.exports={auditRegistry,verifyDocument,cghsTerms,pmjayTerms,reviewPlan,assemble};
