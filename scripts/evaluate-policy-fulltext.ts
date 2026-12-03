// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const {
  ingestPolicy, retrieveClauses, exactVersion, policyIntegrityValid, sha256,
} = require("../src/policy-fulltext");

const fixturePath = path.join(__dirname, "../data/evals/phase5b/synthetic-fulltext-fixture.json");
const csvEscape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;

function loadFixture(file = fixturePath) {
  const fixture = JSON.parse(fs.readFileSync(file, "utf8"));
  if (fixture.fixture_status !== "synthetic_engineering_only" || !Array.isArray(fixture.policies) || !Array.isArray(fixture.queries))
    throw new Error("Only the versioned synthetic engineering fixture is accepted");
  const policies = fixture.policies.map((p) => ingestPolicy({ ...p, text: p.pages.map((page) => page.text).join("\n") }));
  return { fixture, policies, fixture_sha256: sha256(fs.readFileSync(file, "utf8")) };
}

function selectedPolicy(policy) {
  return {
    insurer: policy.insurer, policy_name: policy.policy_name, uin: policy.uin,
    version: policy.version, document_hash: policy.document_hash, source_url: policy.source_url,
  };
}

function verifyCitation(candidate, policy) {
  if (!exactVersion(policy, candidate.source) || candidate.source.document_hash !== policy.document_hash)
    throw new Error("Candidate source identity does not match the selected policy");
  if (!policyIntegrityValid(policy)) throw new Error("Policy page text failed source hash validation");
  const page = policy.pages.find((p) => p.page_number === candidate.source.page_number);
  if (!page || page.text.slice(candidate.source.start_offset, candidate.source.end_offset) !== candidate.passage)
    throw new Error("Candidate passage offsets do not resolve to exact source page text");
  if (!policy.chunks.some((c) => c.page_number === candidate.source.page_number &&
      c.clause_id === candidate.source.clause_id && c.text === candidate.passage))
    throw new Error("Candidate clause identifier does not resolve to the selected source version");
  return true;
}

function evaluateFixture(fixtureInput) {
  const fixture = fixtureInput || loadFixture().fixture;
  if (fixture.fixture_status !== "synthetic_engineering_only") throw new Error("Fixture labels are not qualified evaluation labels");
  const policies = fixture.policies.map((p) => ingestPolicy({ ...p, text: p.pages.map((page) => page.text).join("\n") }));
  let eligible = 0, hits = 0, citationCount = 0, citationFailures = 0;
  const rows = fixture.queries.map((item) => {
    const policy = policies.find((p) => p.version === item.version) || policies[0];
    const selected = selectedPolicy(policy);
    if (item.version !== policy.version) selected.version = item.version;
    const result = retrieveClauses(policies, selected, item.query, { limit: 5 });
    let citationsValid = true;
    for (const candidate of result.candidates) {
      citationCount++;
      try { verifyCitation(candidate, policy); }
      catch { citationFailures++; citationsValid = false; }
    }
    const relevant = item.relevant_clause_ids.length > 0;
    const hit = relevant && result.candidates.some((candidate) => item.relevant_clause_ids.includes(candidate.source.clause_id));
    if (relevant) { eligible++; if (hit) hits++; }
    return {
      id: item.id, version: item.version, query: item.query,
      expected_status: item.expected_status, observed_status: result.status,
      expected_clause_ids: item.relevant_clause_ids,
      returned_clause_ids: result.candidates.map((c) => c.source.clause_id),
      top5_hit: relevant ? hit : null,
      evidence_gap: result.status === "evidence_gap",
      ambiguous: result.status === "ambiguous",
      citations_valid: citationsValid,
      reason: result.reason || null,
      candidates: result.candidates,
    };
  });
  const statusMatches = rows.filter((r) => r.expected_status === r.observed_status).length;
  return {
    schema_version: "1.0",
    status: "ENGINEERING_FIXTURE_ONLY_NOT_INDEPENDENTLY_VALIDATED",
    metric_name: "synthetic_fixture_clause_recall_at_5",
    synthetic_only: true,
    label_provenance: "Hand-authored synthetic fixture targets; not insurer wording, expert labels, or independent annotation.",
    independently_validated: false,
    qualifies_95_percent_gate: false,
    fixture_sha256: loadFixture().fixture_sha256,
    query_count: rows.length,
    labeled_retrieval_query_count: eligible,
    fixture_hits_at_5: hits,
    fixture_recall_at_5: eligible ? hits / eligible : null,
    expected_status_match_count: statusMatches,
    evidence_gap_count: rows.filter((r) => r.evidence_gap).length,
    ambiguous_count: rows.filter((r) => r.ambiguous).length,
    citation_count: citationCount,
    citation_failures: citationFailures,
    citations_all_resolve: citationFailures === 0,
    coverage_decision: null,
    payable_amount: null,
    queries: rows,
  };
}

