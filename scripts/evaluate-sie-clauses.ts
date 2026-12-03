// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Source-linked rule-contract retrieval benchmark. Labels are local and never
// sent; candidate text is the same bounded text used by production retrieval.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createSIEProvider } = require("../src/sie-provider");
const { PROFILE, PROFILES, evaluatePolicyRules } = require("../src/policy-rules");
const { buildPolicyClausePool } = require("../src/policy-clause-retrieval");
const financial = require("../data/policies/financial-rules-legacy.json");
const manifest = require("../data/policies/manifest.json");

const root = path.resolve(__dirname, "../data/evals/insurance-intelligence");
const outFile = path.join(root, "sie-clause-results.json");
const onlyDev = process.argv.includes("--dev-only");
const onlyHeldout = process.argv.includes("--heldout-only");
const splits = onlyDev ? ["dev"] : onlyHeldout ? ["heldout"] : ["dev", "heldout"];
const ruleIds = new Set(financial.rules.map((rule) => rule.id));

function claimFor(uin) {
  return {
    confirmed: {
      uin, patient_name: "Synthetic Patient", insured_person_name: "Synthetic Patient",
      policy_start_date: "2026-01-01", policy_end_date: "2026-12-31",
      admission_date: "2026-11-20", discharge_date: "2026-11-24",
    },
    documents: [{ id: "synthetic-schedule", kind: "policy_schedule", text_content: `UIN ${uin}` }],
  };
}

function checkDataset(dataset, split) {
  if (dataset.split !== split || dataset.synthetic_only !== true || !Array.isArray(dataset.cases))
    throw new Error(`${split} clause dataset has invalid split or synthetic-only declaration`);
  if (dataset.source_uin !== financial.uin || dataset.source_sha256 !== financial.source_sha256)
    throw new Error(`${split} clause dataset source identity mismatch`);
  const ids = new Set();
  for (const item of dataset.cases) {
    if (!item.id || ids.has(item.id) || !item.query || !Array.isArray(item.expected_rule_ids) || !item.expected_rule_ids.length)
      throw new Error(`${split} clause dataset case is incomplete or duplicated`);
    ids.add(item.id);
    if (item.expected_rule_ids.length !== 1 || item.expected_rule_ids.some((id) => !ruleIds.has(id)))
      throw new Error(`${item.id}: exactly one known source-linked gold rule id is required`);
    if (!item.clause || !Array.isArray(item.printed_pages) || !item.printed_pages.length)
      throw new Error(`${item.id}: source clause citation is required`);
    const citedRule = financial.rules.find((rule) => rule.id === item.expected_rule_ids[0]);
    if (JSON.stringify(item.printed_pages) !== JSON.stringify(citedRule.printed_pages))
      throw new Error(`${item.id}: printed pages mismatch the pinned official source contract`);
  }
  if (split === "heldout") {
    const counts = new Map();
    for (const item of dataset.cases)
      for (const id of item.expected_rule_ids) counts.set(id, (counts.get(id) || 0) + 1);
    if (dataset.cases.length < 30 || financial.rules.some((rule) => counts.get(rule.id) !== 4))
      throw new Error("Held-out clause set must contain 30+ queries and exactly four labels per rule contract");
  }
}

function tokens(text) {
  const stop = new Set(["the", "and", "for", "with", "from", "this", "that", "what", "which", "does", "can", "how", "are", "should", "will", "has", "have", "under", "after", "before", "into", "about", "policy"]);
  return new Set(String(text).toLocaleLowerCase("en-IN").normalize("NFKC")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(/\s+/).filter((word) => word.length > 2 && !stop.has(word)));
}
function lexicalTop5(query, pool) {
  const q = tokens(query);
  return pool.map((item, index) => {
    const c = tokens(item.candidate_text);
    let overlap = 0;
    for (const token of q) if (c.has(token)) overlap++;
    return { rule_id: item.rule_id, score: overlap, index };
  }).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 5);
}
function metrics(rows, key) {
  let hits = 0, total = 0, top1 = 0, reciprocal = 0;
  for (const row of rows) {
    const gold = new Set(row.expected_rule_ids);
    const ranked = row[key] || [];
    const relevant = ranked.map((item) => item.rule_id).filter((id) => gold.has(id));
    hits += new Set(relevant).size;
    total += gold.size;
    if (ranked[0] && gold.has(ranked[0].rule_id)) top1++;
    const first = ranked.findIndex((item) => gold.has(item.rule_id));
    if (first >= 0) reciprocal += 1 / (first + 1);
  }
  return {
    relevant_hits: hits,
    relevant_total: total,
    recall_at_5: total ? hits / total : null,
    top1_correct: top1,
    queries: rows.length,
    top1_accuracy: rows.length ? top1 / rows.length : null,
    mean_reciprocal_rank: rows.length ? reciprocal / rows.length : null,
  };
}

