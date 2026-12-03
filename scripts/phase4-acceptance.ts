// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// A truthful, read-only Phase 4 gate. It can verify a frozen *numerical*
// benchmark but cannot certify external human identities or qualifications.
// Never marks Phase 4 complete on a model result or self-declared reviewers.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  assertUnlabeledManifest, verifyFreeze, verifyAnnotations, scoreInference,
} = require("../src/prospective-expense-benchmark");
const benchmarkHistory = require("../data/evals/insurance-intelligence/sie-expense-results.json");
const clauseHistory = require("../data/evals/insurance-intelligence/sie-clause-results.json");
const sha = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
function readIfExists(file) {
  if (!file) return null;
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) return null;
  if (!fs.lstatSync(resolved).isFile()) throw Error("Evidence path must be a regular non-symlink file");
  return JSON.parse(fs.readFileSync(resolved, "utf8"));
}
function stage(ok, reason, details = {}) {
  return { passed: !!ok, reason, ...details };
}
function assessPhase4({ manifest, frozen, annotations, predictions, hostedAvailable = false } = {}) {
  const gates = {};
  let count = 0, manifestHash = null;
  if (!manifest) {
    gates.prospective_manifest = stage(false, "No new synthetic case manifest supplied");
  } else {
    try {
      assertUnlabeledManifest(manifest);
      count = manifest.cases.length;
      manifestHash = sha(JSON.stringify(manifest));
      gates.prospective_manifest = stage(true,
        "Schema-valid new query IDs, without gold fields; external novelty not independently certified",
        { cases: count, sha256: manifestHash });
    } catch (e) {
      gates.prospective_manifest = stage(false, String(e.message || e).slice(0, 250));
    }
  }
  const baseline = benchmarkHistory.splits?.heldout?.metrics?.sie_rerank_top1_accuracy;
  const historical = {
    evaluated: baseline?.evaluated ?? null,
    correct: baseline?.correct ?? null,
    top1: baseline?.accuracy ?? null,
    exposed_historical_data_not_new_blind_measurement: true,
  };
  const clause = clauseHistory.splits?.heldout?.metrics?.sie_reranker;
  gates.rule_contract_recall_at_5 = stage(
    clause?.relevant_hits === 36 && clause?.relevant_total === 36,
    "Synthetic paraphrased rule-contract recall@5; not full wording or insurance applicability",
    { hits: clause?.relevant_hits ?? null, relevant_total: clause?.relevant_total ?? null });
  gates.independent_human_identity_verification = stage(false,
    "No authenticated identity provider, externally checked credentials or qualified reviewer sign-off");
  gates.hosted_sie_available = stage(hostedAvailable,
    hostedAvailable ? "Hosted SIE appears configured; independent readiness not established" :
      "No hosted SIE credentials/configuration available in this environment");
  gates.preinference_freeze = stage(false, "Frozen manifest and preregistered annotation commitment not verified");
  gates.prospective_numeric_accuracy = stage(false,
    "No validated prospective hosted predictions and preregistered annotations");
  let score = null;
  if (frozen && gates.prospective_manifest.passed) {
    try {
      if (frozen.manifest_sha256 !== manifestHash)
        throw Error("Frozen manifest does not match selected prospective manifest");
      verifyFreeze(frozen);
      if (!annotations) throw Error("Separate reviewer annotation file missing");
      verifyAnnotations(annotations, frozen);
      if (frozen.committed_annotations_sha256 !== sha(JSON.stringify(annotations)))
        throw Error("Annotation labels differ from pre-inference commitment");
      gates.preinference_freeze = stage(true,
        "Frozen source/catalog/model fingerprints and annotation commitment verified; reviewer identities unverified",
        { committed_sha256: frozen.committed_annotations_sha256 });
      if (predictions) {
        score = scoreInference(frozen, predictions, annotations);
        const numericallyMet = score.request_failures === 0 &&
          score.target_95_percent_numerically_met === true &&
          score.reranker_top1_accuracy_all_cases >= 0.95;
        gates.prospective_numeric_accuracy = stage(numericallyMet,
          numericallyMet
            ? "Numerical 95% top-1 observed, but independent domain acceptance remains unverified"
            : "95% top-1 not achieved or hosted inference incomplete",
          { correct: score.reranker_top1_correct, evaluated: score.request_count,
            top1: score.reranker_top1_accuracy_all_cases,
            request_failures: score.request_failures,
            abstention_rate: score.reranker_abstention_rate ?? null });
      }
    } catch (e) {
      gates.preinference_freeze = stage(false, "Frozen evidence invalid: " +
        String(e.message || e).slice(0, 250));
      gates.prospective_numeric_accuracy = stage(false, "Rejected invalid or mismatched evaluation evidence");
      score = null;
    }
  }
  return {
    protocol: "CLAIMSATHI_PHASE4_ACCEPTANCE_AUDIT_V1",
    phase4_closed: false,
    release_qualified: false,
    reason: "Independent reviewer identity and qualified annotation approval cannot be verified by this prototype",
    gates,
    historical_expense_benchmark: historical,
    prospective_manifest_case_count: count,
    prospective_benchmark_summary: score ? {
      correct: score.reranker_top1_correct,
      evaluated: score.request_count,
      top1_accuracy: score.reranker_top1_accuracy_all_cases,
      failed_requests: score.request_failures,
      annotation_identity_verified: false,
      insurance_domain_signoff: false,
    } : null,
    missing_external_actions: [
      "Obtain verifiable independently annotated gold labels from assigned reviewers",
      "Freeze the label commitment and model/source hashes before hosted inference",
      "Run the new benchmark with actual hosted SIE credentials and preserve all errors",
      "Have an independent qualified reviewer verify labels, identities and evaluation evidence",
      "Do not enable insurer payable, insurer claim decisions or production release based on this audit",
    ],
  };
}
function main(argv = process.argv.slice(2)) {
  const flags = new Map();
  const permitted = new Set(["--manifest","--frozen","--annotations","--predictions","--output"]);
  for (let i=0;i<argv.length;i+=2) {
    const k = argv[i], v = argv[i+1];
    if (!permitted.has(k) || !v || v.startsWith("--") || flags.has(k))
      throw Error("Usage: --manifest <json> [--frozen <json> --annotations <json> --predictions <json>] [--output <new-json>]");
    flags.set(k,v);
  }
  if (flags.has("--predictions") && (!flags.has("--frozen") || !flags.has("--annotations")))
    throw Error("Predictions require both the frozen manifest and original annotations");
  const report = assessPhase4({
    manifest: readIfExists(flags.get("--manifest")),
    frozen: readIfExists(flags.get("--frozen")),
    annotations: readIfExists(flags.get("--annotations")),
    predictions: readIfExists(flags.get("--predictions")),
    hostedAvailable: Boolean(process.env.SIE_API_KEY && (!process.env.SIE_BASE_URL ||
      (() => { try { return new URL(process.env.SIE_BASE_URL).hostname === "api.superlinked.com"; }
      catch { return false; } })())),
  });
  if (flags.has("--output")) {
    const filename = path.resolve(flags.get("--output"));
    fs.writeFileSync(filename, JSON.stringify(report,null,2)+"\n", {flag:"wx",mode:0o600});
  }
  console.log(JSON.stringify(report,null,2));
  // A user cannot accidentally run this as a green Phase 4 completion check.
  process.exitCode = report.phase4_closed ? 0 : 2;
}
if (require.main === module) {
  try { main(); } catch (e) { console.error(String(e.message || e)); process.exitCode=2; }
}
module.exports = { assessPhase4, main };