function toCsv(report) {
  const header = ["id","version","query","expected_status","observed_status","expected_clause_ids","returned_clause_ids","top5_hit","evidence_gap","ambiguous","citations_valid","reason"];
  return [header.join(","), ...report.queries.map((r) => [r.id,r.version,r.query,r.expected_status,r.observed_status,
    r.expected_clause_ids.join("|"),r.returned_clause_ids.join("|"),r.top5_hit,r.evidence_gap,r.ambiguous,r.citations_valid,r.reason].map(csvEscape).join(","))].join("\n") + "\n";
}

function toMarkdown(report) {
  const rows = report.queries.map((r) => `| ${r.id} | ${r.version} | ${r.observed_status} | ${r.top5_hit ?? "n/a"} | ${r.citations_valid} |`).join("\n");
  return `# Synthetic full-text policy retrieval fixture\n\n**Status:** ${report.status}\n\n- Queries: ${report.query_count}; labeled retrieval cases: ${report.labeled_retrieval_query_count}\n- Fixture recall@5: ${report.fixture_hits_at_5}/${report.labeled_retrieval_query_count} (${report.fixture_recall_at_5 == null ? "n/a" : `${(report.fixture_recall_at_5 * 100).toFixed(1)}%`})\n- Expected status matches: ${report.expected_status_match_count}/${report.query_count}\n- Evidence gaps: ${report.evidence_gap_count}; ambiguous results: ${report.ambiguous_count}\n- Cited passages resolved: ${report.citation_count - report.citation_failures}/${report.citation_count}\n- Independent validation: ${report.independently_validated}; qualified 95% gate: ${report.qualifies_95_percent_gate}\n\n| Query | Version | Observed status | Top-5 hit | Citations resolve |\n|---|---|---|---:|---|\n${rows}\n\nThis is a deterministic test over invented fixture clauses and hand-authored expected IDs. It is **not** policy wording, an expert-annotated benchmark, an accuracy claim, or evidence for a coverage/payable decision. The independent >=95% recall gate remains blocked until licensed, exact-version source documents and qualified, independently reviewed held-out labels are available.\n`;
}

function writeReports(outputDir, report) {
  const resolved = path.resolve(outputDir);
  fs.mkdirSync(resolved, { recursive: false, mode: 0o700 });
  const outputs = {
    "results.json": JSON.stringify(report, null, 2) + "\n",
    "results.csv": toCsv(report),
    "report.md": toMarkdown(report),
  };
  for (const name of Object.keys(outputs)) {
    const file = path.join(resolved, name);
    fs.writeFileSync(file, outputs[name], { flag: "wx", mode: 0o600 });
  }
}

if (require.main === module) {
  try {
    const outputDir = process.argv[2] || path.join(__dirname, "../work/phase5b-retrieval");
    const report = evaluateFixture();
    writeReports(outputDir, report);
    console.log(`Synthetic fixture retrieval: ${report.fixture_hits_at_5}/${report.labeled_retrieval_query_count} at top five; ${report.expected_status_match_count}/${report.query_count} expected statuses; independent validation=false.`);
    console.log(`Reports written under ${path.resolve(outputDir)}; no coverage or payable decisions.`);
  } catch (error) { console.error(String(error.message || error)); process.exitCode = 1; }
}

module.exports = { evaluateFixture, loadFixture, toCsv, toMarkdown, verifyCitation, writeReports };
