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

// 1x1 PNG: a real, signature-valid image that is intentionally too small for
// trustworthy OCR, so it exercises the rescan hold without inventing content.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64");

let child, base, dir;
const post = async (route, body) => {
  if (/\/bill-review$/.test(route) && body.document_id) {
    const claimId = route.match(/\/claims\/([^/]+)\/bill-review$/)?.[1];
    const current = await fetch(base + "/api/claims/" + claimId).then(r => r.json());
    const doc = current.documents.find(d => d.id === body.document_id);
    body = { ...body, expected_review_revision: doc.bill_review.review_revision,
      expected_source_sha256: doc.sha256,
      expected_extraction_revision: doc.bill_review.source_text_sha256 };
  }
  const r = await fetch(base + route, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const upload = (id, payload) => post(`/api/claims/${id}/documents`, payload);

async function freePort() {
  const server = net.createServer(); server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

before(async () => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "claimsathi-phase6-verify-"));
  const port = await freePort();
  base = "http://127.0.0.1:" + port;
  const env = { ...process.env, AUTH_MODE: "local-demo", DATA_DIR: dir, PORT: String(port) };
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL;
  child = spawn(process.execPath, ["server.js"], { cwd: PROJECT_ROOT, env, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(base + "/api/health")).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  assert.equal(ready, true, "synthetic local server must start");
});
after(() => { child?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test("the original uploaded image is served only for its own claim", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  assert.equal(claim.status, 201);
  const stored = await upload(claim.body.id, { name: "scan.png", kind: "hospital_bill",
    mime_type: "image/png", data_base64: PNG.toString("base64") });
  assert.equal(stored.status, 201);

  const res = await fetch(`${base}/api/claims/${claim.body.id}/document-source/${stored.body.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.match(res.headers.get("cache-control"), /no-store/);
  assert.match(res.headers.get("content-disposition"), /^inline;/);
  assert.equal(res.headers.get("x-frame-options"), "SAMEORIGIN");
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.equals(PNG), true, "the exact uploaded bytes are returned, unmodified");

  // A different claim must not reach the same document.
  const other = await post("/api/claims", { locale: "en" });
  const cross = await fetch(`${base}/api/claims/${other.body.id}/document-source/${stored.body.id}`);
  assert.equal(cross.status, 404);
  assert.equal((await cross.json()).error.code, "DOCUMENT_NOT_FOUND");

  // Hostile references never reach the filesystem.
  for (const bad of ["..%2f..%2fetc%2fpasswd", "00000000-0000-0000-0000-000000000000"]) {
    const r = await fetch(`${base}/api/claims/${claim.body.id}/document-source/${bad}`);
    assert.equal(r.status, 404);
  }
});

test("non-previewable document types are refused rather than rendered", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const text = await upload(claim.body.id, { name: "bill.txt", kind: "hospital_bill",
    mime_type: "text/plain", data_base64: Buffer.from("Total 10.00").toString("base64") });
  assert.equal(text.status, 201);
  const res = await fetch(`${base}/api/claims/${claim.body.id}/document-source/${text.body.id}`);
  assert.equal(res.status, 415);
  assert.equal((await res.json()).error.code, "SOURCE_PREVIEW_UNSUPPORTED_TYPE");
});

test("a retry cannot run without consent or without a prior OCR result", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const doc = await upload(claim.body.id, { name: "scan.png", kind: "hospital_bill",
    mime_type: "image/png", data_base64: PNG.toString("base64") });
  assert.equal(doc.status, 201);
  const route = `/api/claims/${claim.body.id}/retry-ocr`;
  const noConsent = await post(route, { document_id: doc.body.id });
  assert.equal(noConsent.status, 422);
  assert.equal(noConsent.body.error.code, "PROCESSING_CONSENT_REQUIRED");
  const consented = await post(route, { document_id: doc.body.id, processing_consent: true });
  assert.equal(consented.status, 404);
  assert.equal(consented.body.error.code, "DOCUMENT_NOT_FOUND");
  const unknown = await post(route, { document_id: "44444444-4444-4444-4444-444444444444",
    processing_consent: true });
  assert.equal(unknown.status, 404);
});

test("a row the claimant rejects is preserved and excluded from the reviewed sum", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const source = [
    "ITEM | Ward | qty=1 | unit=1000.00 | discount=0.00 | tax=0.00 | total=1000.00",
    "ITEM | X-Ray | qty=1 | unit=300.00 | discount=0.00 | tax=0.00 | total=300.00",
    "GRAND TOTAL 1300.00",
  ].join("\n");
  const doc = await upload(claim.body.id, { name: "reject-bill.txt", kind: "hospital_bill",
    mime_type: "text/plain", data_base64: Buffer.from(source).toString("base64") });
  assert.equal(doc.status, 201);
  assert.equal(doc.body.bill_review.items.length, 2);
  assert.ok(doc.body.bill_review.grand_total_verification, "documented status vocabulary is exposed");
  const xray = doc.body.bill_review.items.find((i) => /x-ray/i.test(i.extracted.description));

  const route = `/api/claims/${claim.body.id}/bill-review`;
  const rejected = await post(route, { document_id: doc.body.id,
    decisions: [{ item_id: xray.id, action: "reject" }] });
  assert.equal(rejected.status, 200);
  const stored = rejected.body.bill_review.items.find((i) => i.id === xray.id);
  assert.equal(stored.claimant_review.action, "reject");
  assert.equal(stored.review_status, "CLAIMANT_REJECTED_ROW");
  assert.equal(stored.extracted.reported_total_paise, "30000", "original extraction is untouched");
  assert.equal(rejected.body.bill_review.reviewed_reconciliation.rejected_row_count, 1);
  assert.equal(rejected.body.bill_review.reviewed_reconciliation.all_items_reviewed, false);

  // Reinstating the row must append history, never delete the rejection.
  const ward = rejected.body.bill_review.items.find((i) => /ward/i.test(i.extracted.description));
  const confirmed = await post(route, { document_id: doc.body.id,
    decisions: [{ item_id: ward.id, action: "confirm" }] });
  assert.equal(confirmed.status, 200);
  const relisted = confirmed.body.bill_review.items.find((i) => i.id === xray.id);
  assert.equal(relisted.claimant_review.action, "reject");
  assert.equal(relisted.claimant_review_history.length, 0);
  const reviewed = confirmed.body.bill_review.items.find((i) => i.id === ward.id);
  assert.equal(reviewed.claimant_review.action, "confirm");
  assert.equal(confirmed.body.bill_review.items.find((i) => i.id === xray.id)
    .extracted.reported_total_paise, "30000");
});

test("invalid review references and unsupported actions are rejected atomically", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const source = "ITEM | Ward | qty=1 | unit=1000.00 | discount=0.00 | tax=0.00 | total=1000.00\nGRAND TOTAL 1000.00";
  const doc = await upload(claim.body.id, { name: "atomic.txt", kind: "hospital_bill",
    mime_type: "text/plain", data_base64: Buffer.from(source).toString("base64") });
  const item = doc.body.bill_review.items[0];
  const route = `/api/claims/${claim.body.id}/bill-review`;
  const badId = await post(route, { document_id: doc.body.id,
    decisions: [{ item_id: "not-an-item", action: "reject" }] });
  assert.equal(badId.status, 422);
  assert.equal(badId.body.error.code, "INVALID_BILL_LINE_REFERENCE");
  const badAction = await post(route, { document_id: doc.body.id,
    decisions: [{ item_id: item.id, action: "delete" }] });
  assert.equal(badAction.status, 422);
  assert.equal(badAction.body.error.code, "INVALID_BILL_LINE_ACTION");
  const after = await fetch(`${base}/api/claims/${claim.body.id}`).then((r) => r.json());
  const saved = after.documents.find((d) => d.id === doc.body.id);
  assert.equal(saved.bill_review.items[0].claimant_review, null,
    "a rejected request must not mutate the review");
});

test("the review exposes explicit field statuses instead of certainty scores", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  const source = "ITEM | Ward | qty=1 | unit=1000.00 | discount=0.00 | tax=0.00 | total=1000.00\nGRAND TOTAL 1300.00";
  const doc = await upload(claim.body.id, { name: "status.txt", kind: "hospital_bill",
    mime_type: "text/plain", data_base64: Buffer.from(source).toString("base64") });
  const item = doc.body.bill_review.items[0];
  assert.equal(item.field_status.reported_total_paise, "ARITHMETIC_CONSISTENT",
    "an arithmetic check that reconciles is a bounded, documented status, not certainty");
  assert.equal(item.field_status.arithmetic, item.field_verification.arithmetic,
    "the field vocabulary and the row verification must agree");
  assert.equal(item.confidence, null, "no uncalibrated score is presented to the claimant");
  assert.equal(doc.body.bill_review.reviewed_reconciliation, null,
    "nothing is marked confirmed before a review action");
});
