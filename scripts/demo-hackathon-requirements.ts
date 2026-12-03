// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Live, consented, synthetic-only five-case HTTP exercise.
// No replay of data/evals/m2/results.json and no mock inference fallback.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const { createSIEProvider } = require("../src/sie-provider");
const { evaluateRunStatus } = require("../src/hackathon-run-status");
const root = path.resolve(__dirname, "..");
const fixtureRoot = path.join(root, "data/evals/m2");
const evidenceRoot = path.join(root, "work/hackathon-final-evidence");
const runId = "run-" + new Date().toISOString().replace(/[:.]/g, "-");
const outputDir = path.join(evidenceRoot, runId);
const resumeDir = process.env.CLAIMSATHI_DEMO_RESUME_DIR ? path.resolve(process.env.CLAIMSATHI_DEMO_RESUME_DIR) : null;
const manifest = JSON.parse(fs.readFileSync(path.join(fixtureRoot, "manifest.json"), "utf8"));
const mimeByExt = {
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".wav": "audio/wav",
  ".webm": "audio/webm", ".mp3": "audio/mpeg", ".txt": "text/plain",
};
const kindByName = {
  "bill.pdf": "hospital_bill", "bill-photo.png": "hospital_bill",
  "current-bill.pdf": "hospital_bill", "payment-proof.pdf": "payment_receipt",
  "policy-schedule.pdf": "policy_schedule", "discharge-summary.pdf": "discharge_summary",
  "previous-settlement.pdf": "prior_settlement", "settlement-statement.pdf": "settlement_statement",
  "claimant-request.wav": "other", "claimant-note.txt": "other",
};
const localeByCase = {
  "case-01-hindi-complete": "hi", "case-02-messy-references": "en",
  "case-03-policy-ambiguous": "hi", "case-04-duplicate-settlement": "en",
  "case-05-partial-settlement": "hinglish",
};
function sha(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function save(name, value) {
  fs.writeFileSync(path.join(outputDir, name), JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
}
function title(caseId) { return caseId.replace("case-", "case_").replaceAll("-", "_"); }
async function choosePort() {
  const s = net.createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const n = s.address().port;
  await new Promise((resolve) => s.close(resolve));
  return n;
}
async function request(base, route, method = "GET", body = undefined, allowError = false) {
  const res = await fetch(base + "/api" + route, {
    method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(240000),
  });
  const data = await res.json();
  if (!res.ok && !allowError) throw Error("API " + route + ": " + (data.error?.code || res.status));
  return { status: res.status, data };
}
async function waitForServer(base, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error("Application process exited before health check");
    try {
      const response = await request(base, "/health");
      if (response.data.status === "ok") return;
    } catch {}
    await sleep(200);
  }
  throw Error("Application did not pass health check");
}
function independentlyGuardedInsurerQuery(preview,receipts=[]){
 const claimant=String(preview?.outgoing_message||"");
 const insurer=String(preview?.query_draft||"");
 if(!claimant||!insurer||claimant===insurer||
   preview?.guard?.allowed!==true||preview?.query_guard?.allowed!==true||
   preview?.query_guard?.verdict!=="safe")return false;
 const a=receipts.find(r=>r.intended_recipient==="claimant"&&
   r.source_sha256===sha(claimant)&&r.guard?.allowed===true);
 const b=receipts.find(r=>r.intended_recipient==="insurer"&&
   r.source_sha256===sha(insurer)&&r.guard?.allowed===true);
 return Boolean(a&&b&&a.message_id!==b.message_id&&
   a.guard.model===b.guard.model&&b.guard.model===preview.query_guard.model);
}
function caseChecks(id, data, uploadCount, priorPackageStatus,guardReceipts=[]) {
  const w = data.workflow_preview || {};
  const runs = data.inference_runs || [];
  const typed = w.typed_record || {};
  const checks = {
    real_sie_processing: runs.some((r) => r.models?.some((x) => /docling|LightOnOCR|whisper|gliner/i.test(x)) && r.status === "success"),
    actual_file_count: data.documents?.length === uploadCount,
    typed_extraction: Boolean(typed.source_references && typed.document_ids?.length),
    guard_safe: w.guard?.verdict === "safe" && w.guard?.allowed === true,
    final_message: typeof w.outgoing_message === "string" && !!w.outgoing_message.trim(),
    abstains_on_coverage: w.policy_decision === null && w.submission_allowed === false,
    no_package_without_approval: priorPackageStatus === 409,
  };
  if (id === "case-01-hindi-complete") {
    checks.ready_for_human_review = w.status === "ready_for_human_review";
    checks.hindi_response = /[\u0900-\u097f]/u.test(w.outgoing_message || "");
  } else if (id === "case-02-messy-references") {
    checks.messy_reference_captured = (w.expense_mappings || []).some((m) => /RMO VIS CHG/i.test(m.source_phrase));
    checks.matching_evidence = (w.expense_mappings || []).some((m) =>
      /RMO VIS CHG/i.test(m.source_phrase) && m.terminology_selection?.candidate_list?.length);
    checks.correct_messy_match = (w.expense_mappings || []).some((m) =>
      /RMO VIS CHG/i.test(m.source_phrase) &&
      m.terminology_selection?.selected_catalogue_id === "resident_medical_officer_visits" &&
      m.terminology_selection?.match_status === "EXACT_ALIAS_MATCH" &&
      m.terminology_selection?.human_confirmation_required === true);
    checks.human_mapping_required = (w.expense_mappings || []).some((m) => m.requires_human_confirmation);
  } else if (id === "case-03-policy-ambiguous") {
    checks.abstains_without_schedule = typed.policy_uin === null && w.status === "clarification_required";
    checks.hindi_question = (w.questions || []).some((q) => /[\u0900-\u097f]/u.test(q));
  } else if (id === "case-04-duplicate-settlement") {
    checks.duplicate_hold = (w.rule_results || []).some((r) => r.rule_id === "DUPLICATE-HISTORY-EXACT-01" && r.status === "hold");
    checks.no_submission = w.submission_allowed === false;
  } else if (id === "case-05-partial-settlement") {
    checks.exact_difference_paise = w.extracted_record?.unexplained_balance_paise === "600000";
    checks.neutral_query_draft = typeof w.query_draft === "string" &&
      /galat denial/i.test(w.query_draft);
    checks.independent_insurer_recipient_guard =
      independentlyGuardedInsurerQuery(w,guardReceipts);
  }
  return checks;
}
async function main() {
  // Live mode is intentionally opt-in. Merely having a local dotenv file or
  // API credentials must never authorize inference.
  const args = new Set(process.argv.slice(2));
  const liveAuthorized = args.has("--authorize-live") &&
    /^[A-Za-z0-9][A-Za-z0-9._/-]{7,160}$/.test(process.env.CLAIMSATHI_DEMO_APPROVAL_REFERENCE || "") &&
    /^\d+(?:\.\d{1,6})?$/.test(process.env.CLAIMSATHI_DEMO_MAX_CREDITS || "") &&
    Number(process.env.CLAIMSATHI_DEMO_MAX_CREDITS) > 0 &&
    Number(process.env.CLAIMSATHI_DEMO_MAX_CREDITS) <= 1000;
  if (!liveAuthorized) {
    console.error("LIVE_DEMO_AUTHORIZATION_REQUIRED: use the separately approved operator workflow; no provider initialized.");
    process.exitCode = 2;
    return;
  }
  fs.mkdirSync(outputDir, { recursive: true, mode: 0o700 });
  const report = { project: "ClaimSathi", synthetic_only: true, run_id: runId,
    started_at: new Date().toISOString(), overall_status: "BLOCKED", cases: [],
    observed_sie_models: [], blocker: null };
  // Resuming reuses only separately verified real-SIE evidence, never historical
  // results.json or mock inference, and records the original provenance.
  if (resumeDir) {
    if (!resumeDir.startsWith(evidenceRoot + path.sep)) throw Error("RESUME_OUTSIDE_IGNORED_EVIDENCE");
    const oldReport = JSON.parse(fs.readFileSync(path.join(resumeDir, "execution-report.json"), "utf8"));
    if (!oldReport.synthetic_only) throw Error("RESUME_EVIDENCE_NOT_SYNTHETIC");
    for (const old of oldReport.cases || []) {
      if (!Object.keys(old.checks || {}).length || !Object.values(old.checks).every(Boolean)) continue;
      // Prior candidate-only checks cannot close the newly strengthened
      // requirement for an actual correctly normalized RMO catalogue match.
      if (old.id === "case-02-messy-references") {
        const prior = JSON.parse(fs.readFileSync(path.join(resumeDir, title(old.id) + ".json"), "utf8"));
        const verifiedMatch = (prior.outcome?.workflow_preview?.expense_mappings || []).some((m) =>
          /RMO VIS CHG/i.test(m.source_phrase) &&
          m.terminology_selection?.selected_catalogue_id === "resident_medical_officer_visits" &&
          m.terminology_selection?.match_status === "EXACT_ALIAS_MATCH");
        if (!verifiedMatch) continue;
      }
      for (const suffix of [".json", "-guarded-message.json"]) {
        const filename = title(old.id) + suffix;
        fs.copyFileSync(path.join(resumeDir, filename), path.join(outputDir, filename));
      }
      report.cases.push({ ...old, source_run_id: oldReport.run_id,
        source_recorded_at: oldReport.finished_at });
      report.observed_sie_models = [...new Set([...report.observed_sie_models, ...(old.models || [])])];
      console.log("Reused previously verified hosted evidence: " + old.id + " from " + oldReport.run_id);
    }
  }
  const complete = () => {
    report.finished_at = new Date().toISOString();
    report.cases.sort((a, b) => a.id.localeCompare(b.id));
    const cases = report.cases;
    const ext = new Set(cases.flatMap((x) => x.sources.map((s) => s.format)));
    const langs = new Set(cases.map((x) => x.locale));
    const allChecks = cases.flatMap((x) => Object.values(x.checks || {}));
    const all = cases.length === 5 && allChecks.length && allChecks.every(Boolean);
    const requirements = {
      sie_used: report.observed_sie_models.length > 0,
      input_format_count: ext.size, language_count: langs.size,
      structured_records: cases.length === 5 && cases.every((x) => x.checks?.typed_extraction),
      messy_matching: cases[1]?.checks?.correct_messy_match === true,
      abstention: cases[2]?.checks?.abstains_without_schedule === true,
      rule_based_hold: cases[3]?.checks?.duplicate_hold === true,
      outgoing_guard: cases.length === 5 && cases.every((x) => x.checks?.guard_safe),
      human_approval: cases.length === 5 && cases.every((x) => x.checks?.no_package_without_approval),
      json_outputs: cases.length === 5 && cases.every((x) => fs.existsSync(path.join(outputDir, title(x.id) + ".json"))),
    };
    const status = evaluateRunStatus({ blocker: report.blocker, caseCount: cases.length,
      checks: allChecks, requirements });
    // A passing five-case exercise alone does not prove every browser route; the
    // coverage note keeps that separation explicit instead of hiding it in the label.
    report.overall_status = status;
    report.coverage_note = "PASS covers the five-case rubric checks in this run only. " +
      "Browser routes beyond scripts/browser-acceptance.js are not covered here.";
    report.checks_passed = allChecks.filter(Boolean).length;
    report.checks_total = allChecks.length;
    report.requirements = Object.fromEntries(Object.entries(requirements).map(([key,value]) => [key,{
      observed_status: typeof value === "number" ? value : value ? "PASS" : "FAIL",
      evidence_path: key === "sie_used" ? "execution-report.json" : "case_*.json",
      verification_command: "npm run demo:hackathon",
      reason: value ? "Observed in this synthetic app run" : "Not confirmed by this run",
    }]));
    save("execution-report.json", report);
    save("evidence-manifest.json", { project: "ClaimSathi", synthetic_only: true, cases: cases.length,
      generated_at: report.finished_at, status, requirements: report.requirements,
      external_submission: false, browser_evidence: "Not collected by this runner" });
    console.log(JSON.stringify({ evidence_dir: outputDir, overall_status: status,
      checks_passed: report.checks_passed, checks_total: report.checks_total,
      cases: cases.map((c) => ({ id: c.id, checks: c.checks, status: c.workflow_status })),
      actual_sie_models: report.observed_sie_models, blocker: report.blocker }, null, 2));
    return all && !report.blocker;
  };
  let server, provider;
  try {
    provider = createSIEProvider();
    if (!provider.configured) throw Error("SIE_NOT_CONFIGURED");
    const status = await provider.status();
    report.connection = status;
    if (!status.ready || !/sie/.test(status.mode)) throw Error("SIE_NOT_READY");
    if (manifest.synthetic_only !== true || manifest.cases.length !== 5)
      throw Error("FIVE_SYNTHETIC_CASES_REQUIRED");
    const appData = fs.mkdtempSync(path.join(outputDir, "app-data-"));
    const port = await choosePort();
    const base = "http://127.0.0.1:" + port;
    server = spawn(process.execPath, ["server.js"], {
      cwd: root, env: { ...process.env, CLAIMSATHI_DEMO_LIVE_AUTHORIZED: "1",
        CLAIMSATHI_DEMO_APPROVAL_REFERENCE: process.env.CLAIMSATHI_DEMO_APPROVAL_REFERENCE,
        CLAIMSATHI_DEMO_MAX_CREDITS: process.env.CLAIMSATHI_DEMO_MAX_CREDITS,
        PORT: String(port), DATA_DIR: appData },
      stdio: ["ignore", "ignore", "ignore"],
    });
    await waitForServer(base, server);
    const appStatus = (await request(base, "/sie/status")).data;
    if (!appStatus.ready) throw Error("SIE_NOT_READY_IN_APPLICATION");
    const formatSet = new Set(report.cases.flatMap((c) => c.sources.map((source) => source.format)));
    // Retry the previously timed-out image only after the unaffected PDF/audio cases.
    for (const item of [...manifest.cases].sort((a, b) =>
      Number(a.id === "case-02-messy-references") - Number(b.id === "case-02-messy-references"))) {
      if (report.cases.some((row) => row.id === item.id && Object.keys(row.checks || {}).length && Object.values(row.checks).every(Boolean))) continue;
      const id = item.id;
      const locale = localeByCase[id];
      const files = fs.readdirSync(path.join(fixtureRoot, id)).filter((name) =>
        Object.hasOwn(mimeByExt, path.extname(name).toLowerCase())).sort();
      const row = { id, scenario: item.scenario, locale, sources: [], checks: {} };
      report.cases.push(row);
      try {
      const created = (await request(base, "/claims", "POST", {
        locale, intake_text: "SYNTHETIC DEMO DATA: " + item.scenario,
      })).data;
      row.claim_id = created.id;
      for (const purpose of ["third_party_document_processing", "claim_preparation"]) {
        await request(base, "/privacy/consent", "POST", {
          claim_id: created.id, purpose, consented: true, copy_version: "local-demo",
        });
      }
      for (const name of files) {
        const bytes = fs.readFileSync(path.join(fixtureRoot, id, name));
        const ext = path.extname(name).toLowerCase(), mime_type = mimeByExt[ext];
        const source = { name, format: ext.slice(1), kind: kindByName[name] || "other",
          sha256: sha(bytes), size_bytes: bytes.length };
        row.sources.push(source);
        formatSet.add(source.format);
        await request(base, "/claims/" + created.id + "/documents", "POST", {
          name, mime_type, kind: source.kind, data_base64: bytes.toString("base64"),
        });
      }
      console.log("Uploaded " + id + ": " + files.length + " original synthetic files");
      const outcome = (await request(base, "/claims/" + created.id + "/sie-analyze", "POST", {
        processing_consent: true,
      })).data;
      row.workflow_status = outcome.workflow_preview?.status || null;
      row.models = [...new Set((outcome.inference_runs || []).flatMap((r) => r.models || [r.model]).filter(Boolean))];
      report.observed_sie_models = [...new Set([...report.observed_sie_models, ...row.models])];
      const denied = await request(base, "/claims/" + created.id + "/package", "GET", undefined, true);
      // Verify the exact source hashes and distinct receipt IDs from the
      // server's private synthetic case record, not just a copied verdict in
      // the API response. No extra inference or disclosure is required.
      const persisted=JSON.parse(fs.readFileSync(
        path.join(appData,"cases",created.id+".json"),"utf8"));
      row.checks = caseChecks(id, outcome, files.length, denied.status,
        persisted.message_guard_records||[]);
      save(title(id) + ".json", { ...row, outcome });
      save(title(id) + "-guarded-message.json", { id, locale,
        guard: outcome.workflow_preview?.guard, message: outcome.workflow_preview?.outgoing_message,
        query_draft: outcome.workflow_preview?.query_draft });
      console.log("Checked " + id + ": " + Object.values(row.checks).filter(Boolean).length +
        "/" + Object.keys(row.checks).length);
      if (Object.values(row.checks).some((value) => !value)) {
        report.blocker = "CASE_CHECK_FAILED: " + id;
        // Do not hide failures; proceed to diagnose the other cases.
      }
      } catch (error) {
        row.error = String(error?.message || error).slice(0, 240);
        report.blocker ||= "CASE_ERROR " + id + ": " + row.error;
        console.log("Blocked " + id + ": " + row.error);
      }
    }
    save("input-language-format-manifest.json", { cases: report.cases.map((c) => ({
      id: c.id, locale: c.locale, sources: c.sources })),
      formats: [...formatSet], locales: [...new Set(report.cases.map((x) => x.locale))] });
  } catch (error) {
    report.blocker ||= String(error?.message || "UNKNOWN_BLOCKER").slice(0, 240);
  } finally {
    if (server) server.kill("SIGTERM");
    if (provider) await provider.close().catch(() => {});
    const passed = complete();
    if (!passed) process.exitCode = 1;
  }
}
if(require.main===module)main().catch((error) => {
 console.error("Demo runner fatal:", String(error?.message || error).slice(0, 240));
 process.exitCode = 1;
});
module.exports={caseChecks,independentlyGuardedInsurerQuery};
