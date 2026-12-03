// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createSIEProvider } = require("../src/sie-provider");
const { evaluateWorkflow } = require("../src/workflow-evaluator");

const root = path.resolve(__dirname, "../data/evals/m2");
const output = path.join(root, "results.json");
const schema = {
  type: "object",
  properties: {
    patient_name: { type: "string", description: "Patient or insured name printed on this source" },
    hospital: { type: "string", description: "Hospital or provider name printed on this source" },
    invoice_number: { type: "string", description: "Invoice or receipt reference printed on this source" },
    total_bill_rupees: { type: "string", description: "Final grand or bill total payable, labeled total; ignore individual line item amounts" },
    paid_rupees: { type: "string", description: "Amount explicitly paid by the claimant, distinct from billed total" },
    reimbursed_rupees: { type: "string", description: "Amount explicitly reimbursed or settled by the insurer, distinct from bill total" },
    admission_date: { type: "string", description: "Hospital admission date exactly as printed" },
    discharge_date: { type: "string", description: "Hospital discharge date exactly as printed" },
    policy_number: { type: "string", description: "Policy number printed on this source" },
    uin: { type: "string", description: "Product UIN printed on this source" },
    date: { type: "string", description: "Date printed on this source" },
  },
};
const categories = ["medical records or visit charges", "operation or procedure", "consultation fee", "laboratory", "room charges", "medicines"];
const aliases = [
  ["RMO VIS CHG", "medical records or visit charges", "medical_records_or_visit_charges"],
  ["OR / PROC", "operation or procedure", "operation_or_procedure"],
  ["CONS FEE", "consultation fee", "consultation_fee"],
  ["LAB", "laboratory", "laboratory"],
  ["ROOM", "room charges", "room"],
  ["MEDS", "medicines", "medicines"],
];
const locales = ["hi", "en", "hi", "en", "hinglish"];
function rupeesToPaise(value) {
  const m = String(value || "").replace(/,/g, "").match(/(\d+)(?:\.(\d{1,2}))?/);
  return m ? (BigInt(m[1]) * 100n + BigInt(((m[2] || "") + "00").slice(0, 2))).toString() : null;
}
async function main() {
  const sie = createSIEProvider({ env: process.env });
  const status = await sie.status();
  if (!status.ready) throw new Error("SIE is unavailable. Set SIE_BASE_URL and start the local service.");
  const cases = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const result = { generated_at: new Date().toISOString(), synthetic_only: true, mode: status.mode, model_ids: sie.models, cases: cases.map((id) => ({ id, sources: [], guard: null })) };
  const save = () => fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  const jobs = [];
  for (const caseId of cases) {
    const dir = path.join(root, caseId);
    const row = result.cases.find((c) => c.id === caseId);
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name);
      if (!fs.statSync(file).isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      const kind = ext === ".pdf" ? "pdf" : [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? "image" : [".wav", ".mp3", ".webm"].includes(ext) ? "audio" : ext === ".txt" ? "text" : null;
      if (kind) jobs.push({ caseId, row, name, ext, kind, bytes: fs.readFileSync(file), record: { name, source_ref: `${caseId}/${name}`, text: "" } });
    }
  }
  // Group calls by model family so the local server loads each model once per evaluation phase.
  for (const kind of ["pdf", "image", "audio", "text"]) {
    for (const job of jobs.filter((x) => x.kind === kind)) {
      try {
        const extraction = kind === "pdf" ? await sie.ocrPdf(job.bytes) : kind === "image" ? await sie.ocrImage(job.bytes, job.ext.slice(1)) : kind === "audio" ? await sie.transcribe(job.bytes, job.ext === ".wav" ? "wav" : job.ext.slice(1)) : { text: job.bytes.toString("utf8"), model: "plain-text", latency_ms: 0 };
        job.record = { name: job.name, source_ref: `${job.caseId}/${job.name}`, model: extraction.model, latency_ms: extraction.latency_ms, usage: extraction.usage || null, text: extraction.text || "", ...(kind === "text" ? { structured_skipped_reason: "Claimant note retained verbatim; bill-field extraction is not applied to narrative context." } : {}) };
      } catch (error) { job.record.error = String(error.message).slice(0, 300); }
      job.row.sources.push(job.record);
      save();
      console.log(`${kind}: ${job.caseId}/${job.name} ${job.record.error ? "failed" : `${job.record.text.length} characters`}`);
    }
  }
  for (const job of jobs.filter((x) => x.record.text && !x.record.error && x.kind !== "text")) {
    try {
      const structured = await sie.extract(job.record.text, schema);
      job.record.structured = structured.data ?? null;
      job.record.extraction_model = structured.model;
      job.record.extraction_latency_ms = structured.latency_ms;
      job.record.extraction_usage = structured.usage || null;
    } catch (error) { job.record.extraction_error = String(error.message).slice(0, 300); }
    save();
  }
  for (let i = 0; i < result.cases.length; i++) {
    const row = result.cases[i];
    if (row.id === "case-02-messy-references") {
      const text = row.sources.map((s) => s.text || "").join(" ").toUpperCase();
      row.matching = { rows: [] };
      for (const [alias, baseline, expected] of aliases) {
        let sieResult = null, error = null;
        try { sieResult = await sie.embedAndRank(alias, categories); }
        catch (e) { error = String(e.message).slice(0, 300); }
        const top = [...(sieResult?.scores || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
        row.matching.rows.push({
          source_phrase: alias, present_in_source: text.includes(alias),
          baseline: { category: baseline, score: text.includes(alias) ? 1 : 0 },
          sie: sieResult ? { category: categories[Number(top?.itemId)] || null, score: top?.score ?? null, latency_ms: sieResult.latency_ms, models: sieResult.models, dense_scores: sieResult.candidates, usage: sieResult.usage || null } : null,
          sie_error: error, expected_category: expected,
        });
      }
    }
    row.locale = locales[i];
    row.workflow = evaluateWorkflow(row, locales[i]);
    try {
      const guard = await sie.guard(row.workflow.outgoing_message, locales[i]);
      row.guard = { locale: locales[i], verdict: guard.verdict, reason: guard.reason, score: guard.score, classification: guard.classification, model: guard.model, latency_ms: guard.latency_ms, usage: guard.usage || null, held_for_review: !guard.allowed, outgoing_text: guard.allowed ? row.workflow.outgoing_message : null };
      row.workflow.guard = row.guard;
      if (!guard.allowed) {
        row.workflow.status = "ON_HOLD";
        row.workflow.outgoing_message = null;
        row.workflow.query_draft = null;
        row.workflow.message_held_for_review = true;
      }
    } catch (error) {
      row.guard = { verdict: "unavailable", held_for_review: true, outgoing_text: null, error: String(error.message).slice(0, 300) };
      row.workflow.guard = row.guard;
      row.workflow.status = "ON_HOLD";
      row.workflow.outgoing_message = null;
      row.workflow.query_draft = null;
      row.workflow.message_held_for_review = true;
    }
    save();
    console.log(`Completed ${row.id}: ${row.sources.length} source(s); guard=${row.guard?.verdict || "unavailable"}`);
  }
  // Read expected outputs only after all prompts and inference calls have completed.
  const expected = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  result.expected_checks = expected.cases.map((item) => ({ id: item.id, expected: item.expected }));
  const record = (id) => result.cases.find((c) => c.id === id);
  const source = (id, name) => record(id)?.sources.find((s) => s.name === name);
  const check = (name, actual, expected) => ({ name, actual: actual ?? null, expected, pass: expected === null ? actual == null : actual != null && String(actual) === String(expected) });
  const casesReport = [];
  for (const item of expected.cases) {
    const id = item.id, e = item.expected, checks = [];
    const bill = record(id)?.sources.find((s) => /bill(?:-photo)?\.pdf$|bill-photo\.png$/.test(s.name));
    if (e.claimant) checks.push(check("patient_name", bill?.structured?.patient_name, e.claimant));
    if (e.invoice) checks.push(check("invoice_number", bill?.structured?.invoice_number, e.invoice));
    if (e.bill_paise) checks.push(check("bill_total_paise", rupeesToPaise(bill?.structured?.total_bill_rupees || bill?.structured?.amount), e.bill_paise));
    if (e.admission_date) checks.push(check("admission_date", bill?.structured?.admission_date, e.admission_date));
    if (e.discharge_date) checks.push(check("discharge_date", bill?.structured?.discharge_date, e.discharge_date));
    if (e.paid_paise) checks.push(check("paid_paise", rupeesToPaise(source(id, "payment-proof.pdf")?.structured?.paid_rupees), e.paid_paise));
    if (e.policy_number) checks.push(check("policy_number", source(id, "policy-schedule.pdf")?.structured?.policy_number, e.policy_number));
    if (e.uin) checks.push(check("uin", source(id, "policy-schedule.pdf")?.structured?.uin, e.uin));
    if (id === "case-04-duplicate-settlement") {
      const current = source(id, "current-bill.pdf")?.structured;
      const prior = source(id, "previous-settlement.pdf")?.structured;
      checks.push(check("duplicate_invoice_match", current?.invoice_number === prior?.invoice_number ? current?.invoice_number : null, e.invoice));
    }
    if (id === "case-05-partial-settlement") {
      const settlement = source(id, "settlement-statement.pdf")?.structured;
      const reimbursed = rupeesToPaise(settlement?.reimbursed_rupees || settlement?.paid_rupees);
      checks.push(check("reimbursed_paise", reimbursed, e.reimbursed_paise));
      const actualBill = rupeesToPaise(bill?.structured?.total_bill_rupees || bill?.structured?.amount);
      checks.push(check("unexplained_balance_paise", actualBill && reimbursed ? (BigInt(actualBill) - BigInt(reimbursed)).toString() : null, e.unexplained_balance_paise));
    }
    if (id === "case-02-messy-references") {
      const rows = record(id)?.matching?.rows || [];
      const expectedFor = (display) => aliases.find((a) => a[1] === display)?.[2] || null;
      const baselineCorrect = rows.filter((r) => r.present_in_source && expectedFor(r.baseline.category) === r.expected_category).length;
      const sieCorrect = rows.filter((r) => r.present_in_source && expectedFor(r.sie?.category) === r.expected_category).length;
      record(id).matching.summary = { alias_count: rows.filter((r) => r.present_in_source).length, baseline_correct: baselineCorrect, sie_correct: sieCorrect };
    }
    casesReport.push({ id, checks, exact_match_rate: checks.length ? checks.filter((x) => x.pass).length / checks.length : null });
  }
  const workflowReports = [];
  for (const item of expected.cases) {
    const row = record(item.id), w = row.workflow, e = item.expected, checks = [];
    checks.push(check("workflow_status", w?.status, e.status));
    checks.push(check("policy_decision_is_null", w?.policy_decision, null));
    checks.push(check("submission_disallowed", w?.submission_allowed, false));
    checks.push(check("message_guard_safe", row.guard?.verdict, "safe"));
    if (item.id === "case-02-messy-references") {
      checks.push(check("all_aliases_normalized", JSON.stringify((w?.expense_mappings || []).map((m) => m.normalized_category)), JSON.stringify(e.suggestions)));
      checks.push(check("one_or_more_conflicts_require_review", (w?.expense_mappings || []).some((m) => m.requires_human_confirmation), true));
    }
    if (item.id === "case-03-policy-ambiguous") {
      checks.push(check("policy_not_selected", w?.extracted_record?.policy_number, null));
      checks.push(check("clarification_mentions_schedule", (w?.questions || []).some((q) => /शेड्यूल/.test(q)), true));
    }
    if (item.id === "case-04-duplicate-settlement")
      checks.push(check("duplicate_rule_holds", w?.rule_results?.some((r) => r.rule_id === "DUPLICATE-HISTORY-EXACT-01" && r.status === "hold"), true));
    if (item.id === "case-05-partial-settlement") {
      checks.push(check("workflow_unexplained_balance_paise", w?.extracted_record?.unexplained_balance_paise, e.unexplained_balance_paise));
      checks.push(check("neutral_query_draft_present", Boolean(w?.query_draft && /galat denial/i.test(w.query_draft)), true));
    }
    workflowReports.push({ id: item.id, checks, status: w?.status, source_refs: w?.rule_results?.flatMap((r) => r.evidence || []).map((x) => x.source_ref) || [] });
  }
  const fieldChecks = casesReport.reduce((n, c) => n + c.checks.length, 0);
  const fieldPasses = casesReport.reduce((n, c) => n + c.checks.filter((x) => x.pass).length, 0);
  const workflowChecks = workflowReports.reduce((n, c) => n + c.checks.length, 0);
  const workflowPasses = workflowReports.reduce((n, c) => n + c.checks.filter((x) => x.pass).length, 0);
  result.evaluation = {
    cases: casesReport,
    field_checks: fieldChecks,
    field_passes: fieldPasses,
    extraction_exact_match_rate: fieldPasses / (fieldChecks || 1),
    workflows: workflowReports,
    workflow_checks: workflowChecks,
    workflow_passes: workflowPasses,
    workflow_exact_match_rate: workflowPasses / (workflowChecks || 1),
  };
  const metered = [];
  for (const row of result.cases) {
    for (const source of row.sources) {
      if (source.usage?.credits_debited != null) metered.push(String(source.usage.credits_debited));
      if (source.extraction_usage?.credits_debited != null) metered.push(String(source.extraction_usage.credits_debited));
    }
    if (row.guard?.usage?.credits_debited != null) metered.push(String(row.guard.usage.credits_debited));
    for (const match of row.matching?.rows || []) for (const u of Object.values(match.sie?.usage || {})) if (u?.credits_debited != null) metered.push(String(u.credits_debited));
  }
  const creditMicros = (v) => {
    const m = v.match(/^(\d+)(?:\.(\d{1,6}))?$/);
    return m ? BigInt(m[1]) * 1000000n + BigInt((m[2] || "").padEnd(6, "0")) : 0n;
  };
  const totalMicros = metered.reduce((sum, v) => sum + creditMicros(v), 0n);
  result.evaluation.usage = {
    metered_request_count: metered.length,
    credits_debited_sum: metered.length ? `${totalMicros / 1000000n}.${String(totalMicros % 1000000n).padStart(6, "0")}` : null,
    statement: metered.length ? "Sum of request debits reported in SIE response metadata; account balance not queried." : "Per-request debit metadata was not returned; this is not evidence of zero spend.",
  };
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n");
  const allFailures = [...casesReport.flatMap((c) => c.checks.filter((x) => !x.pass)), ...workflowReports.flatMap((c) => c.checks.filter((x) => !x.pass))];
  if (!allFailures.length && result.cases.length === 5 && result.cases.every((c) => c.sources.length > 0 && c.guard?.verdict === "safe")) console.log("M2 workflow evaluation passed");
  else { console.error(`M2 workflow evaluation failed: ${allFailures.length} failed checks.`); process.exitCode = 1; }
  console.log(JSON.stringify({ output, case_count: result.cases.length, source_count: result.cases.reduce((n, c) => n + c.sources.length, 0), failures: result.cases.flatMap((c) => c.sources.filter((s) => s.error || s.extraction_error).map((s) => `${c.id}/${s.name}`)), evaluation: result.evaluation, model_ids: result.model_ids }, null, 2));
  await sie.close();
}
main().catch((error) => { console.error(error.message); process.exitCode = 1; });
