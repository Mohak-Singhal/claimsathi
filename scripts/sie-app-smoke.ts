// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../data/evals/m2/case-01-hindi-complete");
const base = process.argv[2] || "http://127.0.0.1:3001";
const files = [
  ["bill.pdf", "application/pdf", "hospital_bill"],
  ["payment-proof.pdf", "application/pdf", "payment_receipt"],
  ["discharge-summary.pdf", "application/pdf", "discharge_summary"],
  ["policy-schedule.pdf", "application/pdf", "policy_schedule"],
  ["claimant-request.wav", "audio/wav", "other"],
];

async function request(url, options = {}) {
  const response = await fetch(url, { headers: { "content-type": "application/json" }, ...options });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || "Hosted app request failed.");
  return body;
}

async function main() {
  const status = await request(base + "/api/sie/status");
  if (!status.ready || status.mode !== "hosted-sie") throw new Error("The app is not connected to hosted SIE.");
  const claim = await request(base + "/api/claims", { method: "POST", body: JSON.stringify({ locale: "hi", intake_text: "Synthetic Hindi claim workflow smoke. All attached records are invented." }) });
  for (const [name, mime_type, kind] of files) {
    const bytes = fs.readFileSync(path.join(root, name));
    await request(base + "/api/claims/" + claim.id + "/documents", {
      method: "POST",
      body: JSON.stringify({ name, mime_type, kind, data_base64: bytes.toString("base64") }),
    });
  }
  const analyzed = await request(base + "/api/claims/" + claim.id + "/sie-analyze", { method: "POST", body: JSON.stringify({ processing_consent: true }) });
  const preview = analyzed.workflow_preview;
  const checks = {
    five_source_results: analyzed.documents.length === 5,
    review_ready: preview?.status === "ready_for_human_review",
    policy_decision_abstains: preview?.policy_decision === null,
    external_submission_blocked: preview?.submission_allowed === false,
    message_guard_safe: preview?.guard?.verdict === "safe",
    evidence_linked: (preview?.rule_results || []).some((r) => (r.evidence || []).some((e) => e.source_ref)),
  };
  const failed = Object.entries(checks).filter(([, pass]) => !pass).map(([name]) => name);
  console.log(JSON.stringify({ result: failed.length ? "hosted app smoke failed" : "hosted app workflow smoke passed", checks, status: preview?.status, guard: preview?.guard?.verdict, models: [...new Set((analyzed.inference_runs || []).flatMap((r) => r.models || [r.model]).filter(Boolean))], inference_run_count: analyzed.inference_runs?.length || 0 }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
