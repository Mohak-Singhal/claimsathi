// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { PDFDocument } = require("pdf-lib");
const { prepareInsurerClaimForm } = require("../src/insurer-form");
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
test("all server responses include baseline privacy and browser security headers", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.match(res.headers.get("content-security-policy"), /frame-ancestors 'none'/);
});
test("SIE status is explicit and local demo does not silently send files", async () => {
  const status = await request("/api/sie/status");
  assert.equal(status.body.configured, false);
  assert.equal(status.body.ready, false);
  const { body: c } = await request("/api/claims", { method: "POST", body: "{}" });
  const noConsent = await request(`/api/claims/${c.id}/sie-analyze`, {
    method: "POST",
    body: JSON.stringify({ processing_consent: false }),
  });
  assert.equal(noConsent.res.status, 422);
  assert.equal(noConsent.body.error.code, "PROCESSING_CONSENT_REQUIRED");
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
test("source evidence API anchors literal bill/schedule excerpts and requires a separate human crosscheck", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const schedule = c.documents.find((d) => d.kind === "policy_schedule");
  const entry = {
    fact_key: "hospital.actual_room_daily_rate",
    value: "48500.00", source_quote: "Total: INR 48500.00",
    source_document_id: bill.id, source_sha256: bill.sha256,
    claimant_acknowledged: true,
  };
  const recorded = await request(`/api/claims/${c.id}/source-evidence`, {
    method: "POST", body: JSON.stringify(entry),
  });
  assert.equal(recorded.res.status, 200);
  assert.equal(recorded.body.status, "AWAITING_HUMAN_CROSSCHECK");
  assert.equal(recorded.body.record.source_text_anchor, "EXACT_TEXT_MATCHED_NOT_AUTHENTICATED");
  assert.equal(recorded.body.review.estimated_payable_paise, null);
  assert.equal(recorded.body.review.qualified_insurance_signoff, false);
  const stale = await request(`/api/claims/${c.id}/source-evidence-review`, {
    method: "POST", body: JSON.stringify({
      fact_key: entry.fact_key, record_id: "outdated", reviewer_role: "claimant",
      decision: "matches_source", reviewer_note: "The quoted bill amount appears in the original text.",
    }),
  });
  assert.equal(stale.res.status, 422);
  assert.equal(stale.body.code, "STALE_FACT_REVISION");
  const checked = await request(`/api/claims/${c.id}/source-evidence-review`, {
    method: "POST", body: JSON.stringify({
      fact_key: entry.fact_key, record_id: recorded.body.record.record_id,
      reviewer_role: "claimant", decision: "matches_source",
      reviewer_note: "Compared the amount against the uploaded text line.",
    }),
  });
  assert.equal(checked.res.status, 200);
  assert.equal(checked.body.status, "HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED");
  assert.equal(checked.body.record.reviewer.credential_verified, false);
  assert.equal(checked.body.review.qualified_insurance_signoff, false);
  assert.equal(checked.body.review.estimated_payable_paise, null);
  const source = await request(`/api/claims/${c.id}/source-evidence`, {
    method: "POST", body: JSON.stringify({
      fact_key: "schedule.room_limit", value: "2026-12-31",
      source_quote: "Policy Period: 2026-01-01 to 2026-12-31",
      source_document_id: schedule.id, source_sha256: schedule.sha256,
      claimant_acknowledged: true,
    }),
  });
  assert.equal(source.res.status, 200);
  assert.equal(source.body.status, "AWAITING_HUMAN_CROSSCHECK");
  const persisted = await request(`/api/claims/${c.id}`);
  assert.equal(persisted.body.source_evidence_review.items.length, 2);
  assert.ok(persisted.body.audit.some((x) => x.action === "source_evidence_human_crosschecked"));
  assert.equal(persisted.body.financial_rule_readiness.estimated_payable_paise, null);
  const changed = await request(`/api/claims/${c.id}/answers`, {
    method: "POST", body: JSON.stringify({ uin: "HDFHLIP26058V082526" }),
  });
  assert.equal(changed.res.status, 200);
  assert.equal(changed.body.financial_context, undefined, "UIN changes revoke any prior source-fact crosscheck");
  assert.equal(changed.body.source_evidence_review.status, "POLICY_IDENTITY_HOLD");
  const blocked = await request(`/api/claims/${c.id}/source-evidence`, {
    method: "POST", body: JSON.stringify(entry),
  });
  assert.equal(blocked.res.status, 422);
  assert.equal(blocked.body.code, "POLICY_IDENTITY_HOLD");
});
test("source evidence API blocks tampering, unqualified reviewer claims, and approved cases", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const base = {
    fact_key: "hospital.actual_room_daily_rate",value: "48500.00",
    source_quote: "Total: INR 48500.00",source_document_id: bill.id,
    source_sha256: "f".repeat(64),claimant_acknowledged:true,
  };
  const tampered = await request(`/api/claims/${c.id}/source-evidence`, {
    method: "POST", body: JSON.stringify(base),
  });
  assert.equal(tampered.res.status, 422);
  assert.equal(tampered.body.code, "SOURCE_ID_KIND_OR_HASH_MISMATCH");
  const qualified = await request(`/api/claims/${c.id}/source-evidence`, {
    method: "POST", body: JSON.stringify({
      ...base,source_sha256:bill.sha256,fact_key:"review.human_applicability_opinion",
    }),
  });
  assert.equal(qualified.res.status, 422);
  assert.equal(qualified.body.code, "QUALIFIED_REVIEW_NOT_SUPPORTED");
  const { body: ready } = await request("/api/demo", { method: "POST", body: "{}" });
  const approval = await request(`/api/claims/${ready.id}/approval`, {
    method: "POST", body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(approval.res.status, 200);
  const locked = await request(`/api/claims/${ready.id}/source-evidence`, {
    method: "POST", body: JSON.stringify(base),
  });
  assert.equal(locked.res.status, 409);
  assert.equal(locked.body.error.code, "CLAIM_LOCKED");
});

test("source evidence detects tampered original uploaded bytes, not just stale SHA metadata", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const entry = {
    fact_key:"hospital.actual_room_daily_rate", value:"48500.00",
    source_quote:"Total: INR 48500.00", source_document_id:bill.id,
    source_sha256:bill.sha256, claimant_acknowledged:true,
  };
  const initial = await request(`/api/claims/${c.id}/source-evidence`, {
    method:"POST",body:JSON.stringify(entry),
  });
  assert.equal(initial.res.status,200);
  fs.writeFileSync(path.join(temp,"files",c.id,bill.id), "TAMPERED SYNTHETIC FILE");
  const tampered = await request(`/api/claims/${c.id}/source-evidence`, {
    method:"POST",body:JSON.stringify(entry),
  });
  assert.equal(tampered.res.status,422);
  assert.equal(tampered.body.code,"SOURCE_FILE_INTEGRITY_HOLD");
  const cross = await request(`/api/claims/${c.id}/source-evidence-review`, {
    method:"POST",body:JSON.stringify({
      fact_key:entry.fact_key, record_id:initial.body.record.record_id,
      decision:"matches_source", reviewer_role:"claimant",
      reviewer_note:"Matched to the original uploaded text before it was changed.",
    }),
  });
  assert.equal(cross.res.status,422);
  assert.equal(cross.body.code,"SOURCE_FILE_INTEGRITY_HOLD");
  const stored = await request(`/api/claims/${c.id}`);
  assert.equal(stored.body.financial_context.facts[entry.fact_key].status,"AWAITING_HUMAN_CROSSCHECK");
  assert.equal(stored.body.source_evidence_review.estimated_payable_paise,null);
});

test("financial scenario API computes hypothetical paise arithmetic but never a payable amount", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const schedule = c.documents.find((d) => d.kind === "policy_schedule");
  const src = { document_id: schedule.id, source_sha256: schedule.sha256 };
  const input = {
    acknowledge_hypothetical_only: true,
    base_rupees: "1000.00",
    base_source: { document_id: bill.id, source_sha256: bill.sha256 },
    stages: [
      { operation: "CAP", rule_id: "HDFC-OS-FIN-ROOM-01", amount_rupees: "800.00", source: src },
      { operation: "DEDUCTIBLE", rule_id: "HDFC-OS-FIN-AGG-DED-01", amount_rupees: "100.00", source: src },
      { operation: "COPAY", rule_id: "HDFC-OS-FIN-COPAY-01", rate_percent: "10.00", source: src },
    ],
  };
  const good = await request(`/api/claims/${c.id}/financial-scenario`, { method: "POST", body: JSON.stringify(input) });
  assert.equal(good.res.status, 200);
  assert.equal(good.body.illustrative_remaining_paise, "63000");
  assert.equal(good.body.policy_order_verified, false);
  assert.equal(good.body.estimated_payable_paise, null);
  assert.equal(good.body.insurer_approved_settlement_paise, null);
  const saved = await request(`/api/claims/${c.id}`);
  assert.equal(saved.body.financial_scenario.steps.length, 3);
  assert.ok(saved.body.audit.some((event) => event.action === "hypothetical_financial_arithmetic_reviewed"));
  const bad = await request(`/api/claims/${c.id}/financial-scenario`, {
    method: "POST", body: JSON.stringify({ ...input, stages: [
      { ...input.stages[0], source: { ...src, source_sha256: "f".repeat(64) }},
    ] }),
  });
  assert.equal(bad.res.status, 422);
  assert.equal(bad.body.code, "STAGE_SCHEDULE_REFERENCE_INVALID");
  assert.deepEqual(bad.body.steps, []);
  const stored = await request(`/api/claims/${c.id}`);
  assert.equal(stored.body.financial_scenario.illustrative_remaining_paise, "63000");
  const changed = await request(`/api/claims/${c.id}/answers`, {
    method: "POST", body: JSON.stringify({ total_bill_rupees: "1000.01" }),
  });
  assert.equal(changed.res.status, 200);
  assert.equal(changed.body.financial_scenario, undefined, "changing facts must invalidate prior illustrative arithmetic");
});
test("financial scenario API refuses wrong policy UIN and approved cases", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const sched = c.documents.find((d) => d.kind === "policy_schedule");
  const input = {
    acknowledge_hypothetical_only: true, base_rupees: "1.00",
    base_source: { document_id: bill.id, source_sha256: bill.sha256 },
    stages: [{ operation: "COPAY", rule_id: "HDFC-OS-FIN-COPAY-01", rate_percent: "10.00", source: { document_id: sched.id, source_sha256: sched.sha256 }}],
  };
  const changed = await request(`/api/claims/${c.id}/answers`, {
    method: "POST", body: JSON.stringify({ uin: "HDFHLIP26058V082526" }),
  });
  assert.equal(changed.res.status, 200);
  const unsupported = await request(`/api/claims/${c.id}/financial-scenario`, {
    method: "POST", body: JSON.stringify(input),
  });
  assert.equal(unsupported.res.status, 422);
  assert.equal(unsupported.body.code, "POLICY_IDENTITY_HOLD");
  const { body: approvedCase } = await request("/api/demo", { method: "POST", body: "{}" });
  const approval = await request(`/api/claims/${approvedCase.id}/approval`, {
    method: "POST", body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(approval.res.status, 200);
  const locked = await request(`/api/claims/${approvedCase.id}/financial-scenario`, {
    method: "POST", body: JSON.stringify(input),
  });
  assert.equal(locked.res.status, 409);
  assert.equal(locked.body.error.code, "CLAIM_LOCKED");
});

test("legacy financial rule contracts are version-isolated and abstain from claim payments", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const readiness = c.financial_rule_readiness;
  assert.equal(readiness.status, "REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED");
  assert.equal(readiness.policy_uin, "HDFHLIP25041V062425");
  assert.equal(readiness.rules.length, 9);
  assert.equal(readiness.estimated_payable_paise, null);
  assert.ok(readiness.rules.every((r) => r.rule_execution_allowed === false && r.approved_amount_paise === null));
  const verifiedSource = readiness.rules.find((r) => r.rule_id === "HDFC-OS-FIN-ROOM-01").source_reference;
  assert.equal(verifiedSource.policy_schedule_document_id, c.documents.find((d) => d.kind === "policy_schedule").id);
  assert.match(verifiedSource.source_sha256, /^[a-f0-9]{64}$/);
  const changed = await request(`/api/claims/${c.id}/answers`, {
    method: "POST", body: JSON.stringify({ uin: "HDFHLIP26058V082526" }),
  });
  assert.equal(changed.res.status, 200);
  const processed = await request(`/api/claims/${c.id}/process`, {
    method: "POST", body: "{}",
  });
  assert.equal(processed.body.financial_rule_readiness.status, "POLICY_IDENTITY_HOLD");
  assert.deepEqual(processed.body.financial_rule_readiness.rules, []);
  assert.equal(processed.body.financial_rule_readiness.source_url, null);
});

