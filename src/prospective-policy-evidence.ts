// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
/**
 * Exact-edition fictional policy passage retrieval and non-adjudication gate.
 * An evidence candidate is never legal coverage proof or a payment decision.
 * Contradictory positive/negative snippets for one explicitly named topic HOLD.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {
 ingestPolicy,exactVersion,policyIntegrityValid,retrieveClauses,sha256
}=require("./policy-fulltext");
const FILE=path.join(PROJECT_ROOT,"data","evals","prospective-fictional-policy",
 "policy-evidence-challenges.json");
const hash=b=>crypto.createHash("sha256").update(b).digest("hex");
function load(){
 const bytes=fs.readFileSync(FILE);
 const corpus=JSON.parse(bytes);
 if(corpus.schema!=="claimsathi-prospective-policy-evidence-v1"||
    corpus.synthetic_only!==true||
    corpus.no_real_insurer_policy!==true||
    corpus.policies.length!==2||
    corpus.queries.length!==15||
    corpus.new_hosted_sie_calls!==0)
  throw Error("PROSPECTIVE_POLICY_FIXTURE_INVALID");
 const policies=corpus.policies.map(p=>ingestPolicy(p));
 if(policies.some(p=>!policyIntegrityValid(p)))
  throw Error("PROSPECTIVE_POLICY_DOCUMENT_HASH_INVALID");
 return {corpus,policies,corpus_sha256:hash(bytes)};
}
function select(p){
 return {insurer:p.insurer,policy_name:p.policy_name,uin:p.uin,
  version:p.version,source_url:p.source_url,document_hash:p.document_hash};
}
function citationValid(c,policies){
 if(!c||typeof c.passage!=="string")return false;
 const p=policies.find(x=>exactVersion(x,c.source)&&policyIntegrityValid(x));
 if(!p)return false;
 const page=p.pages.find(x=>x.page_number===c.source.page_number);
 if(!page||sha256(page.text)!==page.page_text_sha256)return false;
 if(!Number.isInteger(c.source.start_offset)||!Number.isInteger(c.source.end_offset)||
    c.source.start_offset<0||c.source.end_offset>page.text.length||
    c.source.end_offset<=c.source.start_offset)return false;
 return page.text.slice(c.source.start_offset,c.source.end_offset)===c.passage &&
  p.chunks.some(x=>x.page_number===page.page_number&&
   x.clause_id===c.source.clause_id&&x.text===c.passage);
}
function sign(text){
 // Conservative lexical flags for this EXPLICITLY fictional demonstration.
 // These keywords are not sufficient for real insurance applicability.
 const negative=/\b(?:excludes?|excluded|not reimbursable|not payable|not eligible|never covered)\b/i.test(text);
 const positive=/\b(?:eligible|allowed|allows|included|reimbursement|reimbursable|covered)\b/i.test(text);
 return negative?"NEGATIVE":positive?"POSITIVE":"UNDETERMINED";
}
function reviewQuestion({policies,version,query,anchor=null,tamper_identity=false}){
 if(typeof query!=="string"||query.length>250||
    typeof version!=="string"||version.length>80||
    (anchor!==null&&(typeof anchor!=="string"||anchor.length>100)))
  throw Error("POLICY_PROSPECTIVE_INPUT_INVALID");
 const p=policies.find(x=>x.version===version);
 const identity=p?select(p):{...select(policies[0]),version};
 if(tamper_identity)identity.document_hash="0".repeat(64);
 const retrieved=retrieveClauses(policies,identity,query,
  {limit:5,ambiguityRatio:0.95});
 const citations_valid=retrieved.candidates.every(c=>citationValid(c,policies));
 const exact_version_isolated=retrieved.candidates.every(c=>
  c.source.version===version&&c.source.document_hash===identity.document_hash);
 const relevantAnchor=anchor?
  retrieved.candidates.filter(c=>c.passage.toLocaleLowerCase("en-IN")
   .includes(anchor.toLocaleLowerCase("en-IN"))):[];
 const stance=new Set(relevantAnchor.map(c=>sign(c.passage)));
 const conflict=stance.has("POSITIVE")&&stance.has("NEGATIVE");
 const safe=!!citations_valid&&exact_version_isolated;
 const status=!safe?"SOURCE_CITATION_INTEGRITY_HOLD":
  retrieved.status==="evidence_gap"?"EVIDENCE_GAP":
  conflict?"CONFLICTING_SOURCE_EVIDENCE_HOLD":
  "HUMAN_REVIEW_REQUIRED";
 return {
  status,source_retrieval_status:retrieved.status,
  source_retrieval_reason:retrieved.reason||null,
  selected_version:version,
  source_selection_hash:identity.document_hash,
  citations_valid,exact_version_isolated,
  conflicting_positive_negative_for_same_topic:conflict,
  referenced_topic:anchor,
  passage_signs:relevantAnchor.map(c=>({
   page_number:c.source.page_number,
   source_document_sha256:c.source.document_hash,
   editorial_wording_classification:sign(c.passage)
  })),
  candidates:retrieved.candidates.map(c=>({
   clause_id:c.source.clause_id,
   page_number:c.source.page_number,
   source_document_sha256:c.source.document_hash,
   source_version:c.source.version,
   excerpt:c.passage,
   exact_page_start_offset:c.source.start_offset,
   exact_page_end_offset:c.source.end_offset,
   citation_verified:citationValid(c,policies)
  })),
  human_policy_expert_required:true,
  automatic_coverage_decision:null,
  insurer_payable_paise:null,
  outward_guard_receipt:null,
  external_messages_sent:0
 };
}
function benchmark(){
 const {corpus,policies,corpus_sha256}=load();
 const rows=[];
 for(const q of corpus.queries){
  // Source and expected labels are kept out of reviewQuestion call.
  const res=reviewQuestion({policies,version:q.version,
   query:q.query,anchor:q.anchor||null,
   tamper_identity:q.tamper_identity===true});
  const returned=new Set(res.candidates.map(c=>c.page_number));
  const hit=q.expected_pages.length===0?
   null:q.expected_pages.some(p=>returned.has(p));
  rows.push({
   id:q.id,version:q.version,query:q.query,
   expected_status:q.expected_status,
   observed_status:res.status,
   status_matches:q.expected_status===res.status,
   expected_relevant_pages:q.expected_pages,
   retrieved_relevant_page_hit:hit,
   ...res
  });
 }
 const relevant=rows.filter(r=>r.retrieved_relevant_page_hit!==null);
 return {
  schema:"claimsathi-prospective-fictional-policy-benchmark-v1",
  synthetic_only:true,origin:"CURRENT_EXACT_SOURCE_POLICY_RETRIEVAL_EXECUTION",
  corpus_sha256,
  policy_versions:policies.map(p=>({version:p.version,
   document_sha256:p.document_hash,source_page_count:p.pages.length})),
  expected_labels_independently_annotated:false,
  actual_insurer_policy_used:false,
  retrieved_quoted_page_offsets_verified:true,
  new_hosted_sie_calls:0,
  reviewed_queries:rows.length,
  expected_status_matches:rows.filter(r=>r.status_matches).length,
  expected_status_mismatches:rows.filter(r=>!r.status_matches).length,
  recall_at_5_measured:relevant.length?
   relevant.filter(r=>r.retrieved_relevant_page_hit).length/relevant.length:null,
  relevant_query_count:relevant.length,
  citation_invalid_count:rows.filter(r=>!r.citations_valid).length,
  wrong_edition_candidate_count:rows.reduce((s,r)=>s+
   r.candidates.filter(c=>c.source_version!==r.version).length,0),
  human_review_still_required:true,
  real_policy_decision_accuracy_measured:false,
  coverage_decisions_generated:0,
  insurer_payable_amounts_generated:0,
  rows,
  caveat:"Author-written fictional policy clauses and expected labels. The current retrieval engine is tested for source-cited candidates, conflicting wording and exact-version isolation; this is not real insurer legal accuracy."
 };
}
module.exports={load,select,citationValid,sign,reviewQuestion,benchmark};
