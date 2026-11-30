"use strict";

// Phase 4C: prospective, split-separated expense benchmarking.
// Never use score/annotation inputs to select, tune, retrieve or infer.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("./data/expense-catalog/catalog.json");
const { normalizeExpensePhrase, getExpenseCandidates } = require("./workflow-evaluator");
const { selectExpenseTerm } = require("./expense-selection");

const historicalDev = require("./data/evals/insurance-intelligence/expense-dev.json");
const historicalHeldout = require("./data/evals/insurance-intelligence/expense-heldout.json");
const minimumCases = 42;
const known = new Set(catalog.categories.map((c) => c.id));
const historicalQueries = new Set([...historicalDev.cases, ...historicalHeldout.cases]
  .map((c) => normalizeExpensePhrase(c.query).normalized_text));
const candidateTexts = catalog.categories.map((c) =>
  `${c.id}. ${c.label}. Common billing wording: ${c.aliases.join(", ")}. ${c.source_note}`);
const pipelineFiles = [
  "expense-selection.js", "workflow-evaluator.js",
  "sie-provider.js", "scripts/prospective-expense-eval.js",
  "prospective-expense-benchmark.js", "data/expense-catalog/catalog.json"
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
function fingerprints(root = __dirname) {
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
function freezeManifest(manifest, { minCases = minimumCases, root = __dirname, annotations,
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
function verifyFreeze(frozen, { minCases = minimumCases, root = __dirname } = {}) {
  assertObject(frozen, "Frozen manifest");
  if (frozen.protocol !== "PROSPECTIVE_EXPENSE_TERMINOLOGY_NO_GOLD_IN_INFERENCE" ||
      frozen.gold_labels_present !== false ||
      frozen.no_insurer_coverage_or_payable !== true ||
      !/^[0-9a-f]{64}$/.test(frozen.committed_annotations_sha256 || "") ||
      frozen.manifest_sha256 !== sha(canonical(frozen.manifest)) ||
      frozen.candidates_sha256 !== sha(canonical(candidateTexts)) ||
      frozen.candidate_count !== candidateTexts.length ||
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
  if (provider.models?.embedding !== frozen.model_ids.embedding ||
      provider.models?.reranker !== frozen.model_ids.reranker)
    throw Error("Inference model IDs differ from pre-registered model identity");
  const rows = [];
  for (const c of frozen.manifest.cases) {
    // Critically: no annotations, gold files or expected values are loaded here.
    const normalized = normalizeExpensePhrase(c.query);
    const lexical = getExpenseCandidates(c.query, 5).map((x) => x.category);
    let dense = [], rerank = [], error = null;
    try {
      const result = await provider.embedAndRank(c.query, candidateTexts);
      dense = asRanking(result.candidates, "dense");
      rerank = asRanking(result.scores, "rerank");
    } catch (e) {
      error = String(e?.message || e).slice(0, 150);
    }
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
      annotations.protocol !== "EXTERNAL_DUAL_REVIEW_TERMINOLOGY" ||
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
  for (const [i, c] of frozen.manifest.cases.entries()) {
    const row = predictions.queries[i];
    if (!row || Object.keys(row).some((key) =>
          ["expected", "gold", "final_category", "annotation", "coverage_decision", "payable"].includes(key)) ||
        row.id !== c.id || row.original_query !== c.query ||
        !Array.isArray(row.rerank_top5) || !Array.isArray(row.dense_top5) ||
        row.rerank_top5.some((x) => !known.has(x.category)) ||
        row.insurer_payable_paise !== null || row.insurance_coverage_decision !== null)
      throw Error("Invalid prediction result, source-query mismatch or forbidden insurance decision");
    const target = gold.get(c.id);
    if (row.error) errors++;
    if (row.rerank_top5[0]?.category === target) correct++;
    if (row.rerank_top5.some((x) => x.category === target)) top5Hits++;
    if (row.selected_category !== null) {
      if (!known.has(row.selected_category)) throw Error("Unknown suggested category");
      suggested++;
      if (row.selected_category === target) selectionCorrect++;
    }
  }
  const n = frozen.manifest.cases.length;
  return {
    status: errors ? "INCOMPLETE_FAILED_HOSTED_REQUESTS" : "ANNOTATION_IDENTITY_UNVERIFIED",
    measured_on_new_frozen_queries: true,
    independent_annotator_credentials_verified: false,
    independent_domain_signoff: false,
    // A passing numerical threshold cannot establish qualified acceptance.
    qualified_95_percent_gate: "PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF",
    request_count: n,
    request_failures: errors,
    reranker_top1_correct: correct,
    reranker_top1_accuracy_all_cases: correct / n,
    reranker_recall_at_5: top5Hits / n,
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
module.exports = {
  candidateTexts, fingerprints, freezeManifest, verifyFreeze,
  assertUnlabeledManifest, runInference, scoreInference, verifyAnnotations, sha,
  minimumCases,
};
