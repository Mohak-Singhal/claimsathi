// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// One source of truth for the complete regression suite and the portable subset.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const files = require("./test-files.json");
const root = path.resolve(__dirname, "..");

function testArgs() {
  if (!Array.isArray(files) || files.length < 50 ||
      new Set(files).size !== files.length ||
      files.some(file => typeof file !== "string" ||
        !/^tests\/test-[a-z0-9-]+\.js$/.test(file) ||
        !fs.existsSync(path.join(root, file)))) {
    throw new Error("TEST_MANIFEST_INVALID");
  }
  return ["scripts/run-with-canonical-tmp.js", "--test", "--test-concurrency=1", ...files];
}

function main() {
  const args = testArgs();
  console.log("FULL_TEST_SUITE", JSON.stringify({ files: files.length }));
  const run = spawnSync(process.execPath, args, {
    cwd: root, env: process.env, stdio: "inherit"
  });
  if (run.error) throw run.error;
  process.exitCode = run.status === 0 ? 0 : 1;
}

if (require.main === module) {
  try { main(); }
  catch (error) {
    console.error(error.message === "TEST_MANIFEST_INVALID" ? error.message : "TEST_RUNNER_FAILED");
    process.exitCode = 1;
  }
}
module.exports = { testArgs };
