// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const catalog = require("../data/expense-catalog/catalog.json");
const root = path.join(PROJECT_ROOT, "data/evals/insurance-intelligence");
function read(file) { return JSON.parse(fs.readFileSync(path.join(root, file), "utf8")); }
test("held-out expense corpus has synthetic terminology labels across every catalog category", () => {
  const dev = read("expense-dev.json");
  const heldout = read("expense-heldout.json");
  assert.equal(dev.synthetic_only, true);
  assert.equal(heldout.synthetic_only, true);
  assert.ok(heldout.cases.length >= 30);
  assert.equal(new Set(heldout.cases.map((row) => row.id)).size, heldout.cases.length);
  assert.equal(new Set([...dev.cases, ...heldout.cases].map((row) => row.id)).size, dev.cases.length + heldout.cases.length);
  const known = new Set(catalog.categories.map((row) => row.id));
  assert.ok([...dev.cases, ...heldout.cases].every((row) => row.query.trim() && known.has(row.expected)));
  assert.ok(heldout.cases.every((row) => !Object.hasOwn(row, "policy_decision") && !Object.hasOwn(row, "payable")));
  assert.deepEqual(new Set(heldout.cases.map((row) => row.expected)), known);
});