test("initial waiting period is source-backed and never issues a denial", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  assert.equal(c.waiting_period_screen.assessment, "NEEDS_CLARIFICATION");
  assert.equal(c.waiting_period_screen.policy_decision, null);
  const saved = await request(`/api/claims/${c.id}/answers`, {
    method: "POST", body: JSON.stringify({
      first_policy_commencement_date: "2026-01-01", admission_date: "2026-01-20", discharge_date: "2026-01-24", treatment_cause: "illness",
    }),
  });
  assert.equal(saved.res.status, 200);
  const processed = await request(`/api/claims/${c.id}/process`, { method: "POST", body: "{}" });
  assert.equal(processed.res.status, 200);
  assert.equal(processed.body.waiting_period_screen.date_window, "within_first_30_calendar_days");
  assert.equal(processed.body.waiting_period_screen.elapsed_days, 19);
  assert.equal(processed.body.waiting_period_screen.assessment, "REQUIRES_PROFESSIONAL_REVIEW");
  assert.equal(processed.body.waiting_period_screen.policy_decision, null);
  assert.equal(processed.body.waiting_period_screen.estimated_payable_paise, null);
  assert.equal(processed.body.waiting_period_screen.clause_reference.page, 30);
  assert.equal(processed.body.status, "READY_FOR_REVIEW", "review screen does not convert M1 document completeness into insurance adjudication");
});

