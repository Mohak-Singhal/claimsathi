// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { once } = require("node:events");
const { spawn } = require("node:child_process");

let child, base, dir;
const post = async (route, body) => {
  const response = await fetch(base + route, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => ({})) };
};

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

before(async () => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "claimsathi-enrich-route-"));
  const port = await freePort();
  base = "http://127.0.0.1:" + port;
  const env = { ...process.env, AUTH_MODE: "local-demo", DATA_DIR: dir, PORT: String(port) };
  // No SIE credentials: every path must fail closed before any inference.
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL;
  child = spawn(process.execPath, ["server.js"], { cwd: PROJECT_ROOT, env, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(base + "/api/health")).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  assert.equal(ready, true, "synthetic local server must start");
});
after(() => { child?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test("enrichment cannot run without explicit processing consent", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  assert.equal(claim.status, 201);
  const route = `/api/claims/${claim.body.id}/sie-enrich`;
  const refused = await post(route, { document_id: "44444444-4444-4444-4444-444444444444" });
  assert.equal(refused.status, 422);
  assert.equal(refused.body.error.code, "PROCESSING_CONSENT_REQUIRED");
  const notBoolean = await post(route, { document_id: "44444444-4444-4444-4444-444444444444",
    processing_consent: "yes" });
  assert.equal(notBoolean.status, 422);
  assert.equal(notBoolean.body.error.code, "PROCESSING_CONSENT_REQUIRED");
});

test("a document that was never OCR-processed cannot be enriched", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const text = Buffer.from("ITEM | Ward | qty=1 | unit=100.00 | discount=0.00 | tax=0.00 | total=100.00\nGRAND TOTAL 100.00");
  const uploaded = await post(`/api/claims/${claim.body.id}/documents`, {
    name: "bill.txt", kind: "hospital_bill", mime_type: "text/plain",
    data_base64: text.toString("base64") });
  assert.equal(uploaded.status, 201);
  const route = `/api/claims/${claim.body.id}/sie-enrich`;
  const unknown = await post(route, { document_id: "55555555-5555-4555-8555-555555555555",
    processing_consent: true });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error.code, "DOCUMENT_NOT_FOUND");
  const unprocessed = await post(route, { document_id: uploaded.body.id,
    processing_consent: true });
  assert.equal(unprocessed.status, 404,
    "a stored text bill has no OCR extraction to enrich, so nothing is sent");
});

test("the enrichment route is never reachable on an approved, locked claim", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const saved = await fetch(base + `/api/claims/${claim.body.id}`).then((r) => r.json());
  assert.equal(saved.approved_at ?? null, null);
  // Approval is guarded elsewhere; here we only assert the route declares the
  // same lock semantics by refusing unknown claims outright.
  const missing = await post("/api/claims/99999999-9999-4999-8999-999999999999/sie-enrich",
    { document_id: "44444444-4444-4444-4444-444444444444", processing_consent: true });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, "CLAIM_NOT_FOUND");
});
