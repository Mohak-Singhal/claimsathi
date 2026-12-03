// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { ingestPolicy, retrieveClauses, exactVersion, policyIntegrityValid, sha256 } = require("../src/policy-fulltext");
const root = path.join(__dirname, "../data/evals/phase5b");
const BENCHMARK_SHA256 = "a9cbb4998c949065892598e8ec38ecfa911ffacb8d46dd3335626074b33ef234";
const CONFIG = Object.freeze({ ranker: "existing lexical BM25-style", limit: 5, ambiguity_ratio: 0.95, hash_algorithm: "sha256" });
const hash = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
function selected(policy) { return { insurer: policy.insurer, policy_name: policy.policy_name, uin: policy.uin, version: policy.version, source_url: policy.source_url, document_hash: policy.document_hash }; }
function loadInputs() {
  const benchmarkBytes = fs.readFileSync(path.join(root, "synthetic-provisional-benchmark.json"));
  if (hash(benchmarkBytes) !== BENCHMARK_SHA256) throw new Error("synthetic provisional benchmark changed; review and update the frozen commitment deliberately");
  const benchmark = JSON.parse(benchmarkBytes);
  const policyBytes = fs.readFileSync(path.join(root, benchmark.policies_fixture));
  const fixture = JSON.parse(policyBytes);
  const policies = fixture.policies.map((p) => ingestPolicy({ ...p, text: p.pages.map((page) => page.text).join("\n") }));
  return { benchmark, policies, benchmark_sha256: hash(benchmarkBytes), policies_sha256: hash(policyBytes), configuration_sha256: sha256(JSON.stringify(CONFIG)) };
}
function evaluate() {
  const { benchmark, policies, benchmark_sha256, policies_sha256, configuration_sha256 } = loadInputs();
  // Search receives only the query, selected exact policy identity and source corpus. Labels are read after each result is produced.
  const rows = benchmark.held_out.map(({ id, version, query }) => {
    const policy = policies.find((p) => p.version === version);
    const identity = policy ? selected(policy) : { ...selected(policies[0]), version };
    const result = retrieveClauses(policies, identity, query, { limit: CONFIG.limit });
    return { id, version, query, result };
  }).map((row) => {
    const label = benchmark.held_out.find((item) => item.id === row.id);
    const returned = row.result.candidates || [];
    let reciprocalRank = 0;
    const firstRelevant = returned.findIndex((candidate) => label.relevant_clause_ids.includes(candidate.source.clause_id));
    if (firstRelevant >= 0) reciprocalRank = 1 / (firstRelevant + 1);
    const citationsValid = returned.every((candidate) => {
      const policy = policies.find((p) => exactVersion(p, candidate.source));
      if (!policy || !policyIntegrityValid(policy) || candidate.source.document_hash !== policy.document_hash) return false;
      const page = policy.pages.find((item) => item.page_number === candidate.source.page_number);
      return Boolean(page && page.text.slice(candidate.source.start_offset, candidate.source.end_offset) === candidate.passage &&
        policy.chunks.some((chunk) => chunk.clause_id === candidate.source.clause_id && chunk.page_number === page.page_number && chunk.text === candidate.passage));
    });
    const relevant = label.relevant_clause_ids.length > 0;
    const relevantReturned = returned.filter((candidate) => label.relevant_clause_ids.includes(candidate.source.clause_id)).length;
    return { id: row.id, selected_version: row.version, expected_clause_ids: label.relevant_clause_ids,
      returned_clause_ids: returned.map((candidate) => candidate.source.clause_id),
      recall_at_1: relevant ? Number((returned.slice(0, 1).some((c) => label.relevant_clause_ids.includes(c.source.clause_id)) ? 1 : 0).toFixed(4)) : null,
      recall_at_5: relevant ? Number((relevantReturned > 0 ? 1 : 0).toFixed(4)) : null,
      precision_at_5: relevant ? Number((relevantReturned / CONFIG.limit).toFixed(4)) : null,
      reciprocal_rank: relevant ? reciprocalRank : null,
      observed_status: row.result.status, expected_status: label.expected_status,
      evidence_gap_correct: label.expected_status === "evidence_gap" ? row.result.status === "evidence_gap" : null,
      ambiguity_correct: label.expected_status === "ambiguous" ? row.result.status === "ambiguous" : null,
      version_isolation: returned.every((candidate) => candidate.source.version === row.version), citations_valid: citationsValid,
      failure: !relevant && label.expected_status !== "evidence_gap" ? "unexpected_no_relevant_label" : null };
  });
  const avg = (key) => { const values = rows.map((r) => r[key]).filter(Number.isFinite); return values.length ? values.reduce((a,b)=>a+b,0)/values.length : null; };
  return { schema_version:"1.0", status:"SYNTHETIC_PROVISIONAL_ENGINEERING_ONLY", independently_verified:false,
    qualifies_95_percent_gate:false, labels_visible_to_retrieval:false, label_provenance:benchmark.label_provenance,
    benchmark_sha256, source_fixture_sha256:policies_sha256, retrieval_configuration:CONFIG, configuration_sha256,
    dev_query_count:benchmark.dev.length, held_out_query_count:rows.length, metrics:{ recall_at_1:avg("recall_at_1"), recall_at_5:avg("recall_at_5"), precision_at_5:avg("precision_at_5"), mrr:avg("reciprocal_rank"), citation_validity:rows.every((r)=>r.citations_valid), version_isolation:rows.every((r)=>r.version_isolation), evidence_gap_correct_count:rows.filter((r)=>r.evidence_gap_correct===true).length, ambiguity_correct_count:rows.filter((r)=>r.ambiguity_correct===true).length, status_match_count:rows.filter((r)=>r.expected_status===r.observed_status).length, failure_count:rows.filter((r)=>r.failure).length }, rows,
    note:"Synthetic hand-authored labels and small fixture only; no insurer wording or independent annotation. Numerical values are engineering diagnostics, not accuracy or coverage evidence." };
}
if (require.main === module) {
  try { const report=evaluate(); const output=process.argv[2]||path.join(__dirname,"../work/phase5b-provisional-benchmark.json"); fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true,mode:0o700}); fs.writeFileSync(output,JSON.stringify(report,null,2)+"\n",{flag:"wx",mode:0o600}); console.log(`Synthetic provisional benchmark: ${report.held_out_query_count} held-out fixture queries; recall@5=${report.metrics.recall_at_5}; independent=false.`); }
  catch(error){ console.error(error.message); process.exitCode=1; }
}
module.exports={ BENCHMARK_SHA256, CONFIG, evaluate, loadInputs };
