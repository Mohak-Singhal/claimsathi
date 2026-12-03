// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
let proc, base, temp;

async function freePort() {
  const server = net.createServer(); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const port = server.address().port; await new Promise((resolve) => server.close(resolve)); return port;
}
async function request(route, options = {}) {
  const response = await fetch(base + route, { headers: { "content-type": "application/json" }, ...options });
  return { response, body: await response.json() };
}
before(async () => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "claimsathi-phase5a-"));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, AUTH_MODE: "local-demo", PORT: String(port), DATA_DIR: temp };
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL; delete env.SIE_OCR_PDF_MODEL; delete env.SIE_OCR_IMAGE_MODEL;
  proc = spawn(process.execPath, ["server.js"], { env, stdio: "ignore" });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/api/health")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 50)); }
  assert.equal((await fetch(base + "/api/health")).status, 200);
});
after(() => { proc?.kill(); fs.rmSync(temp, { recursive: true, force: true }); });

test("synthetic bill upload creates source-linked review and claimant correction keeps extraction immutable", async () => {
  const billText = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/phase5a/synthetic-hospital-bill.txt"), "utf8");
  const { body: claim } = await request("/api/claims", { method: "POST", body: JSON.stringify({ locale: "en" }) });
  const upload = await request(`/api/claims/${claim.id}/documents`, { method: "POST", body: JSON.stringify({
    name: "synthetic-hospital-bill.txt", mime_type: "text/plain", kind: "hospital_bill", data_base64: Buffer.from(billText).toString("base64"),
  }) });
  assert.equal(upload.response.status, 201);
  const docId = upload.body.id;
  assert.equal(upload.body.bill_review.items.length, 3);
  assert.match(upload.body.bill_review.items[0].source.document_sha256, /^[a-f0-9]{64}$/);
  assert.match(upload.body.bill_review.items[0].source.quote, /^ITEM \| Ward bed occupancy/);
  assert.equal(upload.body.bill_review.items[0].confidence, null);

  const updatedAmount = await request(`/api/claims/${claim.id}/bill-review`, { method: "POST", body: JSON.stringify({
    document_id: docId, expected_review_revision: upload.body.bill_review.review_revision,
    expected_source_sha256: upload.body.sha256,
    expected_extraction_revision: upload.body.bill_review.source_text_sha256,
    decisions: [{ item_id: upload.body.bill_review.items[0].id, action: "correct", description: "Ward bed occupancy", total_rupees: "2501.00" }],
  }) });
  assert.equal(updatedAmount.response.status, 200);
  assert.equal(updatedAmount.body.bill_review.status, "CLAIMANT_REVIEW_PENDING");
  assert.equal(updatedAmount.body.bill_review.items[0].extracted.reported_total_paise, "250000");
  assert.equal(updatedAmount.body.bill_review.items[0].claimant_review.values.reported_total_paise, "250100");
  assert.equal(updatedAmount.body.bill_review.items[0].claimant_review.actor_id, "synthetic-local-demo");

  const rest = upload.body.bill_review.items.slice(1).map((item) => ({ item_id: item.id, action: "confirm" }));
  const final = await request(`/api/claims/${claim.id}/bill-review`, { method: "POST", body: JSON.stringify({ document_id: docId,
    expected_review_revision: updatedAmount.body.bill_review.review_revision,
    expected_source_sha256: upload.body.sha256,
    expected_extraction_revision: upload.body.bill_review.source_text_sha256,
    decisions: rest }) });
  assert.equal(final.response.status, 200);
  assert.equal(final.body.bill_review.status, "DISCREPANCY_HOLD");
  assert.equal(final.body.bill_review.reviewed_reconciliation.discrepancy_paise, "-100");
  const reread = await request(`/api/claims/${claim.id}`);
  assert.equal(reread.body.documents.find((d) => d.id === docId).text_content, billText);
  assert.equal(reread.body.documents.find((d) => d.id === docId).sha256, upload.body.sha256);
});

test("claimant review UI labels extraction as untrusted and keeps an explicit correction action", () => {
  const app = fs.readFileSync(path.join(PROJECT_ROOT, "public/app.js"), "utf8");
  const html = fs.readFileSync(path.join(PROJECT_ROOT, "public/index.html"), "utf8");
  assert.match(app, /Bill line review · claimant confirmation required/);
  assert.match(app, /untrusted extracted suggestions linked to the uploaded source/);
  assert.match(app, /Corrections are stored separately/);
  assert.match(app, /\/bill-review/);
  assert.match(html, /id="upload-status"[^>]*aria-live="polite"/);
});

