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
async function freePort() {
  const server = net.createServer(); server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve)); return port;
}
async function post(route, body) {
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
  return { status: r.status, body: await r.json() };
}
before(async () => {
  dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "claimsathi-ocr-field-api-"));
  const port = await freePort();
  base = "http://127.0.0.1:" + port;
  const env = { ...process.env, AUTH_MODE: "local-demo", DATA_DIR: dir, PORT: String(port) };
  delete env.SIE_API_KEY; delete env.SIE_BASE_URL;
  child = spawn(process.execPath, ["server.js"], { cwd: PROJECT_ROOT, env, stdio: "ignore" });
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(base + "/api/health")).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  assert.equal(ready, true, "synthetic local server must start");
});
after(() => { child?.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

test("end-to-end six-field claimant review preserves uploaded source and original OCR", async () => {
  const claim = await post("/api/claims", { locale: "en" });
  assert.equal(claim.status, 201);
  const source = "ITEM | Ward | qty=2 | unit=500.00 | discount=0.00 | tax=0.00 | total=1000.00\nGRAND TOTAL 900.00";
  const upload = await post("/api/claims/" + claim.body.id + "/documents", {
    name: "synthetic-ward-bill.txt", kind: "hospital_bill",
    mime_type: "text/plain", data_base64: Buffer.from(source).toString("base64")
  });
  assert.equal(upload.status, 201);
  assert.equal(upload.body.bill_review.items.length, 1);
  const item = upload.body.bill_review.items[0];
  const route = "/api/claims/" + claim.body.id + "/bill-review";
  const invalid = await post(route, { document_id: upload.body.id,
    decisions: [{ item_id: item.id, action: "correct", description: "Ward",
      quantity: "2", unit_price_rupees: "450.001",
      discount_rupees: "0.00", tax_rupees: "0.00", total_rupees: "900.00" }] });
  assert.equal(invalid.status, 422);
  const corrected = await post(route, { document_id: upload.body.id,
    decisions: [{ item_id: item.id, action: "correct", description: "Ward",
      quantity: "2", unit_price_rupees: "450.00",
      discount_rupees: "0.00", tax_rupees: "0.00", total_rupees: "900.00" }] });
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.bill_review.items[0].extracted.unit_price_paise, "50000");
  assert.equal(corrected.body.bill_review.items[0].claimant_review.values.unit_price_paise, "45000");
  assert.equal(corrected.body.bill_review.items[0].reviewed_line_verification.status,
    "ARITHMETIC_CONSISTENT");
  assert.equal(corrected.body.bill_review.status, "RECONCILED_AFTER_CLAIMANT_REVIEW");
  assert.equal(corrected.body.bill_review.reviewed_reconciliation.claimant_confirmed_not_independently_verified, true);
  const reread = await fetch(base + "/api/claims/" + claim.body.id).then(r => r.json());
  const saved = reread.documents.find(d => d.id === upload.body.id);
  assert.equal(saved.text_content, source);
  assert.equal(saved.sha256, upload.body.sha256);
  assert.equal(saved.bill_review.items[0].claimant_review.actor_id, "synthetic-local-demo");
});
test("HTTP manual row addition is claimant-attributed and source-review held", async () => {
  const claim=await post("/api/claims",{locale:"en"});
  assert.equal(claim.status,201);
  const source="ITEM | Ward | qty=1 | unit=1000.00 | discount=0.00 | tax=0.00 | total=1000.00\nGRAND TOTAL 1300.00";
  const upload=await post("/api/claims/"+claim.body.id+"/documents",{
    name:"synthetic-missing-row.txt",kind:"hospital_bill",mime_type:"text/plain",
    data_base64:Buffer.from(source).toString("base64")
  });
  assert.equal(upload.status,201);
  const route="/api/claims/"+claim.body.id+"/bill-review";
  const manual={source_page:1,source_image_checked:true,description:"X-ray",
    quantity:"1",unit_price_rupees:"300.00",discount_rupees:"0.00",
    tax_rupees:"0.00",total_rupees:"300.00"};
  const bad=await post(route,{document_id:upload.body.id,decisions:[],
    new_items:[{...manual,source_image_checked:false}]});
  assert.equal(bad.status,422);
  assert.equal(bad.body.error?.code,"INVALID_MANUAL_BILL_LINE");
  const written=await post(route,{document_id:upload.body.id,decisions:[],
    new_items:[manual]});
  assert.equal(written.status,200);
  assert.equal(written.body.bill_review.items.length,2);
  const added=written.body.bill_review.items[1];
  assert.equal(added.extracted.reported_total_paise,null);
  assert.equal(added.claimant_review.values.reported_total_paise,"30000");
  assert.equal(added.claimant_review.actor_id,"synthetic-local-demo");
  assert.equal(added.source.source_reference_mode,"CLAIMANT_ATTESTED_PAGE_NOT_INDEPENDENTLY_VERIFIED");
  const reviewed=await post(route,{document_id:upload.body.id,
    decisions:[{item_id:upload.body.bill_review.items[0].id,action:"confirm"}]});
  assert.equal(reviewed.status,200);
  assert.equal(reviewed.body.bill_review.reviewed_reconciliation.discrepancy_paise,"0");
  assert.equal(reviewed.body.bill_review.status,"SOURCE_REVIEW_REQUIRED");
  assert.equal(reviewed.body.bill_review.review_required,true);
  const persisted=await fetch(base+"/api/claims/"+claim.body.id).then(r=>r.json());
  const sourceSaved=persisted.documents.find(x=>x.id===upload.body.id);
  assert.equal(sourceSaved.text_content,source);
  assert.equal(sourceSaved.sha256,upload.body.sha256);
});
