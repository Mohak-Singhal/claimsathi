"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const root = __dirname;
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, "data"));
const casesDir = path.join(dataDir, "cases");
const filesDir = path.join(dataDir, "files");
for (const dir of [casesDir, filesDir])
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const PORT = Number(process.env.PORT || 3000);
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
  "claim_form",
  "other",
];
function safeText(value, max = 4000) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .slice(0, max)
    .trim();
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
    },
    documents: [],
    facts: [],
    findings: [],
    questions: [],
    approved_at: null,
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
function processCase(c) {
  c.status = "EXTRACTING";
  c.questions = [];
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
  if (!policyKnown)
    c.questions.push({
      field: "policy_number_and_uin",
      locale: c.locale,
      question:
        c.locale === "hi"
          ? "कृपया पॉलिसी शेड्यूल से पॉलिसी नंबर और UIN बताएं।"
          : "Please confirm the policy number and UIN from your policy schedule.",
    });
  if (missing.length)
    c.questions.push({
      field: "missing_documents",
      locale: c.locale,
      question: `Please add or confirm: ${missing.map((x) => x.replaceAll("_", " ")).join(", ")}.`,
    });
  if (
    c.documents.some((d) =>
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
    !c.questions.some((q) => q.field === "review_extracted_fields")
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
      missing.length || !policyKnown || !validAmounts
        ? "NEEDS_CLARIFICATION"
        : "ON_HOLD";
    c.findings.push({
      rule_id: "REVIEW-HOLD-LOCAL-01",
      status: "hold",
      amount_paise: null,
      evidence: baseEvidence,
      summary:
        "Manual review required. Local demo does not interpret policy coverage or OCR scanned documents.",
    });
  }
  event(c, "local_validation_completed", {
    status: c.status,
    documents: c.documents.length,
    question_count: c.questions.length,
  });
  writeCase(c);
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
      uin: "SYNTHETIC-UIN-NOT-A-REAL-POLICY",
      hospital: "City Care Hospital",
      admission_date: "2026-11-20",
      discharge_date: "2026-11-24",
      total_bill_rupees: "48500.00",
      paid_rupees: "48500.00",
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
        "SYNTHETIC POLICY SCHEDULE\nPolicy: DEMO-HI-2026-0042\nUIN: SYNTHETIC-UIN-NOT-A-REAL-POLICY\nThis is not an insurance contract.",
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
    /^\/api\/claims\/([a-f0-9-]{36})(?:\/(documents|process|answers|approval|package))?$/,
  );
  if (m) {
    const [, id, action] = m;
    const c = readCase(id);
    if (!c) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
    if (req.method === "GET" && !action) return json(res, 200, c);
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
      ];
      for (const f of fields)
        if (Object.hasOwn(b, f))
          c.confirmed[f] = safeText(
            b[f],
            f.includes("name") || f === "hospital" ? 160 : 80,
          );
      c.intake_text = safeText(b.intake_text || c.intake_text);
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
      const out = processCase(c);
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
