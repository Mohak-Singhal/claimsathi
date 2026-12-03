// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { PDFDocument, StandardFonts } = require("pdf-lib");
const { ingestPolicyPdf } = require("../src/policy-pdf-ingestion");
const { createPolicyCorpusStore } = require("../src/policy-corpus-store");
const { ROUTE, createPolicyFulltextApi } = require("../src/policy-fulltext-api");

async function syntheticPdf(dir, text = "SYNTHETIC UIN CLAIMS12345V012345\n\n1. Hospitalisation expenses. The policy pays fictional inpatient hospital charges subject to review.") {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  page.drawText(text, { x: 48, y: 720, size: 10, font: await doc.embedFont(StandardFonts.Helvetica), maxWidth: 510 });
  const bytes = Buffer.from(await doc.save());
  const filename = path.join(dir, "synthetic.pdf");
  fs.writeFileSync(filename, bytes);
  return { filename, bytes };
}
function meta(pdfPath) {
  return { pdf_path: pdfPath, insurer: "Synthetic Mutual", policy_name: "Fictional Hospital Plan", uin: "CLAIMS12345V012345", version: "fixture-v1", source_url: "https://example.invalid/synthetic-policy", source_acquired_on: "2026-11-30", source_rights: { mode: "synthetic_development", synthetic_fictional: true } };
}

test("synthetic PDF ingestion preserves separate PDF, text and page hashes and exact page map", async (t) => {
  const dir = fs.mkdtempSync(path.join(PROJECT_ROOT, ".tmp-cs-policy-pdf-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { filename, bytes } = await syntheticPdf(dir);
  const result = ingestPolicyPdf(meta(filename));
  assert.equal(result.ingestible, true);
  assert.notEqual(result.policy.source_pdf_sha256, result.policy.document_hash);
  assert.match(result.policy.pages[0].page_text_sha256, /^[a-f0-9]{64}$/);
  assert.equal(result.policy.pages[0].pdf_page_index, 1);
  assert.equal(result.report.source_pdf_sha256.length, 64);
  assert.equal(result.source_pdf_bytes.equals(bytes), true);
});

test("persistent corpus restarts with verified exact-version API citations; failures become evidence gaps", async (t) => {
  const dir = fs.mkdtempSync(path.join(PROJECT_ROOT, ".tmp-cs-policy-store-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { filename, bytes } = await syntheticPdf(dir);
  const ingested = ingestPolicyPdf(meta(filename));
  const first = createPolicyCorpusStore({ directory: path.join(dir, "corpus") });
  first.addPolicy(ingested.policy, bytes);
  const restarted = createPolicyCorpusStore({ directory: path.join(dir, "corpus") });
  const api = createPolicyFulltextApi({ authorize: async () => true, getPolicies: async (_request, selected) => restarted.getPolicies(selected) });
  const selected = { insurer: ingested.policy.insurer, policy_name: ingested.policy.policy_name, uin: ingested.policy.uin, version: ingested.policy.version, source_url: ingested.policy.source_url, document_hash: ingested.policy.document_hash };
  const result = await api({ method: "POST", pathname: ROUTE, body: { claim_id: "synthetic", selected_policy: selected, query: "fictional inpatient hospital charges" } });
  assert.equal(result.body.status, "candidates_found");
  assert.equal(result.body.candidates[0].source.source_pdf_sha256, ingested.report.source_pdf_sha256);
  assert.equal(result.body.candidates[0].source.pdf_page_index, 1);
  const pdfPath = path.join(dir, "corpus", `${ingested.policy.corpus_revision_id}.pdf`);
  fs.appendFileSync(pdfPath, "tamper");
  const failed = await api({ method: "POST", pathname: ROUTE, body: { claim_id: "synthetic", selected_policy: selected, query: "fictional inpatient hospital charges" } });
  assert.equal(failed.body.status, "evidence_gap");
  assert.equal(failed.body.reason, "policy_corpus_integrity_failure");
  assert.deepEqual(failed.body.candidates, []);
});

test("blank synthetic PDF page requires OCR and cannot enter the corpus", async (t) => {
  const dir = fs.mkdtempSync(path.join(PROJECT_ROOT, ".tmp-cs-policy-blank-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const doc = await PDFDocument.create(); doc.addPage([612, 792]);
  const filename = path.join(dir, "blank.pdf"); fs.writeFileSync(filename, Buffer.from(await doc.save()));
  const result = ingestPolicyPdf(meta(filename));
  assert.equal(result.ingestible, false);
  assert.equal(result.policy.pages[0].ocr_required, true);
  assert.equal(result.policy.extraction.overall_status, "review_required_not_indexable");
});

test("actual server route serves persisted synthetic corpus after startup", async (t) => {
  const { spawn } = require("node:child_process");
  const { once } = require("node:events");
  const net = require("node:net");
  const temp = fs.mkdtempSync(path.join(PROJECT_ROOT, ".tmp-cs-policy-server-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const pdf = await syntheticPdf(temp);
  const ingested = ingestPolicyPdf(meta(pdf.filename));
  const { createPolicyCorpusStore: makeStore } = require("../src/policy-corpus-store");
  makeStore({ directory: path.join(temp, "corpus") }).addPolicy(ingested.policy, pdf.bytes);
  const portServer = net.createServer(); portServer.listen(0, "127.0.0.1"); await once(portServer, "listening");
  const port = portServer.address().port; await new Promise((resolve) => portServer.close(resolve));
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, AUTH_MODE: "local-demo", PORT: String(port), DATA_DIR: path.join(temp, "app-data"), POLICY_CORPUS_DIR: path.join(temp, "corpus") };
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL; delete env.SIE_OCR_PDF_MODEL; delete env.SIE_OCR_IMAGE_MODEL;
  const child = spawn(process.execPath, ["server.js"], { cwd: PROJECT_ROOT, env, stdio: "ignore" });
  t.after(() => child.kill());
  let ready = false;
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {} await new Promise((resolve) => setTimeout(resolve, 50)); }
  assert.equal(ready, true, "server should start with the synthetic corpus");
  const claimResponse = await fetch(`${base}/api/claims`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale: "en" }) });
  const claim = await claimResponse.json();
  const selected = { insurer: ingested.policy.insurer, policy_name: ingested.policy.policy_name, uin: ingested.policy.uin, version: ingested.policy.version, source_url: ingested.policy.source_url, document_hash: ingested.policy.document_hash };
  const response = await fetch(`${base}/api/policy/retrieve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ claim_id: claim.id, selected_policy: selected, query: "fictional inpatient hospital charges" }) });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.status, "candidates_found");
  assert.equal(result.candidates[0].source.source_pdf_sha256, ingested.report.source_pdf_sha256);
  assert.equal(result.candidates[0].source.document_hash, ingested.report.extracted_text_sha256);
});
