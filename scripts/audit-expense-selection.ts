// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// POST-HOC diagnostic evaluation of a frozen historical run. Never use this
// retrospective comparison to claim a fresh held-out improvement or to tune
// the selector. The selector itself consumes no gold labels.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { selectExpenseTerm } = require("../src/expense-selection");

const directory = path.join(__dirname, "..", "data/evals/insurance-intelligence");
const source = path.join(directory, "sie-expense-results.json");
const output = path.join(directory, "expense-selection-audit.json");
function sha(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function count(rows) {
  const suggested = rows.filter((r) => r.selection.status === "SUGGESTED_FOR_HUMAN_CONFIRMATION");
  const correct = suggested.filter((r) => r.selection.suggested_category === r.expected).length;
  return {
    total: rows.length, suggestions: suggested.length,
    held_for_human_review: rows.length - suggested.length,
    correct_suggestions: correct,
    selective_precision: suggested.length ? correct / suggested.length : null,
    all_cases_correct_suggestion_fraction: rows.length ? correct / rows.length : null,
  };
}
function main() {
  const input = fs.readFileSync(source);
  const history = JSON.parse(input);
  if (!history.synthetic_only || !history.splits.dev || !history.splits.heldout)
    throw Error("Synthetic split-preserved SIE benchmark required");
  const splits = {};
  for (const split of ["dev", "heldout"]) {
    const rows = history.splits[split].cases.map((row) => {
      const selection = selectExpenseTerm(row.query, {
        rankedDense: row.sie_dense_top5,
        rankedRerank: row.sie_rerank_top5,
      });
      return {
        id: row.id, expected: row.expected,
        original_rerank_top1: row.sie_rerank_top1,
        original_correct: row.expected === row.sie_rerank_top1,
        selected_category: selection.suggested_category,
        source_reason: selection.evidence_kind,
        status: selection.status,
        selection_correct: selection.suggested_category === row.expected,
      };
    });
    splits[split] = {
      historical_model: history.splits[split].metrics.sie_rerank_top1_accuracy,
      retrospective_selector: count(rows.map((row) => ({
        expected: row.expected,
        selection: { status: row.status, suggested_category: row.selected_category },
      }))),
      rows,
    };
  }
  const dev = splits.dev.retrospective_selector;
  const held = splits.heldout.retrospective_selector;
  const outputData = {
    synthetic_only: true,
    historical_source_sha256: sha(input),
    evaluation_design: "RETROSPECTIVE_POSTHOC_DIAGNOSTIC_NOT_INDEPENDENT_HELDOUT",
    strict_no_gold_inputs_to_selector: true,
    not_a_claim_of_improved_unbiased_accuracy: true,
    policy_coverage_or_admissibility: "never evaluated",
    labels_inspected_before_selector_freeze: true,
    original_heldout_top1: splits.heldout.historical_model,
    selector_heldout_diagnostic: held,
    development_diagnostic: dev,
    splits,
  };
  fs.writeFileSync(output, JSON.stringify(outputData, null, 2) + "\n");
  console.log("Historical top1", history.splits.heldout.metrics.sie_rerank_top1_accuracy.correct,
    "/", history.splits.heldout.metrics.sie_rerank_top1_accuracy.evaluated);
  console.log("Posthoc selector", held.correct_suggestions, "/", held.suggestions,
    "suggestions correct; held", held.held_for_human_review,
    "cases for review, over", held.total, "existing exposed held-out cases");
  console.log("No fresh SIE requests, no independent model-quality gate, no insurer decision.");
}
main();
