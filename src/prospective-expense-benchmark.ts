// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

// Phase 4C: prospective, split-separated expense benchmarking.
// Never use score/annotation inputs to select, tune, retrieve or infer.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("../data/expense-catalog/catalog.json");
const { normalizeExpensePhrase, getExpenseCandidates } = require("./workflow-evaluator");
const { selectExpenseTerm } = require("./expense-selection");

const historicalDev = require("../data/evals/insurance-intelligence/expense-dev.json");
const historicalHeldout = require("../data/evals/insurance-intelligence/expense-heldout.json");
const lockfile = require("../package-lock.json");
const minimumCases = 42;
const known = new Set(catalog.categories.map((c) => c.id));
const historicalQueries = new Set([...historicalDev.cases, ...historicalHeldout.cases]
  .map((c) => normalizeExpensePhrase(c.query).normalized_text));
const candidateTexts = catalog.categories.map((c) =>
  `${c.id}. ${c.label}. Common billing wording: ${c.aliases.join(", ")}. ${c.source_note}`);
const inferenceConfig = {
  protocol: "SIE_EMBEDDING_COSINE_TOP5_THEN_RERANK_V1",
  embedding_shortlist_size: 5,
  ranking_tie_break: "provider_order",
  prompt_template: null,
  retrieval_corpus: "expense-catalog/catalog.json",
};
const sieSdkVersion = lockfile.packages?.["node_modules/@superlinked/sie-sdk"]?.version || null;
const pipelineFiles = [
  "src/expense-selection.js", "src/workflow-evaluator.js",
  "src/sie-provider.js", "scripts/prospective-expense-eval.js",
  "src/prospective-expense-benchmark.js", "src/reviewer-assignments.js",
  "scripts/reviewer-assignments.js", "data/expense-catalog/catalog.json", "package-lock.json"
];
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const canonical = (obj) => JSON.stringify(obj);
function assertObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error(`${label} must be a JSON object`);
}
function manifestQuery(value) {
  return normalizeExpensePhrase(value).normalized_text;
}
function fingerprints(root = PROJECT_ROOT) {
  return Object.fromEntries(pipelineFiles.map((name) =>
    [name, sha(fs.readFileSync(path.join(root, name)))]));
}
function assertUnlabeledManifest(manifest, { minCases = minimumCases } = {}) {
  assertObject(manifest, "Unlabeled manifest");
  if (manifest.schema_version !== "1.0" || manifest.synthetic_only !== true ||
      manifest.purpose !== "prospective_expense_terminology" || manifest.split !== "new_blind" ||
      !Array.isArray(manifest.cases) || manifest.cases.length < minCases)
    throw Error(`New blind synthetic expense manifest needs at least ${minCases} cases and the exact protocol fields`);
  const permittedTop = new Set(["schema_version","synthetic_only","purpose","split","cases"]);
  const permittedCase = new Set(["id","query"]);
  if (Object.keys(manifest).some((k) => !permittedTop.has(k)))
    throw Error("Unlabeled manifest may not include extra fields or annotation data");
  const seenIds = new Set(), seenQueries = new Set();
  for (const c of manifest.cases) {
    assertObject(c, "Query");
    if (Object.keys(c).some((k) => !permittedCase.has(k)) ||
        typeof c.id !== "string" || !/^[A-Za-z0-9_-]{3,64}$/.test(c.id) ||
        typeof c.query !== "string" || c.query.length > 300)
      throw Error("Each case must contain only a short opaque ID and query string");
    const query = manifestQuery(c.query);
    if (query.length < 4 || seenIds.has(c.id) || seenQueries.has(query) ||
        historicalQueries.has(query))
      throw Error("Duplicate, empty, or previously exposed benchmark query detected");
    seenIds.add(c.id);
    seenQueries.add(query);
  }
  return true;
}
function freezeManifest(manifest, { minCases = minimumCases, root = PROJECT_ROOT, annotations,
  models = {embedding:"BAAI/bge-m3",reranker:"Qwen/Qwen3-Reranker-0.6B"} } = {}) {
  assertUnlabeledManifest(manifest, { minCases });
  const snapshot = JSON.parse(JSON.stringify(manifest));
  const code = fingerprints(root);
  const frozen = {
    schema_version: "1.0",
    protocol: "PROSPECTIVE_EXPENSE_TERMINOLOGY_NO_GOLD_IN_INFERENCE",
    manifest: snapshot,
    manifest_sha256: sha(canonical(snapshot)),
    source_files_sha256: code,
    catalog_version: catalog.version,
    model_ids: { embedding: models.embedding, reranker: models.reranker },
    inference_config: { ...inferenceConfig },
    inference_config_sha256: sha(canonical(inferenceConfig)),
    provider: "superlinked-sie-hosted",
    endpoint_origin: "https://api.superlinked.com",
    sdk_version: sieSdkVersion,
    candidate_count: candidateTexts.length,
    candidates_sha256: sha(canonical(candidateTexts)),
    gold_labels_present: false,
    no_insurer_coverage_or_payable: true,
    committed_annotations_sha256: null,
  };
  // Gold is checked and committed before inference, but never copied into
  // the frozen manifest, SIE query payload or predictions file.
  if (!annotations) throw Error("Independent gold annotations must be committed before freezing and inference");
  verifyAnnotations(annotations, frozen);
  frozen.committed_annotations_sha256 = sha(canonical(annotations));
  return frozen;
}
function verifyFreeze(frozen, { minCases = minimumCases, root = PROJECT_ROOT } = {}) {
  assertObject(frozen, "Frozen manifest");
  if (frozen.protocol !== "PROSPECTIVE_EXPENSE_TERMINOLOGY_NO_GOLD_IN_INFERENCE" ||
      frozen.gold_labels_present !== false ||
      frozen.no_insurer_coverage_or_payable !== true ||
      !/^[0-9a-f]{64}$/.test(frozen.committed_annotations_sha256 || "") ||
      frozen.manifest_sha256 !== sha(canonical(frozen.manifest)) ||
      frozen.candidates_sha256 !== sha(canonical(candidateTexts)) ||
      frozen.candidate_count !== candidateTexts.length ||
      canonical(frozen.inference_config) !== canonical(inferenceConfig) ||
      frozen.inference_config_sha256 !== sha(canonical(inferenceConfig)) ||
      frozen.provider !== "superlinked-sie-hosted" || frozen.endpoint_origin !== "https://api.superlinked.com" ||
      frozen.sdk_version !== sieSdkVersion || !sieSdkVersion ||
      frozen.catalog_version !== catalog.version ||
      !/^[A-Za-z0-9][A-Za-z0-9./_-]{2,120}$/.test(frozen.model_ids?.embedding || "") ||
      !/^[A-Za-z0-9][A-Za-z0-9./_-]{2,120}$/.test(frozen.model_ids?.reranker || "") ||
      canonical(frozen.source_files_sha256) !== canonical(fingerprints(root)))
    throw Error("Prospective manifest, candidate catalog, or implementation was modified after freeze");
  assertUnlabeledManifest(frozen.manifest, { minCases });
  return true;
}
function asRanking(rows, type) {
  if (!Array.isArray(rows)) return [];
  const mapped = rows.map((row) => ({
    category: catalog.categories[Number(type === "dense" ? row.id : row.itemId)]?.id || null,
    raw_score: row.score ?? null,
    rank: row.rank ?? null
  }));
  if (type === "rerank") mapped.sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  else mapped.sort((a, b) => (b.raw_score ?? -Infinity) - (a.raw_score ?? -Infinity));
  return mapped.filter((entry) => known.has(entry.category));
}
async function runInference(frozen, provider, options = {}) {
  verifyFreeze(frozen, options);
  if (!provider || typeof provider.embedAndRank !== "function")
    throw Error("A hosted SIE ranking provider is required");
  if (provider.endpointOrigin && provider.endpointOrigin !== frozen.endpoint_origin)
    throw Error("Inference endpoint differs from the pre-registered hosted SIE endpoint");
  if (provider.models?.embedding !== frozen.model_ids.embedding ||
      provider.models?.reranker !== frozen.model_ids.reranker)
    throw Error("Inference model IDs differ from pre-registered model identity");
  const rows = [];
  for (const c of frozen.manifest.cases) {
    // Critically: no annotations, gold files or expected values are loaded here.
    const normalized = normalizeExpensePhrase(c.query);
    const lexical = getExpenseCandidates(c.query, 5).map((x) => x.category);
    let dense = [], rerank = [], error = null, usage = null, providerLatency = null;
    const started = Date.now();
    let reportedModels = null;
    try {
      const result = await provider.embedAndRank(c.query, candidateTexts);
      if (Array.isArray(result.models) && canonical(result.models) !== canonical([frozen.model_ids.embedding, frozen.model_ids.reranker]))
        throw Error("SIE returned model IDs that differ from the frozen request");
      reportedModels = Array.isArray(result.models) ? [...result.models] : null;
      dense = asRanking(result.candidates, "dense");
      rerank = asRanking(result.scores, "rerank");
      usage = result.usage ?? null;
      providerLatency = Number.isFinite(result.latency_ms) ? result.latency_ms : null;
    } catch (e) {
      error = String(e?.message || e).slice(0, 150);
    }
    const measuredLatency = Date.now() - started;
    const selection = selectExpenseTerm(c.query, {
      rankedDense: dense, rankedRerank: rerank,
    });
    rows.push({
      id: c.id,
      original_query: c.query,
      lexical_top5: lexical,
      dense_top5: dense.slice(0, 5),
      rerank_top5: rerank.slice(0, 5),
      exact_alias: normalized.normalized_category,
      selected_category: selection.suggested_category,
      selection_status: selection.status,
      selection_reason: selection.evidence_kind,
      latency_ms: measuredLatency,
      provider_latency_ms: providerLatency,
      usage,
      reported_models: reportedModels,
      served_by: usage ? {
        embedding: usage.embedding?.served_by ?? null,
        reranker: usage.reranker?.served_by ?? null,
      } : null,
      insurer_payable_paise: null,
      insurance_coverage_decision: null,
      error,
    });
  }
  return {
    protocol: "UNLABELED_INFERENCE_OUTPUT",
    model_ids: frozen.model_ids,
    frozen_manifest_sha256: frozen.manifest_sha256,
    candidates_sha256: frozen.candidates_sha256,
    source_files_sha256: frozen.source_files_sha256,
    labels_loaded_during_inference: false,
    queries: rows,
  };
}
function verifyAnnotations(annotations, frozen) {
  assertObject(annotations, "Separate annotation document");
  if (annotations.schema_version !== "1.0" ||
      !["EXTERNAL_DUAL_REVIEW_TERMINOLOGY", "INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY"].includes(annotations.protocol) ||
      annotations.frozen_manifest_sha256 !== frozen.manifest_sha256 ||
      annotations.synthetic_only !== true ||
      !Array.isArray(annotations.annotations) ||
      annotations.annotations.length !== frozen.manifest.cases.length)
    throw Error("Prospective labels must be a separate complete, committed annotation document");
  const annotated = new Map();
  const names = ["reviewer_a", "reviewer_b"];
  const ids = new Set(frozen.manifest.cases.map((x) => x.id));
  for (const a of annotations.annotations) {
    assertObject(a, "Annotation");
    if (!ids.has(a.id) || annotated.has(a.id)) throw Error("Missing, duplicate or unknown annotation case ID");
    if (!known.has(a.final_category) ||
        !names.every((field) => a[field] && typeof a[field].reviewer_id === "string" &&
          a[field].reviewer_id.length >= 3 && known.has(a[field].category)) ||
        a.reviewer_a.reviewer_id === a.reviewer_b.reviewer_id)
      throw Error("Each category requires two distinct self-declared label reviewers");
    if (a.reviewer_a.category !== a.reviewer_b.category) {
      if (!a.adjudication ||
          typeof a.adjudication.reviewer_id !== "string" ||
          a.adjudication.reviewer_id.length < 3 ||
          [a.reviewer_a.reviewer_id, a.reviewer_b.reviewer_id].includes(a.adjudication.reviewer_id) ||
          a.adjudication.category !== a.final_category)
        throw Error("Reviewer disagreement requires a third distinct adjudicator");
    } else if (a.final_category !== a.reviewer_a.category) {
      throw Error("Agreed reviewer category must be the final category");
    }
    annotated.set(a.id, a.final_category);
  }
  return annotated;
}
function scoreInference(frozen, predictions, annotations, options = {}) {
  verifyFreeze(frozen, options);
  assertObject(predictions, "Predictions");
  if (predictions.protocol !== "UNLABELED_INFERENCE_OUTPUT" ||
      predictions.frozen_manifest_sha256 !== frozen.manifest_sha256 ||
      predictions.candidates_sha256 !== frozen.candidates_sha256 ||
      canonical(predictions.model_ids) !== canonical(frozen.model_ids) ||
      predictions.labels_loaded_during_inference !== false ||
      canonical(predictions.source_files_sha256) !== canonical(frozen.source_files_sha256) ||
      !Array.isArray(predictions.queries) ||
      predictions.queries.length !== frozen.manifest.cases.length)
    throw Error("Inference results must be frozen, complete and label-free");
  if (frozen.committed_annotations_sha256 !== sha(canonical(annotations)))
    throw Error("Annotations changed after pre-inference commitment");
  const gold = verifyAnnotations(annotations, frozen);
  let correct = 0, suggested = 0, selectionCorrect = 0, errors = 0, top5Hits = 0;
  const perCategory = new Map(), confusion = new Map(), latencies = [];
  for (const [i, c] of frozen.manifest.cases.entries()) {
    const row = predictions.queries[i];
    if (!row || Object.keys(row).some((key) =>
          ["expected", "gold", "final_category", "annotation", "coverage_decision", "payable"].includes(key)) ||
        row.id !== c.id || row.original_query !== c.query ||
        !Array.isArray(row.rerank_top5) || !Array.isArray(row.dense_top5) ||
        row.rerank_top5.some((x) => !known.has(x.category)) ||
        row.insurer_payable_paise !== null || row.insurance_coverage_decision !== null ||
        !Number.isFinite(row.latency_ms) || row.latency_ms < 0)
      throw Error("Invalid prediction result, source-query mismatch or forbidden insurance decision");
    const target = gold.get(c.id);
    if (row.latency_ms >= 0) latencies.push(row.latency_ms);
    if (!perCategory.has(target)) perCategory.set(target,{cases:0,correct:0,recall_at_5:0,abstentions:0});
    const categoryMetric=perCategory.get(target); categoryMetric.cases++;
    if (row.error) errors++;
    const predicted=row.rerank_top5[0]?.category ?? "ABSTAIN";
    if (predicted === target) { correct++; categoryMetric.correct++; }
    if (predicted === "ABSTAIN") categoryMetric.abstentions++;
    if (!confusion.has(target)) confusion.set(target,new Map());
    const rowConfusion=confusion.get(target); rowConfusion.set(predicted,(rowConfusion.get(predicted)||0)+1);
    if (row.rerank_top5.some((x) => x.category === target)) { top5Hits++; categoryMetric.recall_at_5++; }
    if (row.selected_category !== null) {
      if (!known.has(row.selected_category)) throw Error("Unknown suggested category");
      suggested++;
      if (row.selected_category === target) selectionCorrect++;
    }
  }
  const n = frozen.manifest.cases.length;
  const rate=correct/n, z=1.959963984540054, denom=1+z*z/n;
  const center=(rate+z*z/(2*n))/denom;
  const margin=z*Math.sqrt((rate*(1-rate)+z*z/(4*n))/n)/denom;
  latencies.sort((a,b)=>a-b);
  const percentile=(p)=>latencies.length ? latencies[Math.min(latencies.length-1,Math.ceil(p*latencies.length)-1)] : null;
  const confusionMatrix=Object.fromEntries([...confusion].map(([actual,counts])=>[actual,Object.fromEntries(counts)]));
  const perCategoryMetrics=Object.fromEntries([...perCategory].map(([category,m])=>[category,{
    ...m,top1_accuracy:m.correct/m.cases,recall_at_5:m.recall_at_5/m.cases,abstention_rate:m.abstentions/m.cases,
  }]));
  return {
    status: errors ? "INCOMPLETE_FAILED_HOSTED_REQUESTS" : "ANNOTATION_IDENTITY_UNVERIFIED",
    annotation_protocol: annotations.protocol,
    ai_agent_labels: annotations.protocol === "INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY",
    measured_on_new_frozen_queries: true,
    independent_annotator_credentials_verified: false,
    independent_domain_signoff: false,
    // A passing numerical threshold cannot establish qualified acceptance.
    qualified_95_percent_gate: "PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF",
    request_count: n,
    request_failures: errors,
    reranker_top1_correct: correct,
    reranker_top1_accuracy_all_cases: correct / n,
    reranker_top1_wilson_95_ci: [Math.max(0,center-margin),Math.min(1,center+margin)],
    reranker_recall_at_5: top5Hits / n,
    reranker_abstention_rate: (n - predictions.queries.filter((r)=>r.rerank_top5[0]?.category).length) / n,
    latency_ms: {count:latencies.length,median:percentile(0.5),p95:percentile(0.95),max:latencies.length?latencies.at(-1):null},
    confusion_matrix: confusionMatrix,
    per_category: perCategoryMetrics,
    suggested_count: suggested,
    selected_correct: selectionCorrect,
    selective_precision: suggested ? selectionCorrect / suggested : null,
    full_sample_correct_suggestion_rate: selectionCorrect / n,
    held_for_human_review: n - suggested,
    target_95_percent_numerically_met: !errors && correct / n >= .95,
    frozen_manifest_sha256: frozen.manifest_sha256,
    annotations_sha256: sha(canonical(annotations)),
    predictions_sha256: sha(canonical(predictions)),
    insurance_coverage_decision: null,
    estimated_payable_paise: null,
  };
}
function scoreCsv(frozen,predictions,annotations) {
  const gold=verifyAnnotations(annotations,frozen);
  const esc=(x)=>'"'+String(x??"").replaceAll('"','""')+'"';
  return ["id,query,expected,reranker_top1,top5_hit,abstained,latency_ms,error",
    ...predictions.queries.map((r)=>[r.id,r.original_query,gold.get(r.id),r.rerank_top5[0]?.category||"",r.rerank_top5.some(x=>x.category===gold.get(r.id)),!r.rerank_top5[0]?.category,r.latency_ms,r.error||""].map(esc).join(","))].join("\n")+"\n";
}
function scoreMarkdown(result) {
  const [lo,hi]=result.reranker_top1_wilson_95_ci;
  const categories=Object.entries(result.per_category).map(([k,v])=>`| ${k} | ${v.cases} | ${(100*v.top1_accuracy).toFixed(1)}% | ${(100*v.recall_at_5).toFixed(1)}% | ${(100*v.abstention_rate).toFixed(1)}% |`).join("\n");
  return `# Prospective expense benchmark result\n\nStatus: **${result.status}**. Qualified gate: **${result.qualified_95_percent_gate}**.\n\n- Cases: ${result.request_count}; request failures: ${result.request_failures}\n- Top-1 (abstentions incorrect): ${result.reranker_top1_correct}/${result.request_count} (${(100*result.reranker_top1_accuracy_all_cases).toFixed(1)}%; Wilson 95% CI ${(100*lo).toFixed(1)}–${(100*hi).toFixed(1)}%)\n- Recall@5: ${(100*result.reranker_recall_at_5).toFixed(1)}%; abstention rate: ${(100*result.reranker_abstention_rate).toFixed(1)}%\n- Latency ms: median ${result.latency_ms.median}, p95 ${result.latency_ms.p95}, max ${result.latency_ms.max}\n- Labels: ${result.annotation_protocol}; independently verified: ${result.independent_annotator_credentials_verified}\n\n## Per category\n\n| Category | N | Top-1 | Recall@5 | Abstention |\n|---|---:|---:|---:|---:|\n${categories}\n\nThese are terminology-ranking metrics only; they do not determine policy coverage or payable amounts.\n`;
}
module.exports = {
  candidateTexts, fingerprints, freezeManifest, verifyFreeze,
  assertUnlabeledManifest, runInference, scoreInference, verifyAnnotations, sha,
  minimumCases, scoreCsv, scoreMarkdown,
};
