// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// The original explicit syntax coverage lives in a reviewed JSON manifest
// rather than a ~12 KB package.json shell command.
const path = require("node:path");
const { existsSync } = require("node:fs");
const { spawnSync } = require("node:child_process");
const files = require("./syntax-check-files.json");
const root = path.resolve(__dirname, "..");

function main() {
  if (!Array.isArray(files) || files.length === 0 ||
      new Set(files).size !== files.length) {
    throw new Error("Invalid or duplicated syntax-check file manifest.");
  }
  for (const file of files) {
    const absolute = path.resolve(root, file);
    if (typeof file !== "string" || path.relative(root, absolute).startsWith("..") ||
        !file.endsWith(".js") || !existsSync(absolute)) {
      throw new Error("Invalid or missing syntax-check source: " + String(file));
    }
    const check = spawnSync(process.execPath, ["--check", absolute], {
      cwd: root, encoding: "utf8"
    });
    if (check.status !== 0) {
      process.stderr.write(check.stderr || check.stdout ||
        "Syntax check failed for " + file + "\n");
      process.exitCode = 1;
      return;
    }
  }
  console.log("Syntax checks passed: " + files.length + " JavaScript files.");
}

try { main(); }
catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
