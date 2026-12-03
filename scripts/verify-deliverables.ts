// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const specDir = path.join(root, "docs/specs/claimsathi");
const required = [
  "intent.md",
  "recon.md",
  "landscape.md",
  "spec.md",
  "plan.md",
  "tasks.json",
  "quality.md",
  "data.md",
  "evals.md",
  "milestones.md",
  "execution.md",
  "submission.md",
  "contracts/openapi.yaml",
  "contracts/claim.schema.json",
  "contracts/policy-rule.schema.json",
  "contracts/agent-state.schema.json",
];
function assert(condition, message) {
  if (!condition) throw Error(message);
}
for (const file of required)
  assert(
    fs.existsSync(path.join(specDir, file)),
    `missing spec artifact: ${file}`,
  );
for (const file of [
  "tasks.json",
  "contracts/claim.schema.json",
  "contracts/policy-rule.schema.json",
  "contracts/agent-state.schema.json",
])
  JSON.parse(fs.readFileSync(path.join(specDir, file), "utf8"));
const tasks = JSON.parse(
  fs.readFileSync(path.join(specDir, "tasks.json"), "utf8"),
);
const taskReqs = new Set(tasks.tasks.flatMap((t) => t.requirement));
const spec = fs.readFileSync(path.join(specDir, "spec.md"), "utf8");
const p0 = [...spec.matchAll(/^\| (FR-\d+) \|.*\| P0 \|/gm)].map((m) => m[1]);
const missing = p0.filter((id) => !taskReqs.has(id));
assert(
  missing.length === 0,
  `P0 requirement not mapped to task: ${missing.join(", ")}`,
);
const pdf = path.join(root, "outputs/ClaimSathi-Pitch.pdf");
const info = spawnSync("pdfinfo", [pdf], { encoding: "utf8" });
assert(info.status === 0, "pdfinfo could not read pitch PDF");
assert(/Pages:\s+5\b/.test(info.stdout), "pitch PDF must contain 5 pages");
const text = spawnSync("pdftotext", [pdf, "-"], { encoding: "utf8" });
assert(text.status === 0, "pdftotext could not read pitch PDF");
for (const phrase of [
  "ClaimSathi",
  "6.01 crore",
  "M1 LOCAL DEMONSTRATION",
  "38 synthetic cases; 229 assertions",
  "Hosted expense SIE: 37/42 top-one (88.1%); 95% target missed",
  "Rule-contract retrieval: 36/36 recall@5; synthetic labels only",
  "No payable estimate; policy benefit limits remain unknown",
  "LAUNCH PLAN",
  "Kiri 0.3.0 beta built and smoke-tested on host port 3000",
  "Hosted SIE results used synthetic files",
])
  assert(
    text.stdout.includes(phrase),
    `pitch PDF is missing readable text: ${phrase}`,
  );
assert(!text.stdout.includes("Current build has no SIE inference"), "pitch PDF contains outdated SIE status");
assert(!text.stdout.includes("Docker image smoke remains blocked"), "pitch PDF contains outdated Docker status");
for (const file of [
  "README.md",
  "docker-compose.yml",
  ".env.example",
  "outputs/ClaimSathi-3-minute-demo.md",
])
  assert(
    fs.existsSync(path.join(root, file)),
    `missing M1 deliverable: ${file}`,
  );
const demoScript = fs.readFileSync(
  path.join(root, "outputs/ClaimSathi-3-minute-demo.md"),
  "utf8",
);
const spokenText = demoScript.split("## Setup")[0];
const spokenWords = spokenText.match(/[\p{L}\p{N}₹$]+(?:[’'-][\p{L}\p{N}]+)*/gu) || [];
assert(spokenWords.length <= 450, `demo script is too long for three minutes: ${spokenWords.length} words`);
const trackedFiles = spawnSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
  cwd: root,
  encoding: "utf8",
});
assert(trackedFiles.status === 0, "could not enumerate repository files for secret scan");
const possibleSecret = /sk-sie-[A-Za-z0-9]{24,}/;
for (const relative of trackedFiles.stdout.split("\0").filter(Boolean)) {
  if (relative === ".env" || relative.startsWith("work/") || relative.startsWith("tmp/")) continue;
  const file = path.join(root, relative);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
  const contents = fs.readFileSync(file);
  if (contents.includes(0)) continue;
  assert(!possibleSecret.test(contents.toString("utf8")), `possible Superlinked API key found in ${relative}`);
}
console.log(
  `deliverable verification passed: ${required.length} spec files, ${p0.length} P0 mappings, ${spokenWords.length}-word demo, 5 readable PDF pages, no committed Superlinked key pattern`,
);
