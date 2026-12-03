// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Actual hosted SIE benchmark. Labels stay local; only synthetic query phrases
// and the versioned public terminology candidates are sent to the model API.
const fs = require("node:fs");
const path = require("node:path");
const { createSIEProvider } = require("../src/sie-provider");
const { normalizeExpensePhrase, getExpenseCandidates } = require("../src/workflow-evaluator");
const catalog = require("../data/expense-catalog/catalog.json");

const root = path.resolve(__dirname, "../data/evals/insurance-intelligence");
const outFile = path.join(root, "sie-expense-results.json");
const onlyDev = process.argv.includes("--dev-only");
const onlyHeldout = process.argv.includes("--heldout-only");
const splits = onlyDev ? ["dev"] : onlyHeldout ? ["heldout"] : ["dev", "heldout"];
const categoryByAlias = new Map();
for (const category of catalog.categories) {
  for (const alias of [category.label, ...category.aliases]) {
    const key = normalizeExpensePhrase(alias).normalized_text;
    if (key && !categoryByAlias.has(key)) categoryByAlias.set(key, category.id);
  }
}
const candidates = catalog.categories.map((c) =>
  `${c.id}. ${c.label}. Common billing wording: ${c.aliases.join(", ")}. ${c.source_note}`);

function rankedSIE(scores, topK = 5) {
  return [...(scores || [])]
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
    .slice(0, topK)
    .map((row) => ({
      category: Number.isInteger(Number(row.itemId)) ? catalog.categories[Number(row.itemId)]?.id || null : null,
      rank: row.rank ?? null,
      raw_score: row.score ?? null,
    }));
}
function metrics(rows, key) {
  const applicable = rows.filter((row) => row[key] !== null && row[key] !== undefined);
  const correct = applicable.filter((row) => row[key] === row.expected).length;
  return {
    correct,
    evaluated: rows.length,
    covered: applicable.length,
    accuracy: rows.length ? correct / rows.length : null,
    coverage: rows.length ? applicable.length / rows.length : null,
  };
}
function hitAt(rows, key, k) {
  const eligible = rows.filter((row) => Array.isArray(row[key]));
  const hits = eligible.filter((row) => row[key].slice(0, k).some((item) => item.category === row.expected)).length;
  return { hits, evaluated: rows.length, recall: rows.length ? hits / rows.length : null };
}
function save(result) { fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + "\n"); }

async function main() {
  const sie = createSIEProvider({ env: process.env });
  const status = await sie.status();
  if (!status.ready || !status.mode.includes("hosted"))
    throw new Error("A reachable hosted SIE configuration is required; no local model fallback is allowed.");
  const result = onlyHeldout && fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : {
    generated_at: new Date().toISOString(),
    verification_date: new Date().toISOString().slice(0, 10),
    synthetic_only: true,
    policy_coverage_or_admissibility: "not evaluated",
    annotation_policy: "Labels are terminology categories only and were not included in inference inputs.",
    service: status.mode,
    models: sie.models,
    catalog_version: catalog.version,
    splits: {},
    totals: {},
  };
  save(result);

  for (const split of splits) {
    const file = path.join(root, `expense-${split}.json`);
    const dataset = JSON.parse(fs.readFileSync(file, "utf8"));
    const rows = [];
    result.splits[split] = { dataset_sha256: require("node:crypto").createHash("sha256").update(fs.readFileSync(file)).digest("hex"), cases: rows };
    for (const item of dataset.cases) {
      const normalized = normalizeExpensePhrase(item.query);
      const lexical = getExpenseCandidates(item.query, 5).map((candidate) => ({ category: candidate.category }));
      const row = {
        id: item.id,
        query: item.query,
        expected: item.expected,
        exact_alias: categoryByAlias.get(normalized.normalized_text) || null,
        lexical_top1: lexical[0]?.category || null,
        lexical_top5: lexical,
        sie_dense_top1: null,
        sie_dense_top5: null,
        sie_rerank_top1: null,
        sie_rerank_top5: null,
        latency_ms: null,
        usage: null,
        error: null,
      };
      try {
        const started = Date.now();
        const output = await sie.embedAndRank(item.query, candidates);
        const dense = [...(output.candidates || [])].sort((a, b) => b.score - a.score);
        const denseTop = dense.slice(0, 5).map((entry) => ({
          category: catalog.categories[Number(entry.id)]?.id || null,
          raw_score: entry.score,
        }));
        const reranked = rankedSIE(output.scores, 5);
        row.sie_dense_top1 = denseTop[0]?.category || null;
        row.sie_dense_top5 = denseTop;
        row.sie_rerank_top1 = reranked[0]?.category || null;
        row.sie_rerank_top5 = reranked;
        row.latency_ms = output.latency_ms ?? Date.now() - started;
        row.usage = output.usage || null;
      } catch (error) {
        row.error = String(error.message || error).slice(0, 240);
      }
      rows.push(row);
      save(result);
      console.log(`${split} ${item.id}: ${row.error ? "failed" : `rerank=${row.sie_rerank_top1 || "unavailable"} ${row.latency_ms}ms`}`);
    }
    result.splits[split].metrics = {
      exact_alias_accuracy: metrics(rows, "exact_alias"),
      lexical_top1_accuracy: metrics(rows, "lexical_top1"),
      lexical_recall_at_5: hitAt(rows, "lexical_top5", 5),
      sie_dense_top1_accuracy: metrics(rows, "sie_dense_top1"),
      sie_dense_recall_at_5: hitAt(rows, "sie_dense_top5", 5),
      sie_rerank_top1_accuracy: metrics(rows, "sie_rerank_top1"),
      sie_rerank_recall_at_5: hitAt(rows, "sie_rerank_top5", 5),
      exact_override_hybrid_accuracy: metrics(rows.map((row) => ({
        ...row,
        hybrid: row.exact_alias || row.sie_rerank_top1,
      })), "hybrid"),
      ranker_disagreement_count: rows.filter((row) =>
        row.sie_dense_top1 && row.sie_rerank_top1 && row.sie_dense_top1 !== row.sie_rerank_top1).length,
    };
    save(result);
  }
  const allRows = Object.values(result.splits).flatMap((split) => split.cases || []);
  const latencies = allRows.map((row) => row.latency_ms).filter(Number.isFinite).sort((a, b) => a - b);
  const creditsDebited = allRows.flatMap((row) => Object.values(row.usage || {})
    .map((phase) => phase?.credits_debited).filter((value) => value != null));
  result.totals.requests = allRows.filter((row) => row.latency_ms != null && !row.error).length;
  result.totals.failures = allRows.filter((row) => Boolean(row.error)).length;
  result.totals.latency_summary_ms = {
    n: latencies.length,
    median: latencies.length ? latencies[Math.floor((latencies.length - 1) / 2)] : null,
    p95: latencies.length ? latencies[Math.max(0, Math.ceil(latencies.length * .95) - 1)] : null,
  };
  result.totals.reported_credits_debited = creditsDebited.length
    ? creditsDebited.reduce((sum, value) => sum + Number(value), 0).toFixed(6)
    : null;
  result.totals.credits_metadata_missing = !creditsDebited.length;
  result.exit_status = result.totals.failures === 0 ? "complete" : "partial_with_errors";
  save(result);
  console.log(`Hosted SIE expense benchmark ${result.exit_status}; results: ${outFile}`);
  if (result.totals.failures) process.exitCode = 1;
}
main().catch((error) => {
  console.error(`Hosted SIE benchmark could not run: ${String(error.message || error).slice(0, 240)}`);
  process.exitCode = 1;
});
