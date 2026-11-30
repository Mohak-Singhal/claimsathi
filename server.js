"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createSIEProvider } = require("./sie-provider");
const { evaluateWorkflow } = require("./workflow-evaluator");
const expenseCatalog = require("./data/expense-catalog/catalog.json");
const { getExpenseCandidates, normalizeExpensePhrase } = require("./workflow-evaluator");
const { selectExpenseTerm } = require("./expense-selection");
const { PROFILE: HDFC_FORM_PROFILE, prepareInsurerClaimForm } = require("./insurer-form");
const { evaluatePolicyRules } = require("./policy-rules");
const { ledger: createFinancialLedger } = require("./financial-ledger");
const { screenInitialWaitingPeriod } = require("./waiting-period");
const { assessFinancialRuleReadiness } = require("./financial-rule-definitions");
const { buildPolicyClausePool } = require("./policy-clause-retrieval");
const { simulate: simulateFinancialScenario } = require("./financial-scenario");
const { recordFact, crosscheckFact, summarizeEvidence } = require("./source-evidence");
const root = __dirname;
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, "data"));
const casesDir = path.join(dataDir, "cases");
const filesDir = path.join(dataDir, "files");
for (const dir of [casesDir, filesDir])
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const PORT = Number(process.env.PORT || 3000);
const sie = createSIEProvider();
const MAX_FILE = 20 * 1024 * 1024;
const MAX_BODY = 28 * 1024 * 1024;
const MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/webm",
  "audio/wav",
  "audio/mpeg",
  "audio/mp4",
  "text/plain",
]);
const statuses = [
  "INTAKE",
  "COLLECTING_DOCUMENTS",
  "EXTRACTING",
  "MATCHING",
  "VALIDATING",
  "NEEDS_CLARIFICATION",
  "ON_HOLD",
  "READY_FOR_REVIEW",
  "USER_APPROVED",
  "PACKAGE_EXPORTED",
];
const kinds = [
  "hospital_bill",
  "payment_receipt",
  "discharge_summary",
  "policy_schedule",
  "policy_wording",
  "endorsement",
  "claim_form",
  "settlement_statement",
  "prior_settlement",
  "insurer_query",
  "prescription",
  "other",
];
function safeText(value, max = 4000) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .slice(0, max)
    .trim();
}
function normalizeExpenseLookup(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function findExpenseMentions(text) {
  const rows = new Map();
  for (const line of String(text ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const normalized = ` ${normalizeExpenseLookup(line)} `;
    let best = null;
    for (const category of expenseCatalog.categories) {
      for (const alias of [category.label, ...category.aliases]) {
        const key = normalizeExpenseLookup(alias);
        if (!key || !normalized.includes(` ${key} `)) continue;
        if (!best || key.length > best.alias.length) best = { alias, key };
      }
    }
    if (best) rows.set(line, { source_phrase: line, alias_phrase: best.alias });
  }
  return [...rows.values()];
}
function now() {
  return new Date().toISOString();
}
function casePath(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  return path.join(casesDir, `${id}.json`);
}
function readCase(id) {
  const p = casePath(id);
  if (!p || !fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}
function writeCase(c) {
  c.updated_at = now();
  fs.writeFileSync(casePath(c.id), JSON.stringify(c, null, 2), { mode: 0o600 });
}
function event(c, action, detail = {}) {
  c.audit.push({ id: crypto.randomUUID(), action, at: now(), detail });
}
function uploadedSourceBytesIntact(c, documentId) {
  const doc = (c.documents || []).find((d) => d.id === documentId);
  if (!doc || !/^[a-f0-9-]{36}$/.test(doc.id) ||
      !/^[a-f0-9]{64}$/.test(doc.sha256 || "")) return false;
  try {
    const bytes = fs.readFileSync(path.join(filesDir, c.id, doc.id));
    return crypto.createHash("sha256").update(bytes).digest("hex") === doc.sha256;
  } catch { return false; }
}
function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(body);
}
function error(res, status, code, message) {
  json(res, status, {
    error: { code, message, request_id: crypto.randomUUID() },
  });
}
function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let n = 0,
      parts = [];
    req.on("data", (chunk) => {
      n += chunk.length;
      if (n > limit) {
        reject(Object.assign(new Error("too large"), { status: 413 }));
        req.destroy();
      } else parts.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}
async function bodyJson(req, res) {
  try {
    const b = await readBody(req);
    return JSON.parse(b.toString("utf8"));
  } catch (e) {
    error(
      res,
      e.status || 400,
      e.status === 413 ? "BODY_TOO_LARGE" : "INVALID_JSON",
      e.status === 413
        ? "Request exceeds the 28 MB limit."
        : "Send valid JSON.",
    );
    return null;
  }
}
function listCases() {
  return fs
    .readdirSync(casesDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(casesDir, f), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
function createCase(input = {}) {
  const c = {
    id: crypto.randomUUID(),
    status: "INTAKE",
    locale: ["hi", "en", "hinglish"].includes(input.locale)
      ? input.locale
      : "en",
    created_at: now(),
    updated_at: now(),
    intake_text: safeText(input.intake_text),
    confirmed: {
      patient_name: "",
      policy_number: "",
      uin: "",
      hospital: "",
      admission_date: "",
      discharge_date: "",
      total_bill_rupees: "",
      paid_rupees: "",
      bill_number: "",
      bill_issue_date: "",
      insured_person_name: "",
      policy_start_date: "",
      policy_end_date: "",
      first_policy_commencement_date: "",
      treatment_cause: "",
    },
    documents: [],
    facts: [],
    findings: [],
    policy_checks: [],
    questions: [],
    approved_at: null,
    inference_runs: [],
    audit: [],
  };
  event(c, "claim_created", { mode: "local" });
  writeCase(c);
  return c;
}
function findFileType(buf, mime) {
  if (mime === "application/pdf")
    return buf.subarray(0, 5).toString() === "%PDF-";
  if (mime === "image/png")
    return buf
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === "image/jpeg") return buf[0] === 255 && buf[1] === 216;
  if (mime === "image/webp")
    return (
      buf.subarray(0, 4).toString() === "RIFF" &&
      buf.subarray(8, 12).toString() === "WEBP"
    );
  if (mime === "audio/webm")
    return buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (mime === "audio/wav")
    return (
      buf.subarray(0, 4).toString() === "RIFF" &&
      buf.subarray(8, 12).toString() === "WAVE"
    );
  if (mime === "audio/mpeg")
    return (
      buf.subarray(0, 3).toString() === "ID3" ||
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    );
  if (mime === "audio/mp4") return buf.subarray(4, 8).toString() === "ftyp";
  return mime === "text/plain" && !buf.includes(0);
}
function extractTextFile(buf, mime) {
  if (mime !== "text/plain") return "";
  return buf.toString("utf8").slice(0, 50000);
}
function amountPaise(value) {
  const s = String(value ?? "").trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole, frac = ""] = s.split(".");
  try { return BigInt(whole) * 100n + BigInt((frac + "00").slice(0, 2)); }
  catch { return null; }
}
function processCase(c, persist = true) {
  c.status = "EXTRACTING";
  c.questions = [];
  // Reprocessing facts or policy identity invalidates prior hypothetical arithmetic.
  delete c.financial_scenario;
  c.facts = [];
  c.findings = [];
  const textDocs = c.documents
    .filter((d) => d.text_content)
    .map((d) => ({ d, text: d.text_content }));
  for (const { d, text } of textDocs)
    c.facts.push({
      field: "document_text",
      value: text.slice(0, 1200),
      state: "observed",
      source_document_id: d.id,
      page: 1,
      confidence: null,
    });
  const required = [
    "hospital_bill",
    "payment_receipt",
    "discharge_summary",
    "policy_schedule",
  ];
  const missing = required.filter(
    (k) => !c.documents.some((d) => d.kind === k),
  );
  const policyKnown = Boolean(c.confirmed.policy_number && c.confirmed.uin);
  const schedule = c.documents.find((d) => d.kind === "policy_schedule");
  const scheduleText = [schedule?.text_content, schedule?.extraction?.text]
    .filter(Boolean)
    .join("\n");
  const scheduleUins = [...new Set(scheduleText.match(/\b[A-Z]{4,}\d{5}V\d{6}\b/gi) || [])];
  const policyUinConflict = scheduleUins.some(
    (uin) => uin.toUpperCase() !== String(c.confirmed.uin || "").toUpperCase(),
  );
  c.policy_checks = evaluatePolicyRules(c);
  c.waiting_period_screen = screenInitialWaitingPeriod(c);
  c.financial_rule_readiness = assessFinancialRuleReadiness(c);
  c.source_evidence_review = summarizeEvidence(c);
  const localWorkflowSources = c.documents.map((doc) => ({
    name: doc.name, source_ref: doc.id, kind: doc.kind,
    text: doc.extraction?.text || doc.text_content || "",
    structured: doc.kind === "hospital_bill" ? {
      patient_name: c.confirmed.patient_name,
      total_bill_rupees: c.confirmed.total_bill_rupees,
      invoice_number: c.confirmed.bill_number,
    } : doc.kind === "policy_schedule" ? {
      patient_name: c.confirmed.insured_person_name,
      policy_number: c.confirmed.policy_number,
      uin: c.confirmed.uin,
    } : null,
    model: doc.mime_type === "text/plain" ? "plain-text" : null,
  }));
  const localExpenseRows = c.documents
    .filter((doc) => doc.kind === "hospital_bill")
    .flatMap((doc) => findExpenseMentions(doc.extraction?.text || doc.text_content || ""))
    .map((row) => ({ ...row, present_in_source: true, sie: null }));
  c.workflow_preview = localExpenseRows.length
    ? evaluateWorkflow({ id: c.id, sources: localWorkflowSources, matching: { rows: localExpenseRows } }, c.locale)
    : null;
  const policyChecksHold = c.policy_checks.some((check) => check.status !== "supported");
  for (const check of c.policy_checks) {
    if (check.question && !c.questions.some((q) => q.field === check.rule_id))
      c.questions.push({ field: check.rule_id, locale: c.locale, question: check.question });
  }
  if (!policyKnown)
    c.questions.push({
      field: "policy_number_and_uin",
      locale: c.locale,
      question:
        c.locale === "hi"
          ? "कृपया पॉलिसी शेड्यूल से पॉलिसी नंबर और UIN बताएं।"
          : "Please confirm the policy number and UIN from your policy schedule.",
    });
  if (policyUinConflict)
    c.questions.push({
      field: "policy_uin_conflict",
      locale: c.locale,
      question:
        "The UIN in the uploaded policy schedule differs from the UIN you entered. Please review the schedule and correct the confirmed UIN before preparing a form.",
    });
  if (missing.length)
    c.questions.push({
      field: "missing_documents",
      locale: c.locale,
      question: `Please add or confirm: ${missing.map((x) => x.replaceAll("_", " ")).join(", ")}.`,
    });
  if (
    c.documents.some((d) => d.kind !== "claim_form" &&
      ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(
        d.mime_type,
      ),
    )
  )
    c.questions.push({
      field: "review_extracted_fields",
      locale: c.locale,
      question:
        "Local demo stores scans securely but does not OCR them. Please review and enter the key fields shown on the documents.",
    });
  c.status = "VALIDATING";
  const toPaise = (value) => {
    const s = String(value ?? "").trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(s)) return null;
    const [whole, frac = ""] = s.split(".");
    try {
      return BigInt(whole) * 100n + BigInt((frac + "00").slice(0, 2));
    } catch {
      return null;
    }
  };
  const paid = toPaise(c.confirmed.paid_rupees);
  const total = toPaise(c.confirmed.total_bill_rupees);
  const validAmounts = paid !== null && total !== null && paid <= total;
  if (!validAmounts)
    c.questions.push({
      field: "amounts",
      locale: c.locale,
      question:
        "Confirm the final bill total and amount paid. Leave unknown values blank; do not estimate.",
    });
  const ids = c.documents.map((d) => d.id);
  const baseEvidence = ids.map((id) => ({
    document_id: id,
    page: null,
    reference: "Uploaded source; page must be reviewed by claimant",
  }));
  if (
    !missing.length &&
    policyKnown &&
    validAmounts &&
    c.policy_checks.every((check) => check.status === "supported") &&
    !c.questions.some((q) => ["review_extracted_fields", "policy_uin_conflict"].includes(q.field))
  ) {
    c.status = "READY_FOR_REVIEW";
    c.findings.push({
      rule_id: "DOC-COMPLETE-LOCAL-01",
      status: "uncertain",
      amount_paise: null,
      evidence: baseEvidence,
      summary:
        "Core document categories and claimant-entered fields are present. Other insurer-specific documents may still be required; this is not a coverage or eligibility decision.",
    });
  } else {
    c.status =
      missing.length || !policyKnown || !validAmounts || policyUinConflict || policyChecksHold
        ? "NEEDS_CLARIFICATION"
        : "ON_HOLD";
    c.findings.push({
      rule_id: "REVIEW-HOLD-LOCAL-01",
      status: "hold",
      amount_paise: null,
      evidence: baseEvidence,
      summary:
        "Manual review required. The supported policy checks are preliminary source comparisons only; no policy coverage is decided. Local demo does not OCR scanned documents.",
    });
  }
  event(c, "local_validation_completed", {
    status: c.status,
    documents: c.documents.length,
    question_count: c.questions.length,
  });
  if (persist) writeCase(c);
  return c;
}
async function route(req, res) {
  const u = new URL(req.url, "http://localhost");
  if (req.method === "GET" && u.pathname === "/api/health")
    return json(res, 200, {
      status: "ok",
      mode: "local-demo",
      external_submission: false,
    });
  if (req.method === "GET" && u.pathname === "/api/sie/status")
    return json(res, 200, await sie.status());
  if (req.method === "GET" && u.pathname === "/api/claims")
    return json(res, 200, {
      items: listCases().map((c) => ({
        id: c.id,
        status: c.status,
        locale: c.locale,
        updated_at: c.updated_at,
      })),
    });
  if (req.method === "POST" && u.pathname === "/api/claims") {
    const b = await bodyJson(req, res);
    if (!b) return;
    const c = createCase(b);
    return json(res, 201, c);
  }
  if (req.method === "POST" && u.pathname === "/api/demo") {
    const c = createCase({
      locale: "hi",
      intake_text:
        "Synthetic demo fixture: मेरे पिताजी City Care Hospital में भर्ती थे। हमने 48,500 रुपये का बिल खुद भरा।",
    });
    c.confirmed = {
      patient_name: "Ravi Kumar",
      policy_number: "DEMO-HI-2026-0042",
      uin: HDFC_FORM_PROFILE.uin,
      insured_person_name: "Ravi Kumar",
      policy_start_date: "2026-01-01",
      policy_end_date: "2026-12-31",
      hospital: "City Care Hospital",
      admission_date: "2026-11-20",
      discharge_date: "2026-11-24",
      total_bill_rupees: "48500.00",
      paid_rupees: "48500.00",
      bill_number: "SYN-BILL-042",
      bill_issue_date: "",
    };
    for (const [kind, name, text] of [
      [
        "hospital_bill",
        "demo-hospital-bill.txt",
        "SYNTHETIC HOSPITAL BILL\nCity Care Hospital\nBill: SYN-BILL-042\nPatient: Ravi Kumar\nAdmission: 20 Nov 2026\nDischarge: 24 Nov 2026\nTotal: INR 48500.00\nSynthetic fixture only.",
      ],
      [
        "payment_receipt",
        "demo-payment-receipt.txt",
        "SYNTHETIC PAYMENT RECEIPT\nReceipt: SYN-REC-042\nPaid: INR 48500.00\nSynthetic fixture only.",
      ],
      [
        "discharge_summary",
        "demo-discharge-summary.txt",
        "SYNTHETIC DISCHARGE SUMMARY\nPatient: Ravi Kumar\nHospital: City Care Hospital\nSynthetic fixture only; no diagnosis is represented.",
      ],
      [
        "policy_schedule",
        "demo-policy-schedule.txt",
        `SYNTHETIC POLICY REFERENCE\nPolicy: DEMO-HI-2026-0042\nProduct: ${HDFC_FORM_PROFILE.product}\nUIN: ${HDFC_FORM_PROFILE.uin}\nInsured Person: Ravi Kumar\nPolicy Period: 2026-01-01 to 2026-12-31\nThis fictional reference matches a public legacy product UIN for form demonstration only. It is not an issued policy or evidence of coverage.`,
      ],
    ]) {
      const docId = crypto.randomUUID(),
        buf = Buffer.from(text, "utf8"),
        dir = path.join(filesDir, c.id);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(dir, docId), buf, { mode: 0o600, flag: "wx" });
      c.documents.push({
        id: docId,
        name,
        mime_type: "text/plain",
        kind,
        size_bytes: buf.length,
        sha256: crypto.createHash("sha256").update(buf).digest("hex"),
        created_at: now(),
        text_content: text,
      });
    }
    event(c, "synthetic_fixture_loaded", { fixture_id: "M1-COMPLETE-HI-001" });
    writeCase(c);
    processCase(c);
    return json(res, 201, c);
  }
  const m = u.pathname.match(
    /^\/api\/claims\/([a-f0-9-]{36})(?:\/(documents|process|answers|approval|package|sie-analyze|sie-guard|reconcile|financial-ledger|financial-scenario|source-evidence|source-evidence-review|insurer-form))?$/,
  );
  if (m) {
    const [, id, action] = m;
    const c = readCase(id);
    if (!c) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
    if (req.method === "GET" && !action) return json(res, 200, c);
    if (req.method === "POST" && action === "sie-analyze") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
      const b = await bodyJson(req, res);
      if (!b) return;
      if (b.processing_consent !== true)
        return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that these files may be processed by the configured SIE service.");
      const status = await sie.status();
      if (!status.ready)
        return error(res, 503, "SIE_UNAVAILABLE", "SIE is not configured or not ready. No document was sent.");
      const started = Date.now();
      const results = [];
      for (const doc of c.documents) {
        const filePath = path.join(filesDir, id, doc.id);
        const bytes = fs.readFileSync(filePath);
        let extraction;
        if (doc.mime_type === "text/plain") extraction = { text: doc.text_content || bytes.toString("utf8"), model: "text/plain-local", latency_ms: 0 };
        else if (doc.mime_type === "application/pdf") extraction = await sie.ocrPdf(bytes);
        else if (doc.mime_type.startsWith("image/")) extraction = await sie.ocrImage(bytes, doc.mime_type.slice(6));
        else if (doc.mime_type.startsWith("audio/")) extraction = await sie.transcribe(bytes, doc.mime_type.slice(6));
        else continue;
        const text = String(extraction.text || "").slice(0, 30000);
        let structured;
        try {
          structured = text ? await sie.extract(text, {
          type: "object",
          properties: {
            patient_name: { type: "string", description: "Patient or insured person name" },
            policy_number: { type: "string", description: "Policy number" },
            uin: { type: "string", description: "Insurance product UIN" },
            hospital: { type: "string", description: "Hospital name" },
            admission_date: { type: "string", description: "Hospital admission date exactly as printed" },
            discharge_date: { type: "string", description: "Hospital discharge date exactly as printed" },
            invoice_number: { type: "string", description: "Invoice or receipt number" },
            total_bill_rupees: { type: "string", description: "Final grand or bill total payable, labeled total; ignore individual line item amounts" },
            paid_rupees: { type: "string", description: "Amount explicitly paid by the claimant, distinct from billed total" },
            reimbursed_rupees: { type: "string", description: "Amount explicitly reimbursed or settled by the insurer, distinct from bill total" },
          },
          }) : { data: null, model: sie.models.extraction, latency_ms: 0 };
        } catch {
          structured = { data: null, model: sie.models.extraction, latency_ms: 0,
            usage: null, error_code: "STRUCTURED_EXTRACTION_UNAVAILABLE" };
        }
        doc.extraction = { text, model: extraction.model, latency_ms: extraction.latency_ms, usage: extraction.usage || null, ocr_audit: extraction.ocr_audit || null, quality_hold: extraction.quality_hold || null, structured: structured.data, structured_status: structured.error_code || (structured.data ? "MEASURED" : "NEEDS_REVIEW"), extraction_model: structured.model, extraction_latency_ms: structured.latency_ms, extraction_usage: structured.usage || null, processed_at: now() };
        results.push({ document_id: doc.id, kind: doc.kind, text: doc.extraction.text, structured: doc.extraction.structured, models: [extraction.model, structured.model], latency_ms: extraction.latency_ms + structured.latency_ms });
        c.inference_runs.push({ id: crypto.randomUUID(), operation: doc.mime_type.startsWith("audio/") ? "transcription_and_extraction" : "document_ocr_and_extraction", document_id: doc.id, models: [extraction.model, structured.model], latency_ms: extraction.latency_ms + structured.latency_ms, usage: { input: extraction.usage || null, extraction: structured.usage || null }, status: text && structured.data ? "success" : "needs_review", at: now() });
      }
      const workflowSources = c.documents.map((doc) => ({ name: doc.name, source_ref: doc.id, kind: doc.kind, text: doc.extraction?.text || doc.text_content || "", structured: doc.extraction?.structured || null, model: doc.extraction?.model || (doc.mime_type === "text/plain" ? "plain-text" : null), extraction_model: doc.extraction?.extraction_model || null, latency_ms: doc.extraction?.latency_ms || 0, extraction_latency_ms: doc.extraction?.extraction_latency_ms || 0 }));
      const matching = { rows: [] };
      for (const source of workflowSources) {
        for (const mention of findExpenseMentions(source.text)) {
          const baseline = normalizeExpensePhrase(mention.alias_phrase);
          const candidates = getExpenseCandidates(mention.source_phrase, 5);
          if (baseline.normalized_category && !candidates.some((candidate) => candidate.category === baseline.normalized_category)) {
            candidates.unshift(getExpenseCandidates(mention.alias_phrase, 1)[0]);
          }
          let ranked = null;
          try { if (candidates.length > 1) ranked = await sie.embedAndRank(mention.source_phrase, candidates.map((candidate) => candidate.label)); }
          catch { /* Catalog suggestions remain reviewable when SIE is unavailable. */ }
          const denseRanked = [...(ranked?.candidates || [])]
            .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity))
            .map((item) => ({ category: candidates[Number(item.id)]?.category || null }));
          const rerankRanked = [...(ranked?.scores || [])]
            .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
            .map((item) => ({ category: candidates[Number(item.itemId)]?.category || null }));
          const terminologySelection = selectExpenseTerm(mention.source_phrase, {
            rankedDense: denseRanked, rankedRerank: rerankRanked,
          });
          const top = [...(ranked?.scores || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
          matching.rows.push({
            source_phrase: mention.source_phrase,
            alias_phrase: mention.alias_phrase,
            present_in_source: true,
            terminology_selection: terminologySelection,
            baseline: baseline.normalized_category ? { category: baseline.normalized_category, method: baseline.match_method } : null,
            sie: ranked ? { category: candidates[Number(top?.itemId)]?.category || null, score: top?.score ?? null } : null,
          });
          if (ranked) c.inference_runs.push({ id: crypto.randomUUID(), operation: "expense_alias_ranking", document_id: source.source_ref, models: ranked.models, latency_ms: ranked.latency_ms, usage: ranked.usage || null, status: "success", at: now() });
        }
      }
      c.workflow_preview = evaluateWorkflow({ id: c.id, sources: workflowSources, matching: matching.rows.length ? matching : null }, c.locale);
      const versionResolution = c.policy_checks.find((item) => item.kind === "policy_version_resolution")?.resolution;
      const selectedProfile = versionResolution?.selected_profile;
      const clausePool = buildPolicyClausePool(c.policy_checks, selectedProfile);
      if (clausePool.length) {
        try {
          const rankedClauses = await sie.embedAndRank(c.intake_text || "policy period and insured member comparison", clausePool.map((item) => item.candidate_text));
          const scores = [...(rankedClauses.scores || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
          c.workflow_preview.policy_clause_candidates = scores.map((score) => {
            const item = clausePool[Number(score.itemId)];
            return item ? {
              rule_id: item.rule_id,
              policy_uin: selectedProfile.uin,
              policy_version: selectedProfile.version,
              score: score.score ?? null,
              score_kind: "raw_model_rank_not_probability_or_applicability",
              applicability: "candidate_only_requires_human_review",
              evidence_refs: item.evidence_refs,
            } : null;
          }).filter(Boolean);
          c.inference_runs.push({ id: crypto.randomUUID(), operation: "policy_clause_candidate_retrieval", document_id: versionResolution.schedule_document_id, models: rankedClauses.models, latency_ms: rankedClauses.latency_ms, usage: rankedClauses.usage || null, status: "success", at: now() });
        } catch {
          c.workflow_preview.policy_clause_candidates = [];
          c.inference_runs.push({ id: crypto.randomUUID(), operation: "policy_clause_candidate_retrieval", document_id: versionResolution.schedule_document_id, models: [sie.models.embedding, sie.models.reranker], latency_ms: 0, usage: null, status: "unavailable", at: now() });
        }
      } else {
        c.workflow_preview.policy_clause_candidates = [];
      }
      const guarded = await sie.guard(c.workflow_preview.outgoing_message || "", c.locale);
      c.inference_runs.push({ id: crypto.randomUUID(), operation: "message_guard", model: guarded.model, latency_ms: guarded.latency_ms, usage: guarded.usage || null, status: guarded.allowed ? "safe" : "held", at: now() });
      c.workflow_preview.guard = { verdict: guarded.verdict, reason: guarded.reason, model: guarded.model, latency_ms: guarded.latency_ms, held_for_review: !guarded.allowed };
      if (!guarded.allowed) {
        c.workflow_preview.status = "ON_HOLD";
        c.workflow_preview.outgoing_message = null;
        c.workflow_preview.query_draft = null;
        c.workflow_preview.message_held_for_review = true;
      }
      delete c.financial_scenario;
      if (c.financial_context?.facts) {
        delete c.financial_context;
        event(c, "source_evidence_invalidated_after_reextraction", { reason: "model_extraction_replaced_source_text" });
      }
      c.financial_rule_readiness = assessFinancialRuleReadiness(c);
      c.source_evidence_review = summarizeEvidence(c);
      event(c, "sie_document_processing_completed", { count: results.length, duration_ms: Date.now() - started, mode: "configured_sie" });
      writeCase(c);
      return json(res, 200, { claim_id: c.id, status: c.status, inference_runs: c.inference_runs, documents: results, workflow_preview: c.workflow_preview, note: "SIE results are model suggestions. Verify every value against the original file before using it. No policy coverage decision is made." });
    }
    if (req.method === "POST" && action === "sie-guard") {
      const b = await bodyJson(req, res);
      if (!b) return;
      if (b.processing_consent !== true)
        return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that this text may be processed by the configured SIE service.");
      const result = await sie.guard(safeText(b.text, 6000), c.locale);
      if (result.verdict === "unavailable")
        return error(res, 503, "SIE_GUARD_UNAVAILABLE", "The guard did not return a valid safety classification; hold this message for human review.");
      c.inference_runs.push({ id: crypto.randomUUID(), operation: "message_guard", model: result.model, latency_ms: result.latency_ms, status: result.allowed ? "safe" : "held", at: now() });
      event(c, "sie_message_guard_completed", { verdict: result.verdict, model: result.model, latency_ms: result.latency_ms });
      writeCase(c);
      return json(res, 200, { ...result, message: result.allowed ? safeText(b.text, 6000) : null, held_for_review: !result.allowed });
    }
    if (req.method === "POST" && action === "source-evidence") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "Approved claims are immutable.");
      const submitted = await bodyJson(req, res);
      if (!submitted) return;
      if (!uploadedSourceBytesIntact(c, submitted.source_document_id))
        return json(res, 422, {
          status: "HOLD", code: "SOURCE_FILE_INTEGRITY_HOLD",
          reason: "Original uploaded file bytes are missing or differ from the recorded SHA-256.",
          insurer_decision: null, estimated_payable_paise: null,
        });
      const eventId = crypto.randomUUID(), timestamp = now();
      const result = recordFact(c, submitted, eventId, timestamp);
      if (!result.submitted) return json(res, 422, result);
      delete c.financial_scenario;
      c.financial_rule_readiness = assessFinancialRuleReadiness(c);
      c.source_evidence_review = summarizeEvidence(c);
      event(c, "source_evidence_recorded_for_review", {
        fact_key: result.fact_key, source_document_id: result.record.source_document_id,
        record_id: eventId, status: result.status, coverage_decision: null,
      });
      writeCase(c);
      return json(res, 200, { ...result, review: c.source_evidence_review });
    }
    if (req.method === "POST" && action === "source-evidence-review") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "Approved claims are immutable.");
      const input = await bodyJson(req, res);
      if (!input) return;
      const sourceId = c.financial_context?.facts?.[input.fact_key]?.source_document_id;
      if (sourceId && !uploadedSourceBytesIntact(c, sourceId))
        return json(res, 422, {
          status: "HOLD", code: "SOURCE_FILE_INTEGRITY_HOLD",
          reason: "The uploaded file no longer matches the source record; human review is blocked.",
          insurer_decision: null, estimated_payable_paise: null,
        });
      const eventId = crypto.randomUUID(), timestamp = now();
      const result = crosscheckFact(c, input, eventId, timestamp);
      if (!result.submitted) return json(res, 422, result);
      delete c.financial_scenario;
      c.financial_rule_readiness = assessFinancialRuleReadiness(c);
      c.source_evidence_review = summarizeEvidence(c);
      event(c, "source_evidence_human_crosschecked", {
        fact_key: result.fact_key, record_id: result.record.record_id,
        review_event_id: eventId, status: result.status, qualified_signoff: false,
      });
      writeCase(c);
      return json(res, 200, { ...result, review: c.source_evidence_review });
    }
    if (req.method === "POST" && action === "financial-scenario") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
      const input = await bodyJson(req, res);
      if (!input) return;
      const result = simulateFinancialScenario(c, input);
      // Persist a held state, not unvalidated scenario numbers or a claim decision.
      if (result.status === "ON_HOLD")
        return json(res, 422, result);
      c.financial_scenario = result;
      event(c, "hypothetical_financial_arithmetic_reviewed", {
        step_count: result.steps.length, policy_order_verified: false,
        decision: "none", simulated_only: true,
      });
      writeCase(c);
      return json(res, 200, result);
    }
    if (req.method === "POST" && action === "financial-ledger") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
      const b = await bodyJson(req, res);
      if (!b) return;
      if (!Array.isArray(b.confirmed_line_items) || b.confirmed_line_items.length < 1 || b.confirmed_line_items.length > 200)
        return error(res, 422, "LINE_ITEMS_REQUIRED", "Provide 1 to 200 claimant-confirmed bill line items.");
      const billIds = new Set(c.documents.filter((doc) => doc.kind === "hospital_bill").map((doc) => doc.id));
      if (b.confirmed_line_items.some((line) => !billIds.has(line?.source_document_id)))
        return error(res, 422, "BILL_SOURCE_REQUIRED", "Each item must reference an uploaded hospital bill document.");
      const confirmed = {
        ...c.confirmed,
        requested_reimbursement_rupees: b.requested_reimbursement_rupees ?? null,
        prior_reimbursement_rupees: b.prior_reimbursement_rupees ?? null,
      };
      const lineItems = b.confirmed_line_items.map((line) => ({
        id: safeText(line.id, 90),
        description: safeText(line.description, 400),
        amount_rupees: line.amount_rupees,
        source_document_id: line.source_document_id,
      }));
      c.financial_ledger = createFinancialLedger({ ...c, confirmed }, lineItems);
      event(c, "financial_ledger_reviewed", {
        status: c.financial_ledger.status,
        line_count: lineItems.length,
        issue_count: c.financial_ledger.issues.length,
      });
      writeCase(c);
      return json(res, 200, c.financial_ledger);
    }
    if (req.method === "POST" && action === "reconcile") {
      if (c.approved_at)
        return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
      const b = await bodyJson(req, res);
      if (!b) return;
      const bill = amountPaise(b.bill_total_rupees);
      const reimbursed = amountPaise(b.reimbursed_rupees);
      if (bill === null || reimbursed === null || reimbursed > bill)
        return error(res, 422, "INVALID_SETTLEMENT_AMOUNTS", "Provide valid rupee amounts with at most two decimal places; reimbursement must not exceed the bill.");
      const billSourceId = String(b.bill_source_document_id || "");
      const settlementSourceId = String(b.settlement_source_document_id || "");
      if (!c.documents.some((doc) => doc.id === billSourceId) || !c.documents.some((doc) => doc.id === settlementSourceId))
        return error(res, 422, "SETTLEMENT_SOURCES_REQUIRED", "Select the uploaded bill and settlement statement that support these amounts.");
      const deductions = Array.isArray(b.supported_deductions) ? b.supported_deductions : [];
      if (deductions.length > 100)
        return error(res, 422, "TOO_MANY_DEDUCTIONS", "Review deductions in smaller groups.");
      let supported = 0n;
      const reviewed = [];
      for (const d of deductions) {
        const amount = amountPaise(d.amount_rupees);
        const sourceId = String(d.source_document_id || "");
        if (amount === null || !c.documents.some((doc) => doc.id === sourceId))
          return error(res, 422, "UNSUPPORTED_DEDUCTION_EVIDENCE", "Each deduction needs a valid amount and an uploaded source document reference.");
        supported += amount;
        reviewed.push({
          amount_paise: amount.toString(), source_document_id: sourceId,
          label: safeText(d.label || "Documented adjustment", 120),
          deduction_reason: safeText(d.reason || "", 500) || null,
          bill_item_reference: safeText(d.bill_item_reference || "", 120) || null,
          policy_rule_id: safeText(d.policy_rule_id || "", 80) || null,
          classification: "requires_policy_interpretation",
          policy_basis_status: "not_verified",
        });
      }
      const difference = bill - reimbursed;
      const unexplained = difference - supported;
      const status = unexplained === 0n ? "reconciled" : unexplained > 0n ? "review_required" : "inconsistent_values_hold";
      const formatPaise = (amount) => `${amount < 0n ? "-" : ""}${(amount < 0n ? -amount : amount) / 100n}.${String((amount < 0n ? -amount : amount) % 100n).padStart(2, "0")}`;
      c.reconciliation = {
        claim_id: c.id,
        bill_total_paise: bill.toString(), reimbursed_paise: reimbursed.toString(),
        evidence: [{ role: "bill_total", document_id: billSourceId }, { role: "settlement_statement", document_id: settlementSourceId }, ...reviewed.map((d) => ({ role: "supported_deduction", document_id: d.source_document_id }))],
        difference_paise: difference.toString(), supported_deductions: reviewed,
        supported_deductions_paise: supported.toString(), unexplained_paise: unexplained.toString(),
        deduction_assessments: reviewed.map((item) => ({ ...item, assessment: item.deduction_reason && item.bill_item_reference ? "requires_policy_interpretation" : "insufficiently_documented", policy_reference: null, explanation: item.deduction_reason || "No deduction reason was supplied; an itemized explanation is needed." })),
        classification: status === "reconciled" ? "arithmetically_reconciled_policy_basis_unverified" : status === "review_required" ? "unexplained_difference_requires_clarification" : "arithmetically_inconsistent_hold",
        status, conclusion: status === "reconciled" ? "Supplied amounts reconcile arithmetically. The policy basis and admissibility of each documented adjustment remain unverified." : status === "review_required" ? "An amount remains unexplained in the supplied documents. Ask the insurer for an itemized explanation; no fault or wrongful denial is inferred." : "Documented adjustments exceed the bill-to-reimbursement difference. Hold for human review.",
        suggested_query: status === "review_required" ? `For claim ${c.id.slice(0, 8)}, could you provide an itemized explanation for the INR ${formatPaise(unexplained)} difference between the bill total of INR ${formatPaise(bill)} and settlement amount of INR ${formatPaise(reimbursed)}? Please identify each affected bill item, the policy clause relied on, and the calculation. This request does not assert that the deduction was incorrect.` : null,
        at: now(),
      };
      event(c, "settlement_reconciled", { status, difference_paise: difference.toString(), unexplained_paise: unexplained.toString() });
      writeCase(c);
      return json(res, 200, c.reconciliation);
    }
    if (req.method === "POST" && action === "documents") {
      if (c.approved_at)
        return error(
          res,
          409,
          "CLAIM_LOCKED",
          "This approved package is locked. Start a new claim to make changes.",
        );
      const b = await bodyJson(req, res);
      if (!b) return;
      const name = safeText(path.basename(String(b.name || "document")), 120);
      const mime = String(b.mime_type || "");
      const kind = kinds.includes(b.kind) ? b.kind : "other";
      if (!MIME.has(mime))
        return error(
          res,
          415,
          "UNSUPPORTED_TYPE",
          "Upload a PDF, PNG, JPEG, WebP, audio recording or plain text file.",
        );
      if (typeof b.data_base64 !== "string")
        return error(res, 422, "MISSING_FILE", "Choose a file first.");
      if (
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          b.data_base64,
        )
      )
        return error(
          res,
          422,
          "INVALID_ENCODING",
          "The file could not be read. Please choose it again.",
        );
      const data = Buffer.from(b.data_base64, "base64");
      if (data.length > MAX_FILE)
        return error(
          res,
          413,
          "FILE_TOO_LARGE",
          "Each file must be 20 MB or smaller.",
        );
      if (!findFileType(data, mime))
        return error(
          res,
          415,
          "FILE_SIGNATURE_MISMATCH",
          "File contents do not match the selected file type.",
        );
      const docId = crypto.randomUUID();
      const dir = path.join(filesDir, id);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(dir, docId), data, {
        mode: 0o600,
        flag: "wx",
      });
      const doc = {
        id: docId,
        name,
        mime_type: mime,
        kind,
        size_bytes: data.length,
        sha256: crypto.createHash("sha256").update(data).digest("hex"),
        created_at: now(),
        text_content: extractTextFile(data, mime),
      };
      c.documents.push(doc);
      delete c.financial_scenario;
      c.financial_rule_readiness = assessFinancialRuleReadiness(c);
      c.source_evidence_review = summarizeEvidence(c);
      c.status = "COLLECTING_DOCUMENTS";
      event(c, "document_added", {
        document_id: docId,
        kind,
        mime_type: mime,
        size_bytes: data.length,
      });
      writeCase(c);
      return json(res, 201, { ...doc, text_content: undefined });
    }
    if (req.method === "POST" && action === "answers") {
      if (c.approved_at)
        return error(
          res,
          409,
          "CLAIM_LOCKED",
          "This approved package is locked. Start a new claim to make changes.",
        );
      const b = await bodyJson(req, res);
      if (!b) return;
      const fields = [
        "patient_name",
        "policy_number",
        "uin",
        "hospital",
        "admission_date",
        "discharge_date",
        "total_bill_rupees",
        "paid_rupees",
        "bill_number",
        "bill_issue_date",
        "insured_person_name",
        "policy_start_date",
        "policy_end_date",
        "first_policy_commencement_date",
        "treatment_cause",
      ];
      const policyIdentityChanged = Object.hasOwn(b, "uin") &&
        safeText(b.uin, 80) !== c.confirmed.uin;
      for (const f of fields)
        if (Object.hasOwn(b, f))
          c.confirmed[f] = safeText(
            b[f],
            f.includes("name") || f === "hospital" ? 160 : 80,
          );
      c.intake_text = safeText(b.intake_text || c.intake_text);
      delete c.financial_scenario;
      if (policyIdentityChanged) {
        delete c.financial_context;
        event(c, "source_evidence_identity_invalidated", { reason: "claimant_confirmed_uin_changed" });
      }
      c.financial_rule_readiness = assessFinancialRuleReadiness(c);
      c.source_evidence_review = summarizeEvidence(c);
      event(c, "claimant_fields_saved", {
        fields: Object.keys(b).filter((k) => fields.includes(k)),
      });
      writeCase(c);
      return json(res, 200, c);
    }
    if (req.method === "POST" && action === "process") {
      if (c.approved_at)
        return error(
          res,
          409,
          "CLAIM_LOCKED",
          "This approved package is locked. Start a new claim to make changes.",
        );
      const b = await bodyJson(req, res);
      if (!b) return;
      if (sie.configured) {
        if (b.processing_consent !== true)
          return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that claim details may be processed by the configured SIE service.");
        const status = await sie.status();
        if (!status.ready)
          return error(res, 503, "SIE_UNAVAILABLE", "SIE is not ready. No claim messages were generated.");
      }
      const out = processCase(c, !sie.configured);
      if (sie.configured) {
        const targets = [
          ...c.questions.map((item) => ({ item, field: "question" })),
          ...c.findings.map((item) => ({ item, field: "summary" })),
        ];
        for (const { item, field } of targets) {
          const result = await sie.guard(item[field], c.locale);
          c.inference_runs.push({ id: crypto.randomUUID(), operation: "message_guard", model: result.model, latency_ms: result.latency_ms, status: result.allowed ? "safe" : "held", at: now() });
          if (!result.allowed) {
            c.status = "ON_HOLD";
            item[field] = "This item is held for human review.";
          }
        }
        event(c, "sie_outgoing_messages_guarded", { count: targets.length, held: c.inference_runs.filter((run) => run.operation === "message_guard" && run.status === "held").length });
        writeCase(c);
      }
      return json(res, 200, out);
    }
    if (req.method === "POST" && action === "approval") {
      if (c.approved_at)
        return json(res, 200, { status: c.status, approved_at: c.approved_at });
      if (c.status !== "READY_FOR_REVIEW")
        return error(
          res,
          409,
          "NOT_REVIEW_READY",
          "Resolve questions and review findings before approval.",
        );
      const b = await bodyJson(req, res);
      if (!b) return;
      if (b.confirmed !== true)
        return error(
          res,
          422,
          "APPROVAL_REQUIRED",
          "Explicit confirmation is required.",
        );
      c.status = "USER_APPROVED";
      c.approved_at = now();
      event(c, "user_approved", { scope: "local_package_only" });
      writeCase(c);
      return json(res, 200, { status: c.status, approved_at: c.approved_at });
    }
    if (req.method === "GET" && action === "insurer-form") {
      let result;
      try {
        const formSource = c.documents.find((doc) => doc.kind === "claim_form");
        const sourceBytes = formSource
          ? fs.readFileSync(path.join(filesDir, id, formSource.id))
          : null;
        result = await prepareInsurerClaimForm(c, sourceBytes);
      } catch (e) {
        const status = e.code === "APPROVAL_REQUIRED" ? 409 : e.code ? 422 : 500;
        return error(res, status, e.code || "FORM_EXPORT_FAILED", e.message || "The insurer form could not be prepared.");
      }
      event(c, "insurer_form_exported", {
        profile_id: result.profile.id,
        uin: result.profile.uin,
        form_version: result.profile.formVersion,
        populated_field_keys: result.fields.map((field) => field.key),
        unfilled_field_keys: result.unfilled_fields.map((field) => field.key),
        source_document_ids: result.source_document_ids,
      });
      writeCase(c);
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-length": result.bytes.length,
        "content-disposition": `attachment; filename=\"claimsathi-hdfc-ergo-${id.slice(0, 8)}-draft.pdf\"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-unfilled-field-keys": result.unfilled_fields.map((field) => field.key).join(","),
      });
      return res.end(result.bytes);
    }
    if (req.method === "GET" && action === "package") {
      if (!["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status))
        return error(
          res,
          409,
          "APPROVAL_REQUIRED",
          "Approve this review-ready package before exporting.",
        );
      if (c.status !== "PACKAGE_EXPORTED") {
        c.status = "PACKAGE_EXPORTED";
        event(c, "package_exported", {
          files: ["claim.json", "evidence-index.md", "claim-summary.html"],
        });
        writeCase(c);
      }
      return json(res, 200, c);
    }
  }
  if (req.method === "GET" && u.pathname.startsWith("/api/"))
    return error(res, 404, "NOT_FOUND", "API route not found.");
  if (req.method !== "GET" && req.method !== "HEAD")
    return error(res, 405, "METHOD_NOT_ALLOWED", "Method not allowed.");
  const rel =
    u.pathname === "/"
      ? "index.html"
      : decodeURIComponent(u.pathname).replace(/^\/+/, "");
  const target = path.resolve(root, "public", rel);
  if (!target.startsWith(path.resolve(root, "public") + path.sep))
    return error(res, 400, "INVALID_PATH", "Invalid path.");
  fs.readFile(target, (err, data) => {
    if (err) return error(res, 404, "NOT_FOUND", "Page not found.");
    const ext = path.extname(target);
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
    };
    res.writeHead(200, {
      "content-type": types[ext] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "referrer-policy": "no-referrer",
    });
    if (req.method === "HEAD") res.end();
    else res.end(data);
  });
}
const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    if (!res.headersSent)
      error(
        res,
        500,
        "INTERNAL_ERROR",
        "Something went wrong. The local case was not processed.",
      );
  });
});
server.listen(PORT, "0.0.0.0", () =>
  console.log(`ClaimSathi local demo listening on ${PORT}`),
);