async function main() {
  const sie = createSIEProvider({ env: process.env });
  const status = await sie.status();
  if (!status.ready || status.mode !== "hosted-sie")
    throw new Error("A reachable hosted SIE configuration is required; no local model fallback is allowed.");
  const exactChecks = evaluatePolicyRules(claimFor(PROFILE.uin));
  const selected = exactChecks[0].resolution.selected_profile;
  const pool = buildPolicyClausePool(exactChecks, selected);
  if (pool.length !== 11 || pool.filter((item) => item.candidate_kind === "non_executable_financial_rule_contract").length !== 9)
    throw new Error("Production clause candidate pool must contain two reviewed comparisons and nine legacy rule contracts");
  for (const unsupported of PROFILES.filter((profile) => profile.uin !== PROFILE.uin)) {
    const checks = evaluatePolicyRules(claimFor(unsupported.uin));
    const unsupportedProfile = checks[0].resolution.selected_profile;
    if (buildPolicyClausePool(checks, unsupportedProfile).some((item) => item.candidate_kind === "non_executable_financial_rule_contract"))
      throw new Error(`Legacy clause candidates leaked to unsupported UIN ${unsupported.uin}`);
  }
  const result = {
    generated_at: new Date().toISOString(),
    verification_date: new Date().toISOString().slice(0, 10),
    synthetic_only: true,
    policy_coverage_or_admissibility: "not evaluated",
    measurement: "Recall of source-linked rule-contract IDs in the production-style candidate pool; candidate text is paraphrased title/scope plus official clause citation, not full policy wording or an applicability decision.",
    source: { uin: financial.uin, version: financial.policy_version, url: financial.source_url, sha256: financial.source_sha256, checked_on: financial.source_checked_on },
    models: sie.models,
    candidate_pool: pool.map(({ rule_id, candidate_kind, evidence_refs }) => ({ rule_id, candidate_kind, evidence_refs })),
    candidate_count: pool.length,
    labels_sent_to_model: false,
    unsupported_uins_leakage_checks: PROFILES.length - 1,
    splits: {},
    totals: {},
  };
  const digestInputs = [];
  for (const split of splits) {
    const file = path.join(root, `clause-${split}.json`);
    const bytes = fs.readFileSync(file);
    const dataset = JSON.parse(bytes.toString("utf8"));
    checkDataset(dataset, split);
    const datasetSha = crypto.createHash("sha256").update(bytes).digest("hex");
    digestInputs.push(datasetSha);
    const rows = [];
    result.splits[split] = { dataset_sha256: datasetSha, cases: rows };
    for (const item of dataset.cases) {
      const row = {
        id: item.id, query: item.query, expected_rule_ids: item.expected_rule_ids,
        source_clause: item.clause, printed_pages: item.printed_pages,
        lexical_top5: lexicalTop5(item.query, pool),
        sie_dense_top5: [], sie_rerank_top5: [], latency_ms: null, usage: null, error: null,
      };
      try {
        const started = Date.now();
        const output = await sie.embedAndRank(item.query, pool.map((candidate) => candidate.candidate_text));
        row.latency_ms = output.latency_ms ?? Date.now() - started;
        row.usage = output.usage || null;
        row.sie_dense_top5 = [...(output.candidates || [])]
          .sort((a, b) => b.score - a.score)
          .slice(0, 5)
          .map((entry) => ({ rule_id: pool[Number(entry.id)]?.rule_id || null, raw_score: entry.score }));
        row.sie_rerank_top5 = [...(output.scores || [])]
          .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
          .slice(0, 5)
          .map((entry) => ({ rule_id: pool[Number(entry.itemId)]?.rule_id || null, rank: entry.rank ?? null, raw_score: entry.score ?? null }));
      } catch (error) { row.error = String(error.message || error).slice(0, 240); }
      rows.push(row);
      console.log(`${split} ${item.id}: ${row.error ? "failed" : `top5=${row.sie_rerank_top5.map((x) => x.rule_id).join(",")}`}`);
    }
    result.splits[split].metrics = {
      lexical: metrics(rows, "lexical_top5"),
      sie_dense: metrics(rows, "sie_dense_top5"),
      sie_reranker: metrics(rows, "sie_rerank_top5"),
    };
  }
  const rows = Object.values(result.splits).flatMap((split) => split.cases);
  const latency = rows.map((row) => row.latency_ms).filter(Number.isFinite).sort((a,b)=>a-b);
  const credits = rows.flatMap((row) => Object.values(row.usage || {}).map((phase) => phase?.credits_debited).filter((v) => v != null));
  result.totals = {
    queries: rows.length,
    failures: rows.filter((row) => row.error).length,
    latency_ms: { n: latency.length, median: latency.length ? latency[Math.floor((latency.length - 1) / 2)] : null, p95: latency.length ? latency[Math.ceil(latency.length * .95) - 1] : null },
    reported_credits_debited: credits.length ? credits.reduce((sum, v) => sum + Number(v), 0).toFixed(6) : null,
    heldout_recall_at_5: result.splits.heldout?.metrics.sie_reranker.recall_at_5 ?? null,
    target_recall_at_5: 0.95,
    heldout_recall_gate: result.splits.heldout?.metrics.sie_reranker.recall_at_5 >= 0.95 ? "MET" : "NOT_MET",
  };
  result.dataset_sha256 = digestInputs;
  result.exit_status = result.totals.failures ? "partial_with_errors" : "complete";
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + "\n");
  console.log(`Hosted SIE clause benchmark ${result.exit_status}; heldout recall@5=${result.totals.heldout_recall_at_5}; gate=${result.totals.heldout_recall_gate}; output=${outFile}`);
  if (result.totals.failures) process.exitCode = 1;
}
main().catch((error) => { console.error(`Hosted SIE clause benchmark failed: ${String(error.message || error).slice(0, 240)}`); process.exitCode = 1; });
