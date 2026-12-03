// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Run each security suite in an isolated process. If a fixture leaves an
// active handle behind, CI must fail promptly rather than hanging for 30 min.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const suites = require("./security-test-files.json");
const allTests = new Set(require("./test-files.json"));
const root = path.resolve(__dirname, "..");
const MAX_FILE_MS = 180_000;

function validateSuites() {
  if (!Array.isArray(suites) || suites.length !== 11 ||
      new Set(suites).size !== suites.length ||
      suites.some(file => typeof file !== "string" ||
        !/^tests\/test-[a-z0-9-]+\.js$/.test(file) ||
        !allTests.has(file) ||
        !fs.existsSync(path.join(root, file)))) {
    throw new Error("SECURITY_TEST_MANIFEST_INVALID");
  }
}

function runSuite(file) {
  return new Promise(resolve => {
    console.log("SECURITY_SUITE_BEGIN", file);
    const child = spawn(process.execPath,
      ["scripts/run-with-canonical-tmp.js", "--test", "--test-concurrency=1", file],
      {
        cwd: root,
        env: process.env,
        stdio: "inherit",
        // Kill the entire fixture process group on timeout, not only the
        // Node test harness. Synthetic HTTP child servers must not survive.
        detached: process.platform !== "win32"
      });
    let timedOut = false;
    let spawnError = false;
    const timer = setTimeout(() => {
      timedOut = true;
      console.error("SECURITY_SUITE_TIMEOUT", file, MAX_FILE_MS);
      try {
        if (process.platform !== "win32" && child.pid) {
          process.kill(-child.pid, "SIGKILL");
        } else {
          child.kill("SIGKILL");
        }
      } catch (error) {
        if (error.code !== "ESRCH") console.error("SECURITY_SUITE_KILL_FAILED", error.message);
      }
    }, MAX_FILE_MS);
    child.on("error", error => {
      spawnError = true;
      console.error("SECURITY_SUITE_SPAWN_FAILED", file, error.message);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      const ok = !timedOut && !spawnError && code === 0;
      console.log(ok ? "SECURITY_SUITE_PASS" : "SECURITY_SUITE_FAIL",
        file, JSON.stringify({exit_code: code, signal, timed_out: timedOut}));
      resolve(ok);
    });
  });
}

async function main() {
  validateSuites();
  let passed = 0;
  for (const file of suites) {
    if (!await runSuite(file)) {
      console.error("SECURITY_VERIFY_FAILED", JSON.stringify({
        passed_files: passed, total_files: suites.length, failed_file: file
      }));
      process.exitCode = 1;
      return;
    }
    passed += 1;
  }
  console.log("SECURITY_VERIFY_PASS", JSON.stringify({passed_files: passed}));
}

if (require.main === module) {
  main().catch(error => {
    console.error("SECURITY_VERIFY_FAILED", error.message);
    process.exitCode = 1;
  });
}

module.exports = { validateSuites, MAX_FILE_MS };
