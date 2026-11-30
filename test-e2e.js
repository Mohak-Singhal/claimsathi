"use strict";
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
  const s = net.createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
async function request(route, options = {}) {
  const res = await fetch(base + route, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const body = await res.json();
  return { res, body };
}
before(async () => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), "claimsathi-test-"));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ["server.js"], {
    env: { ...process.env, PORT: String(port), DATA_DIR: temp },
    stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(base + "/api/health")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal((await fetch(base + "/api/health")).status, 200);
});
after(() => {
  proc?.kill();
  fs.rmSync(temp, { recursive: true, force: true });
});
test("new cases persist and unsupported cases ask questions instead of guessing", async () => {
  const { res, body: c } = await request("/api/claims", {
    method: "POST",
    body: JSON.stringify({ locale: "hi", intake_text: "अस्पताल में भर्ती थे" }),
  });
  assert.equal(res.status, 201);
  assert.equal(c.status, "INTAKE");
  const out = await request(`/api/claims/${c.id}/process`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(out.body.status, "NEEDS_CLARIFICATION");
  assert.ok(
    out.body.questions.some((q) => q.field === "policy_number_and_uin"),
  );
  assert.ok(out.body.findings.some((f) => f.status === "hold"));
  const blocked = await request(`/api/claims/${c.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(blocked.res.status, 409);
});
test("uploads validate type and signature", async () => {
  const { body: c } = await request("/api/claims", {
    method: "POST",
    body: JSON.stringify({ locale: "en" }),
  });
  const wrong = await request(`/api/claims/${c.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "bill.pdf",
      mime_type: "application/pdf",
      kind: "hospital_bill",
      data_base64: Buffer.from("not a pdf").toString("base64"),
    }),
  });
  assert.equal(wrong.res.status, 415);
  const ok = await request(`/api/claims/${c.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "bill.txt",
      mime_type: "text/plain",
      kind: "hospital_bill",
      data_base64: Buffer.from("Synthetic bill total INR 100.00").toString(
        "base64",
      ),
    }),
  });
  assert.equal(ok.res.status, 201);
  assert.match(ok.body.sha256, /^[a-f0-9]{64}$/);
});
test("complete synthetic case can be explicitly approved and exported", async () => {
  const { res, body: c } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  assert.equal(res.status, 201);
  assert.equal(c.status, "READY_FOR_REVIEW");
  assert.equal(c.documents.length, 4);
  const approval = await request(`/api/claims/${c.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(approval.body.status, "USER_APPROVED");
  const pack = await request(`/api/claims/${c.id}/package`);
  assert.equal(pack.body.status, "PACKAGE_EXPORTED");
  assert.ok(pack.body.audit.some((e) => e.action === "user_approved"));
  assert.ok(pack.body.audit.some((e) => e.action === "package_exported"));
});
test("case records and document files remain separated by case id", async () => {
  const a = await request("/api/claims", {
    method: "POST",
    body: JSON.stringify({ locale: "en" }),
  });
  const b = await request("/api/claims", {
    method: "POST",
    body: JSON.stringify({ locale: "hi" }),
  });
  const doc = await request(`/api/claims/${a.body.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "receipt.txt",
      mime_type: "text/plain",
      kind: "payment_receipt",
      data_base64: Buffer.from("Paid INR 20").toString("base64"),
    }),
  });
  assert.equal(doc.res.status, 201);
  const claimB = await request(`/api/claims/${b.body.id}`);
  assert.equal(claimB.body.documents.length, 0);
  assert.notEqual(a.body.id, b.body.id);
});

test("financial inputs reject excess precision and approval is immutable and idempotent", async () => {
  const { body: badCase } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  await request(`/api/claims/${badCase.id}/answers`, {
    method: "POST",
    body: JSON.stringify({ paid_rupees: "48500.001" }),
  });
  const held = await request(`/api/claims/${badCase.id}/process`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(held.body.status, "NEEDS_CLARIFICATION");
  assert.equal(held.body.findings[0].status, "hold");

  const { body: goodCase } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  const route = `/api/claims/${goodCase.id}/approval`;
  const approval = await request(route, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  const retry = await request(route, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(retry.body.approved_at, approval.body.approved_at);
  const mutation = await request(`/api/claims/${goodCase.id}/answers`, {
    method: "POST",
    body: JSON.stringify({ hospital: "Changed after approval" }),
  });
  assert.equal(mutation.res.status, 409);
  await request(`/api/claims/${goodCase.id}/package`);
  const exported = await request(`/api/claims/${goodCase.id}/package`);
  assert.equal(
    exported.body.audit.filter((e) => e.action === "package_exported").length,
    1,
  );
});