test("live policy retrieval route returns explicit gap when no licensed wording corpus is configured", async () => {
  const { body: claim } = await request("/api/claims", { method: "POST", body: JSON.stringify({ locale: "en" }) });
  const result = await request("/api/policy/retrieve", { method: "POST", body: JSON.stringify({
    claim_id: claim.id,
    selected_policy: { insurer: "Synthetic Test Insurer", policy_name: "Synthetic Policy", uin: "SYNTH-ONLY", version: "fixture-v1", source_url: "https://example.invalid/synthetic", document_hash: "a".repeat(64) },
    query: "waiting period",
  }) });
  assert.equal(result.response.status, 200);
  assert.equal(result.body.status, "evidence_gap");
  assert.equal(result.body.reason, "exact_policy_wording_unavailable");
  assert.equal(result.body.candidates.length, 0);
});

test("consented OCR review survives a separate structured extractor outage",
 {skip:process.env.CLAIMSATHI_OFFLINE==="1"},async () => {
  const temp2 = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "claimsathi-phase5a-structured-"));
  const port = await freePort();
  const url = "http://127.0.0.1:" + port;
  const env = { ...process.env, AUTH_MODE: "local-demo", PORT: String(port), DATA_DIR: temp2 };
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL;
  // This test explicitly exercises the hosted OCR adapter stub.
  env.CLAIMSATHI_NATIVE_PDF_TEXT = "0";
  const child = spawn(process.execPath, ["--require", "./tests/test-phase5a-provider-stub.js", "server.js"], { cwd: PROJECT_ROOT, env, stdio: "ignore" });
  const post = async (route, data) => {
    const res = await fetch(url + route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    return { status: res.status, body: await res.json() };
  };
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) break;
      try { if ((await fetch(url + "/api/health")).ok) { ready = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 50));
    }
    assert.equal(ready, true, "synthetic stub server must start");
    const claim = await post("/api/claims", { locale: "en" });
    assert.equal(claim.status, 201);
    const pdfBytes = fs.readFileSync(path.join(PROJECT_ROOT, "data/evals/phase5a/synthetic-scan.pdf"));
    const document = await post("/api/claims/" + claim.body.id + "/documents", {
      name: "synthetic-scan.pdf", mime_type: "application/pdf", kind: "hospital_bill",
      data_base64: pdfBytes.toString("base64"),
    });
    assert.equal(document.status, 201);
    const beforeConsent = await post("/api/claims/" + claim.body.id + "/sie-analyze", { processing_consent: false });
    assert.equal(beforeConsent.status, 422);
    const afterConsent = await post("/api/claims/" + claim.body.id + "/sie-analyze", { processing_consent: true });
    assert.equal(afterConsent.status, 200);
    const saved = await fetch(url + "/api/claims/" + claim.body.id).then(r => r.json());
    const bill = saved.documents.find(d => d.id === document.body.id);
    assert.equal(bill.bill_review.items.length, 2);
    assert.equal(bill.bill_review.review_required, true);
    assert.equal(bill.extraction.structured, null);
    assert.equal(bill.extraction.structured_status, "STRUCTURED_EXTRACTION_UNAVAILABLE");
    assert.equal(bill.extraction.ocr_audit.primary.model, "synthetic-pdf-ocr-test-double");
    assert.equal(bill.sha256, require("../src/document-intelligence").sha256(pdfBytes));
    const replay = await post("/api/claims/" + claim.body.id + "/sie-analyze",
      { processing_consent: true });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.cache_hit, true);
    assert.equal(replay.body.documents[0].processing_status, "CACHED_SOURCE_BOUND_RESULT");
    const cached = await fetch(url + "/api/claims/" + claim.body.id).then(r => r.json());
    assert.equal(cached.documents[0].sha256, bill.sha256);
    assert.equal(cached.documents[0].extraction.ocr_config_sha256,
      bill.extraction.ocr_config_sha256);
  } finally {
    child.kill();
    fs.rmSync(temp2, { recursive: true, force: true });
  }
});

test("a retained second OCR reading is shown as escaped raw evidence only", () => {
  const app = fs.readFileSync(path.join(PROJECT_ROOT, "public/app.js"), "utf8");
  assert.match(app, /data-retry-candidates/);
  assert.match(app, /Second OCR reading/);
  assert.ok(app.includes('class="retry-candidate-text"'),
    "candidate text must render in a preformatted evidence block");
  assert.match(app, /esc\(String\(candidate\.text \|\| ""\)\.slice\(0, 4000\)\)/,
    "candidate text is escaped before rendering, never injected as markup");
  assert.ok(app.includes("#sie-consent"),
    "a retry still requires explicit processing consent in the UI");
});

test("OCR quality holds explain rescan and manual-review choices, without a payable estimate", () => {
  const app = fs.readFileSync(path.join(PROJECT_ROOT, "public/app.js"), "utf8");
  assert.match(app, /quality_hold\?\.status === "RESCAN_REQUIRED"/);
  assert.match(app, /upload a clearer full-resolution scan/i);
  assert.match(app, /No extracted amounts were inferred/);
});