test("financial ledger reconciles claimant-confirmed bill lines without policy settlement", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const lineItems = [
    { id: "EXP-1", description: "OT CHGS", amount_rupees: "45000.00", source_document_id: bill.id },
    { id: "EXP-2", description: "RMO VIS CHG", amount_rupees: "3500.00", source_document_id: bill.id },
  ];
  const response = await request(`/api/claims/${c.id}/financial-ledger`, {
    method: "POST",
    body: JSON.stringify({ confirmed_line_items: lineItems, prior_reimbursement_rupees: "1000.01" }),
  });
  assert.equal(response.res.status, 200);
  assert.equal(response.body.line_item_reconciliation, "exact");
  assert.equal(response.body.confirmed_line_item_sum_paise, "4850000");
  assert.equal(response.body.arithmetical_balance_after_prior_reimbursement_paise, "4749999");
  assert.equal(response.body.preliminary_estimated_payable_paise, null);
  assert.equal(response.body.verified_remaining_coverage_paise, null);
  const persisted = await request(`/api/claims/${c.id}`);
  assert.equal(persisted.body.financial_ledger.entries.length, 2);

  const missing = await request(`/api/claims/${c.id}/financial-ledger`, {
    method: "POST",
    body: JSON.stringify({ confirmed_line_items: [{ ...lineItems[0], source_document_id: "not-an-upload" }] }),
  });
  assert.equal(missing.res.status, 422);
  assert.equal(missing.body.error.code, "BILL_SOURCE_REQUIRED");

  const conflict = await request(`/api/claims/${c.id}/financial-ledger`, {
    method: "POST",
    body: JSON.stringify({ confirmed_line_items: [lineItems[0], { ...lineItems[1], amount_rupees: "3500.001" }] }),
  });
  assert.equal(conflict.res.status, 200);
  assert.equal(conflict.body.line_item_reconciliation, "incomplete_or_mismatch");
  assert.equal(conflict.body.preliminary_estimated_payable_paise, null);
});

