#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { buildScorecard, PILOT_INPUT_SCHEMA } = require("../src/commercial-pilot-scorecard");

function load(file) {
  const absolute = path.resolve(file), stat = fs.lstatSync(absolute);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 5 * 1024 * 1024) throw Error("PILOT_INPUT_UNSAFE");
  return JSON.parse(fs.readFileSync(absolute, "utf8"));
}
function selfCheck() {
  const token = "a".repeat(64), ref = "b".repeat(64), c1 = "c".repeat(64), c2 = "d".repeat(64);
  const report = buildScorecard({ schema_version: 1, pilot_token_sha256: token,
    governance: { customer_authorized: true, privacy_reviewed: true, deidentified: true,
      authorization_ref_sha256: ref, privacy_review_ref_sha256: ref, human_approval_recorded: true },
    cases: [
      { case_token_sha256: c1, baseline_manual_minutes: 30, assisted_review_minutes: 20,
        money_fields_reviewed: 5, money_fields_corrected: 1, money_fields_unresolved: 0,
        hold_reason: "none", rework_round_trips: 0, financial_review_status: "reconciled",
        sie_usage: { billing_status: "settled", credits_quoted: 3, credits_debited: 3 } },
      { case_token_sha256: c2, baseline_manual_minutes: 20, assisted_review_minutes: 25,
        money_fields_reviewed: 4, money_fields_corrected: 0, money_fields_unresolved: 1,
        hold_reason: "financial_conflict", rework_round_trips: 1, financial_review_status: "unresolved",
        sie_usage: { billing_status: "unknown", credits_quoted: 2, credits_debited: null } }
    ] });
  if (report.case_count !== 2 || report.operations.observed_minutes_saved !== 5 ||
      report.operations.held_cases !== 1 || report.hosted_usage.confirmed_debited_credits !== 3 ||
      report.hosted_usage.cases_with_unknown_billing !== 1 ||
      !report.limitations.some(x => x.startsWith("This operational scorecard does not measure OCR accuracy")))
    throw Error("SELF_CHECK_ASSERTION_FAILED");
  return true;
}
function main(argv) {
  if (argv.length === 1 && argv[0] === "--schema") {
    process.stdout.write(JSON.stringify(PILOT_INPUT_SCHEMA, null, 2) + "\n"); return;
  }
  if (argv.length === 1 && argv[0] === "--self-check") {
    selfCheck(); console.log("commercial pilot offline self-check passed"); return;
  }
  if (argv.length !== 1) throw Error("USAGE: node scripts/evaluate-commercial-pilot.js <privacy-safe-pilot-json> | --schema | --self-check");
  const report = buildScorecard(load(argv[0]));
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
}
if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error("COMMERCIAL_PILOT_SCORECARD_ERROR", error.code || error.message); process.exitCode = 2; }
}
module.exports = { main, selfCheck };
