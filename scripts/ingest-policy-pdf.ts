#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { ingestPolicyPdf } = require("../src/policy-pdf-ingestion");
const { createPolicyCorpusStore } = require("../src/policy-corpus-store");
const { assertSecurityMode } = require("../src/security-foundation");

function main(argv) {
  const manifestArg = argv[2];
  if (!manifestArg) throw new Error("usage: node scripts/ingest-policy-pdf.js /absolute/path/to/ingest-request.json");
  const manifestPath = path.resolve(manifestArg);
  const request = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (path.isAbsolute(request.pdf_path)) throw new Error("request pdf_path must be relative to the manifest directory");
  request.pdf_path = path.resolve(path.dirname(manifestPath), request.pdf_path);
  const result = ingestPolicyPdf(request);
  if (!result.ingestible) throw new Error(`POLICY_PDF_NOT_INDEXABLE: ${result.status}`);
  const config = assertSecurityMode();
  const dir = path.resolve(process.env.POLICY_CORPUS_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, "..", "data"), "policy-corpus"));
  const stored = createPolicyCorpusStore({ directory: dir, encryptionKey: config.storageKey }).addPolicy(result.policy, result.source_pdf_bytes);
  process.stdout.write(`${JSON.stringify({ ...result.report, stored })}\n`);
}
if (require.main === module) {
  try { main(process.argv); } catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
module.exports = { main };