test("financial ledger cannot modify an approved claim", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const bill = c.documents.find((d) => d.kind === "hospital_bill");
  const approved = await request(`/api/claims/${c.id}/approval`, {
    method: "POST", body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(approved.res.status, 200);
  const response = await request(`/api/claims/${c.id}/financial-ledger`, {
    method: "POST",
    body: JSON.stringify({ confirmed_line_items: [{ id: "EXP-1", description: "OT", amount_rupees: "1.00", source_document_id: bill.id }] }),
  });
  assert.equal(response.res.status, 409);
  assert.equal(response.body.error.code, "CLAIM_LOCKED");
});

test("complete synthetic case can be explicitly approved and exported", async () => {
  const { res, body: c } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  assert.equal(res.status, 201);
  assert.equal(c.status, "READY_FOR_REVIEW");
  assert.equal(c.documents.length, 4);
  const resolution = c.policy_checks.find((check) => check.rule_id === "POLICY-VERSION-RESOLUTION-01");
  assert.equal(resolution?.status, "supported");
  assert.equal(resolution?.resolution.identity_status, "verified_exact_uin");
  const substantiveChecks = c.policy_checks.filter((check) => check.rule_id !== "POLICY-VERSION-RESOLUTION-01");
  assert.equal(substantiveChecks.length, 2);
  assert.ok(substantiveChecks.every((check) => check.status === "supported"));
  assert.ok(c.policy_checks.every((check) => check.evidence_refs[0].document_id));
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

test("policy date or member mismatches hold for clarification without deciding coverage", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const saved = await request(`/api/claims/${c.id}/answers`, {
    method: "POST",
    body: JSON.stringify({
      policy_start_date: "2026-12-01",
      insured_person_name: "Asha Kumar",
    }),
  });
  assert.equal(saved.res.status, 200);
  const processed = await request(`/api/claims/${c.id}/process`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(processed.body.status, "NEEDS_CLARIFICATION");
  assert.ok(processed.body.questions.some((question) => question.field === "HDFC-OS-POLICY-PERIOD-01"));
  assert.ok(processed.body.questions.some((question) => question.field === "HDFC-OS-INSURED-MEMBER-01"));
  const resolution = processed.body.policy_checks.find((check) => check.rule_id === "POLICY-VERSION-RESOLUTION-01");
  assert.equal(resolution?.status, "supported", "version identity remains verified even when case facts conflict");
  const substantiveChecks = processed.body.policy_checks.filter((check) => check.rule_id !== "POLICY-VERSION-RESOLUTION-01");
  assert.deepEqual(substantiveChecks.map((check) => check.rule_id).sort(), ["HDFC-OS-INSURED-MEMBER-01", "HDFC-OS-POLICY-PERIOD-01"]);
  assert.ok(substantiveChecks.every((check) => check.status === "hold"));
  assert.doesNotMatch(JSON.stringify(processed.body.policy_checks), /eligible|ineligible|denied/i);
});

test("uploaded claim form template does not trigger scan extraction hold", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  const form = await PDFDocument.create();
  form.addPage();
  const bytes = Buffer.from(await form.save());
  const upload = await request(`/api/claims/${c.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "synthetic-form-template.pdf",
      mime_type: "application/pdf",
      kind: "claim_form",
      data_base64: bytes.toString("base64"),
    }),
  });
  assert.equal(upload.res.status, 201);
  const processed = await request(`/api/claims/${c.id}/process`, {
    method: "POST",
    body: "{}",
  });
  assert.equal(processed.body.status, "READY_FOR_REVIEW");
  assert.ok(!processed.body.questions.some((question) => question.field === "review_extracted_fields"));
});

test("matched HDFC ERGO form stays blocked until approval and then requires user-uploaded source", async () => {
  const { res, body: c } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  assert.equal(res.status, 201);
  assert.equal(c.confirmed.uin, "HDFHLIP25041V062425");
  const early = await request(`/api/claims/${c.id}/insurer-form`);
  assert.equal(early.res.status, 409);
  assert.equal(early.body.error.code, "APPROVAL_REQUIRED");
  await request(`/api/claims/${c.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  await request(`/api/claims/${c.id}/package`);
  const response = await request(`/api/claims/${c.id}/insurer-form`);
  assert.equal(response.res.status, 422);
  assert.equal(response.body.error.code, "FORM_SOURCE_REQUIRED");
});

test("insurer form is withheld when the selected UIN has no verified form version", async () => {
  const { body: c } = await request("/api/demo", {
    method: "POST",
    body: "{}",
  });
  const schedule = c.documents.find((doc) => doc.kind === "policy_schedule");
  await request(`/api/claims/${c.id}/answers`, {
    method: "POST",
    body: JSON.stringify({ uin: "HDFHLIP26058V082526" }),
  });
  const processed = await request(`/api/claims/${c.id}/process`, { method: "POST", body: "{}" });
  assert.equal(processed.body.status, "NEEDS_CLARIFICATION");
  assert.ok(processed.body.questions.some((q) => q.field === "policy_uin_conflict"));
  const approval = await request(`/api/claims/${c.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  assert.equal(approval.res.status, 409);
  const response = await request(`/api/claims/${c.id}/insurer-form`);
  assert.equal(response.res.status, 409);
  assert.equal(response.body.error.code, "APPROVAL_REQUIRED");
  assert.ok(schedule);
});

test("form generator rejects a newer UIN even if an approved record is forced", async () => {
  await assert.rejects(prepareInsurerClaimForm({
    status: "USER_APPROVED",
    approved_at: "2026-11-30T00:00:00.000Z",
    confirmed: { uin: "HDFHLIP26058V082526" },
    documents: [{ id: "policy", kind: "policy_schedule", text_content: "UIN HDFHLIP26058V082526" }],
  }), { code: "FORM_VERSION_MISMATCH" });
});

test("form export requires the exact uploaded source and leaves non-English values blank", async () => {
  const { PROFILE } = require("../src/insurer-form");
  const source = await PDFDocument.create();
  for (let i = 0; i < 11; i++) source.addPage();
  const sourceBytes = Buffer.from(await source.save());
  const sourceHash = require("node:crypto").createHash("sha256").update(sourceBytes).digest("hex");
  const profile = { ...PROFILE, sourceSha256: sourceHash, sourceUrl: "https://test.invalid/form.pdf" };
  const claim = {
    status: "USER_APPROVED",
    approved_at: "2026-11-30T00:00:00.000Z",
    confirmed: { patient_name: "रवि कुमार", policy_number: "SYNTHETIC-001", uin: "HDFHLIP25041V062425" },
    documents: [
      { id: "synthetic-policy", kind: "policy_schedule", text_content: "Synthetic reference UIN HDFHLIP25041V062425" },
      { id: "uploaded-form", kind: "claim_form", mime_type: "application/pdf", sha256: sourceHash },
    ],
  };
  const result = await prepareInsurerClaimForm(claim, sourceBytes, profile);
  assert.ok(!result.fields.some((field) => field.key === "patient_name"));
  assert.ok(result.unfilled_fields.some((field) => field.key === "patient_name"));
  const output = await PDFDocument.load(result.bytes);
  assert.equal(output.getPageCount(), 11);
  await assert.rejects(prepareInsurerClaimForm(claim, Buffer.from("not the PDF"), profile), { code: "FORM_SOURCE_HASH_MISMATCH" });
});

test("insurer form is withheld when source policy wording conflicts with its selected UIN", async () => {
  const { body: c } = await request("/api/demo", { method: "POST", body: "{}" });
  await request(`/api/claims/${c.id}/approval`, {
    method: "POST",
    body: JSON.stringify({ confirmed: true }),
  });
  const { body: approved } = await request(`/api/claims/${c.id}`);
  const schedule = approved.documents.find((doc) => doc.kind === "policy_schedule");
  schedule.text_content = "Synthetic policy reference UIN HDFHLIP26058V082526";
  await assert.rejects(prepareInsurerClaimForm(approved), {
    code: "POLICY_SCHEDULE_UIN_CONFLICT",
  });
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

test("settlement reconciliation uses paise and leaves unexplained differences for review", async () => {
  const { body: c } = await request("/api/claims", { method: "POST", body: "{}" });
  const uploaded = await request(`/api/claims/${c.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "settlement.txt", mime_type: "text/plain", kind: "other",
      data_base64: Buffer.from("Synthetic settlement statement").toString("base64"),
    }),
  });
  assert.equal(uploaded.res.status, 201);
  const r = await request(`/api/claims/${c.id}/reconcile`, {
    method: "POST",
    body: JSON.stringify({ bill_total_rupees: "64000.00", reimbursed_rupees: "58000.00", bill_source_document_id: uploaded.body.id, settlement_source_document_id: uploaded.body.id }),
  });
  assert.equal(r.res.status, 200);
  assert.equal(r.body.difference_paise, "600000");
  assert.equal(r.body.unexplained_paise, "600000");
  assert.equal(r.body.status, "review_required");
  assert.equal(r.body.evidence.length, 2);
  assert.equal(r.body.suggested_query, "This response needs review before it can be displayed.");
  const documented = await request(`/api/claims/${c.id}/reconcile`, {
    method: "POST",
    body: JSON.stringify({ bill_total_rupees: "64000", reimbursed_rupees: "58000", bill_source_document_id: uploaded.body.id, settlement_source_document_id: uploaded.body.id, supported_deductions: [{ amount_rupees: "6000", source_document_id: uploaded.body.id, label: "Synthetic documented adjustment" }] }),
  });
  assert.equal(documented.body.unexplained_paise, "0");
  assert.equal(documented.body.status, "reconciled");
  assert.equal(documented.body.suggested_query, null);
  assert.equal(documented.body.deduction_assessments[0].classification, "requires_policy_interpretation");
  assert.equal(documented.body.deduction_assessments[0].assessment, "insufficiently_documented");
  assert.equal(documented.body.deduction_assessments[0].policy_basis_status, "not_verified");
  assert.equal(documented.body.conclusion, "This response needs review before it can be displayed.");
  assert.equal(r.body.suggested_query, "This response needs review before it can be displayed.");
  assert.equal(r.body.conclusion, "This response needs review before it can be displayed.");
  const invalid = await request(`/api/claims/${c.id}/reconcile`, {
    method: "POST",
    body: JSON.stringify({ bill_total_rupees: "64000.001", reimbursed_rupees: "58000" }),
  });
  assert.equal(invalid.res.status, 422);
  const unsupported = await request(`/api/claims/${c.id}/reconcile`, {
    method: "POST",
    body: JSON.stringify({ bill_total_rupees: "64000", reimbursed_rupees: "58000", supported_deductions: [{ amount_rupees: "1000", source_document_id: "not-a-document" }] }),
  });
  assert.equal(unsupported.res.status, 422);
});

test("local text bill shows terminology suggestions without a coverage decision", async () => {
  const { body: c } = await request("/api/claims", { method: "POST", body: JSON.stringify({ locale: "en" }) });
  const uploaded = await request(`/api/claims/${c.id}/documents`, {
    method: "POST",
    body: JSON.stringify({
      name: "hospital-bill.txt", mime_type: "text/plain", kind: "hospital_bill",
      data_base64: Buffer.from("RMO VIS CHG - INR 2,000.00\nOT CHGS - INR 8,000.00").toString("base64"),
    }),
  });
  assert.equal(uploaded.res.status, 201);
  const processed = await request(`/api/claims/${c.id}/process`, { method: "POST", body: "{}" });
  assert.equal(processed.res.status, 200);
  assert.equal(processed.body.workflow_preview.policy_decision, null);
  assert.equal(processed.body.workflow_preview.submission_allowed, false);
  assert.equal(processed.body.workflow_preview.expense_mappings[0].normalized_category, "resident_medical_officer_visits");
  assert.equal(processed.body.workflow_preview.expense_mappings[0].source_phrase, "RMO VIS CHG - INR 2,000.00");
  assert.equal(processed.body.workflow_preview.expense_mappings[0].requires_human_confirmation, true);
});
