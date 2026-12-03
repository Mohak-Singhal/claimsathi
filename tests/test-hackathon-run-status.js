"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { evaluateRunStatus } = require("../src/hackathon-run-status");

const requirements = { sie_used: true, input_format_count: 4, language_count: 3,
  structured_records: true, messy_matching: true, abstention: true,
  rule_based_hold: true, outgoing_guard: true, human_approval: true,
  json_outputs: true };

test("a perfect five-case run is labelled PASS, not PARTIAL", () => {
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [true, true, true],
    requirements }), "PASS");
});

test("a failed case check is a FAIL, not a silent PARTIAL", () => {
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [true, false],
    requirements }), "FAIL");
});

test("unmet coverage keeps a clean run at PARTIAL", () => {
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [true, true],
    requirements: { ...requirements, input_format_count: 0 } }), "PARTIAL");
  assert.equal(evaluateRunStatus({ caseCount: 4, checks: [true],
    requirements }), "PARTIAL");
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [],
    requirements }), "PARTIAL");
});

test("an unfinished run is BLOCKED regardless of other evidence", () => {
  assert.equal(evaluateRunStatus({ blocker: "The operation was aborted due to timeout",
    caseCount: 5, checks: [true], requirements }), "BLOCKED");
});

test("a numeric requirement counts only when it is at least one", () => {
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [true],
    requirements: { ...requirements, language_count: 0 } }), "PARTIAL");
  assert.equal(evaluateRunStatus({ caseCount: 5, checks: [true],
    requirements: { ...requirements, language_count: 1 } }), "PASS");
});
