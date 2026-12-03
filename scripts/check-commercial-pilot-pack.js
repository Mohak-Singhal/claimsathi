#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const kit = fs.readFileSync(path.join(root, "docs/commercial-pilot-kit.md"), "utf8");
const discovery = fs.readFileSync(path.join(root, "docs/commercial-customer-discovery.md"), "utf8");
const readiness = fs.readFileSync(path.join(root, "docs/commercial-mvp-readiness-2026-12-03.md"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
const checklist = fs.readFileSync(path.join(root, "docs/hackathon-submission/FINAL-SUBMISSION-CHECKLIST.md"), "utf8");
const reviewerQa = fs.readFileSync(path.join(root, "docs/phase6-reviewer-admin-ui-qa.md"), "utf8");
const scorecard = fs.readFileSync(path.join(root, "src/commercial-pilot-scorecard.js"), "utf8");
const required = [
  [kit, "paid pilot", "pilot offer"], [kit, "TPA", "single buyer hypothesis"],
  [kit, "customer claims-system integration", "workflow integration"],
  [kit, "independent annotations", "real-bill validation gate"],
  [kit, "does not make coverage", "decision boundary"],
  [readiness, "production sale/use is not approved", "production boundary"],
  [readiness, "No fresh hosted SIE calls were made", "inference boundary"],
  [scorecard, "OFFLINE_CUSTOMER_PILOT_OPERATIONS_SCORECARD", "offline scorecard"],
  [scorecard, "PILOT_INPUT_SCHEMA", "machine-readable pilot schema"],
  [discovery, "Pilot acceptance contract", "customer acceptance worksheet"],
  [discovery, "integration owner", "integration discovery"],
  [readme, "40/48, BLOCKED", "historic blocked rubric"],
  [checklist, "registration is complete", "owner-reported registration"],
  [checklist, "eligibility unverified", "registration eligibility boundary"],
  [reviewerQa, "UI and backend routes are integrated", "reviewer integration status"],
  [reviewerQa, "Remaining external acceptance", "reviewer customer acceptance boundary"]
];
for (const [text, needle, label] of required) if (!text.includes(needle)) throw Error("PILOT_PACK_MISSING_" + label.replaceAll(" ", "_"));
console.log("commercial pilot pack checks passed");
