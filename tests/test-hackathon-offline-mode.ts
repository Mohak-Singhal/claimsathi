// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { createSIEProvider } = require("../src/sie-provider");
const { replay, DEFAULT_RUN } = require("../scripts/hackathon-offline-replay");

test("offline provider cannot construct SDK even with credentials configured", async () => {
  let constructed = 0;
  const p = createSIEProvider({ env: { CLAIMSATHI_OFFLINE: "1", SIE_API_KEY: "fake-test-only",
    SIE_BASE_URL: "https://invalid.example" }, clientConstructor: class { constructor(){ constructed++; } } });
  assert.equal(p.configured, false); assert.equal(p.offline, true); assert.equal(constructed, 0);
  await assert.rejects(p.ocr("x"), { code: "SIE_DISABLED_IN_OFFLINE_MODE" });
});

test("live demo refuses before provider initialization without explicit approval", () => {
  const env = { ...process.env, CLAIMSATHI_OFFLINE: "1",
    CLAIMSATHI_DEMO_APPROVAL_REFERENCE: "", CLAIMSATHI_DEMO_MAX_CREDITS: "" };
  delete env.SIE_API_KEY; delete env.SIE_API_KEY_FILE; delete env.SIE_BASE_URL;
  const r = spawnSync(process.execPath, ["scripts/demo-hackathon-requirements.js"], {
    cwd: path.resolve(PROJECT_ROOT), encoding: "utf8", env,
  });
  assert.equal(r.status, 2); assert.match(r.stderr, /LIVE_DEMO_AUTHORIZATION_REQUIRED/);
  assert.doesNotMatch(r.stderr + r.stdout, /SIE_API_KEY|superlinked|api\.superlinked/);
});

const historicalRunAvailable = fs.existsSync(path.join(
  PROJECT_ROOT, "work/hackathon-final-evidence", DEFAULT_RUN, "execution-report.json"
));
test("offline replay verifies source hashes and labels saved inference as historical",
  { skip: !historicalRunAvailable }, () => {
  const out = replay(DEFAULT_RUN);
  assert.equal(out.inference_calls, 0); assert.equal(out.hosted_inference_replayed, false);
  assert.equal(out.historical_live_rubric.total, 48);
  assert.equal(out.source_hashes_verified, 15);
  assert.equal(out.cases.length, 5);
  assert.equal(out.cases.find(x => x.id === "case-05-partial-settlement").checks.exact_paise_difference, true);
});

test("offline replay refuses absent evidence instead of manufacturing a pass", () => {
  assert.throws(() => replay("run-2099-01-01T00-00-00-000Z"), /ENOENT/);
});
