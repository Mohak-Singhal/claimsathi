// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Cross-platform test launcher. On macOS os.tmpdir() can point through /var,
// which is a symlink to /private/var; fail-closed storage tests intentionally
// reject the symlink in an input path. Resolve the test TEMP directory instead
// of weakening production path validation or requiring a shell-specific export.
const fs = require("node:fs");
const os = require("node:os");
const { spawn } = require("node:child_process");

function testEnvironment(environment = process.env) {
  const resolved = fs.realpathSync(environment.TMPDIR || os.tmpdir());
  return { ...environment, TMPDIR: resolved };
}
function main(args = process.argv.slice(2)) {
  if (!args.length) throw Error("Node test arguments are required");
  const child = spawn(process.execPath, args, {
    stdio: "inherit",
    env: testEnvironment(),
  });
  child.on("error", (error) => {
    console.error("Unable to start Node test runner:", error.code || error.name);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    process.exitCode = code == null ? (signal ? 1 : 1) : code;
  });
}
if (require.main === module) main();
module.exports = { testEnvironment };
