// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Usage:
// node scripts/prospective-expense-eval.js freeze unlabeled.json annotations.json frozen.json
// node scripts/prospective-expense-eval.js infer frozen.json predictions.json
// node scripts/prospective-expense-eval.js score frozen.json predictions.json annotations.json score.json
// No label input is accepted in the infer stage. All data synthetic.
const fs = require("node:fs");
const path = require("node:path");
const { createSIEProvider } = require("../src/sie-provider");
const {
  freezeManifest, runInference, scoreInference, verifyFreeze, scoreCsv, scoreMarkdown,
} = require("../src/prospective-expense-benchmark");
function readJSON(file) { return JSON.parse(fs.readFileSync(file, "utf8")); }
function writeNew(file, data) {
  const target = path.resolve(file);
  if (fs.existsSync(target)) throw Error("Refusing to replace a frozen evaluation artifact: " + target);
  const tmp = target + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  try {
    fs.renameSync(tmp, target);
  } catch (e) { fs.rmSync(tmp, {force:true}); throw e; }
}
function distinctPaths(items) {
  const distinct = items.map((p) => path.resolve(p));
  if (new Set(distinct).size !== items.length) throw Error("All input and output paths must be distinct");
}
async function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === "freeze" && args.length === 3) {
    distinctPaths(args);
    const frozen = freezeManifest(readJSON(args[0]), {annotations: readJSON(args[1]),
      models: {
        embedding: process.env.SIE_EMBEDDING_MODEL || "BAAI/bge-m3",
        reranker: process.env.SIE_RERANKER_MODEL || "Qwen/Qwen3-Reranker-0.6B",
      },
    });
    writeNew(args[2], frozen);
    console.log("Unlabeled prospective manifest frozen (no new accuracy claimed).");
  } else if (mode === "infer" && args.length === 2) {
    distinctPaths(args);
    const frozen = readJSON(args[0]);
    verifyFreeze(frozen);
    if (fs.existsSync(args[1])) throw Error("Inference artifact already exists");
    const sie = createSIEProvider({ env: process.env });
    const status = await sie.status();
    if (!status.ready || status.mode !== "hosted-sie")
      throw Error("Hosted SIE provider is required; no local substitute or invented predictions");
    const predictions = await runInference(frozen, sie);
    // Preserve all failures in an immutable artifact. Never report missing
    // predictions as successful measurement.
    writeNew(args[1], predictions);
    console.log("Prospective unlabeled hosted inference completed:", predictions.queries.length,
      "queries, failures:", predictions.queries.filter((x) => x.error).length);
    if (predictions.queries.some((x) => x.error)) process.exitCode = 1;
  } else if (mode === "score" && (args.length === 4 || args.length === 6)) {
    distinctPaths(args);
    const frozen = readJSON(args[0]);
    const predictions = readJSON(args[1]);
    const annotations = readJSON(args[2]);
    const result = scoreInference(frozen, predictions, annotations);
    if (args.length === 6 && args.slice(3).some((file) => fs.existsSync(path.resolve(file))))
      throw Error("Refusing to partially replace existing score artifacts");
    writeNew(args[3], result);
    if (args.length === 6) {
      writeNew(args[4], scoreCsv(frozen,predictions,annotations));
      writeNew(args[5], scoreMarkdown(result));
    }
    console.log("Prospective numeric top1:", result.reranker_top1_correct, "/", result.request_count,
      "; human review holds:", result.held_for_human_review);
    console.log("Qualified 95% gate:", result.qualified_95_percent_gate);
    if (result.request_failures) process.exitCode = 1;
  } else {
    throw Error("Usage: freeze <unlabeled> <separate-annotations> <frozen> | infer <frozen> <predictions> | score <frozen> <predictions> <separate-annotations> <score.json> [<per-case.csv> <report.md>]");
  }
}
main().catch((e) => { console.error(String(e.message || e)); process.exitCode = 1; });
