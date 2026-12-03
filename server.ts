// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createSIEProvider } = require("./src/sie-provider");
const { withSIEScope } = require("./src/sie-budget-controller");
const { createClaimRoutes } = require("./src/claim-routes");
const { guardMessage, guardGeneratedPayload } = require("./src/outgoing-message-guard");
const { draftClaimAnswer } = require("./src/claim-qa");
const { evaluateWorkflow } = require("./src/workflow-evaluator");
const { localDemo: evaluateFictionalPolicyDemo } = require("./src/fictional-policy-demo");
const {prepareReview: previewSyntheticReviewerCorrections,
 approveReview: approveSyntheticReviewerCorrections} = require("./src/hackathon-review-workflow");
const {runSyntheticTranscript: runUnseenFictionalOcrChallenge,
 benchmark: benchmarkUnseenFictionalOcrChallenges} = require("./src/hackathon-synthetic-intake");
const { recordedBridge: runHostedOCRPolicyBridge,
  approveSyntheticExport: approveHostedOCRPolicyReview,
  loadRecorded: verifiedHostedOCRSource } = require("./src/hackathon-sie-policy-bridge");
const expenseCatalog = require("./data/expense-catalog/catalog.json");
const { getExpenseCandidates, normalizeExpensePhrase } = require("./src/workflow-evaluator");
const { selectExpenseTerm } = require("./src/expense-selection");
const { PROFILE: HDFC_FORM_PROFILE, prepareInsurerClaimForm } = require("./src/insurer-form");
const { evaluatePolicyRules } = require("./src/policy-rules");
const { ledger: createFinancialLedger } = require("./src/financial-ledger");
const { screenInitialWaitingPeriod } = require("./src/waiting-period");
const { assessFinancialRuleReadiness } = require("./src/financial-rule-definitions");
const { buildPolicyClausePool } = require("./src/policy-clause-retrieval");
const { simulate: simulateFinancialScenario } = require("./src/financial-scenario");
const { recordFact, crosscheckFact, summarizeEvidence } = require("./src/source-evidence");
const { buildBillReview, applyBillReview, refreshBillReview } = require("./src/bill-review");
const { processDocument, buildTypedBillProposal } = require("./src/ocr-pipeline");
const { ocrCacheKey, reusableOcr } = require("./src/ocr-cache");
const { analyzeRetryNeed, executeRetryPlan, defaultBudget, proposalView } = require("./src/ocr-retry");
const { compareCandidates } = require("./src/ocr-candidate-comparison");
const { validateSourceRequest, sourceHeaders } = require("./src/ocr-source-preview");
const { rasterizePdfPages } = require("./src/phase5a-pdf-raster");
const { runEnrichment } = require("./src/sie-enrichment");
const { inspectImageQuality, parseNativePdfFields, nativePdfFieldEvidence } = require("./src/document-intelligence");
const { cropSourceRegion } = require("./src/ocr-image-crop");
const { createPolicyFulltextApi } = require("./src/policy-fulltext-api");
const { createPolicyCorpusStore } = require("./src/policy-corpus-store");
const { createPhase6ReviewService, SCOPES } = require("./src/phase6-review-service");
const { securityHeaders, createRateLimiter, secureUploadPath, assertSecurityMode, encryptAtRest, decryptAtRest, appendAuditEntry, verifyAuditChain, permissionsForClaimRoute, retentionExpiry, retentionExpired, purposeConsentActive, loadExternalStorageKey } = require("./src/security-foundation");
const { createOidcRuntime } = require("./src/oidc-auth");
const { sweepExpiredClaims } = require("./src/phase7-retention");
const root = __dirname;
const securityConfig = assertSecurityMode();
const storageKey = securityConfig.storageKey;
const auditKey = securityConfig.auditKey || null;
const phase6TestAuth = process.env.NODE_ENV === "test" && process.env.CLAIMSATHI_PHASE6_TEST_AUTH === "true" && securityConfig.mode === "local-demo";
const phase6StorageKey = storageKey || (phase6TestAuth && process.env.CLAIMSATHI_PHASE6_TEST_STORAGE_KEY_FILE ? loadExternalStorageKey(process.env.CLAIMSATHI_PHASE6_TEST_STORAGE_KEY_FILE) : null);
const phase6AuditKey = auditKey || (phase6TestAuth && process.env.CLAIMSATHI_PHASE6_TEST_AUDIT_KEY_FILE ? loadExternalStorageKey(process.env.CLAIMSATHI_PHASE6_TEST_AUDIT_KEY_FILE) : null);
let authRuntime = null;
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, "data"));
const casesDir = path.join(dataDir, "cases");
const filesDir = path.join(dataDir, "files");
const globalAuditPath=path.join(dataDir,"audit-chain.jsonl");
for (const dir of [casesDir, filesDir])
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
function checkStorageMode(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("DATA_STORE_SYMLINK_BLOCKED: storage directories may not contain symlinks");
    if (entry.isDirectory()) checkStorageMode(full);
    else if (entry.isFile() && entry.name !== ".DS_Store") {
      const bytes = fs.readFileSync(full);
      const encrypted = bytes.subarray(0, 7).toString("ascii") === "CSGCM1\0";
      if (storageKey && !encrypted) throw new Error("STORAGE_MIGRATION_REQUIRED: plaintext data exists; no files were changed");
      if (!storageKey && encrypted) throw new Error("STORAGE_KEY_REQUIRED: encrypted data exists but no external key was configured");
    }
  }
}
checkStorageMode(casesDir);
checkStorageMode(filesDir);
const PORT = Number(process.env.PORT || 3000);
const sie = createSIEProvider({ auditKey, ledgerDirectory: path.join(dataDir,"sie-usage") });
const apiRateLimiter = createRateLimiter();
const policyCorpusStore = createPolicyCorpusStore({
  directory: path.resolve(process.env.POLICY_CORPUS_DIR || path.join(dataDir, "policy-corpus")),
  encryptionKey: storageKey,
});
let phase6ReviewService = null;
if (phase6StorageKey && phase6AuditKey) {
  phase6ReviewService = createPhase6ReviewService({
    directory: path.join(dataDir, "phase6-review"), encryptionKey: phase6StorageKey, auditKey: phase6AuditKey,
    readDocumentBytes: (claimId, documentId) => readUploadedBytes(claimId, documentId), now,
  });
}
const policyFulltextApi = createPolicyFulltextApi({
  getPolicies: async (_request, selectedIdentity) => policyCorpusStore.getPolicies(selectedIdentity),
  authorize: async ({ body, actor }) => {
    const claimId = String(body?.claim_id || "");
    if (!/^[a-f0-9-]{36}$/.test(claimId)) return false;
    const claim = readCase(claimId);
    if (!claim) return false;
    return !authRuntime || Boolean(actor && authRuntime.isAuthorized(actor, claim, ["claim:read_own", "claim:read_assigned", "claim:read_tenant"]));
  },
});
const authRateLimiter = createRateLimiter({windowMs:60_000,apiLimit:30,expensiveLimit:30,maxKeys:10_000});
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
function appendGlobalAudit(action,metadata={}) {
  if(!auditKey)return;
  let rows=[];
  if(fs.existsSync(globalAuditPath)) {
    if(fs.lstatSync(globalAuditPath).isSymbolicLink())throw new Error("AUDIT_LOG_SYMLINK_BLOCKED");
    const lines=fs.readFileSync(globalAuditPath,"utf8").split("\n").filter(Boolean);
    rows=lines.map(line=>JSON.parse(line));
    if(!verifyAuditChain(rows,auditKey))throw new Error("AUDIT_CHAIN_INTEGRITY_FAILURE");
  }
  const row=appendAuditEntry(rows,action,metadata,auditKey,now());
  const fd=fs.openSync(globalAuditPath,"a",0o600);
  try{fs.writeSync(fd,JSON.stringify(row)+"\n");}finally{fs.closeSync(fd);}
}
function readCase(id) {
  const p = casePath(id);
  if (!p || !fs.existsSync(p)) return null;
  try {
    const bytes = fs.readFileSync(p);
    const plaintext = storageKey ? decryptAtRest(bytes, storageKey, `case:${id}`) : bytes;
    const record = JSON.parse(plaintext.toString("utf8"));
    if (auditKey && !verifyAuditChain(record.audit || [], auditKey)) return null;
    if(securityConfig.retentionDays) {
      const expires=record.retention_expires_at || (Number.isFinite(Date.parse(record.created_at))?retentionExpiry(record.created_at,securityConfig.retentionDays):null);
      if(expires&&retentionExpired(expires)) {
        appendGlobalAudit("retention_data_purged",{claim_id:id,result:"retention_expired"});
        const documentDir=path.join(filesDir,id);if(fs.existsSync(documentDir))fs.rmSync(documentDir,{recursive:true,force:false});
        fs.rmSync(p,{force:false});return null;
      }
    }
    return record;
  } catch {
    return null;
  }
}
function writeCase(c) {
  c.updated_at = now();
  const bytes = Buffer.from(JSON.stringify(c, null, 2), "utf8");
  fs.writeFileSync(casePath(c.id), storageKey ? encryptAtRest(bytes, storageKey, `case:${c.id}`) : bytes, { mode: 0o600 });
}
// An atomic FS reservation makes review revision checks and OCR budget slot
// reservations race-free across cooperating Node processes. A crashed process
// leaves a lock file (fail closed); an operator must inspect before removal.
const mutationLocksDir = path.join(dataDir, "claim-mutation-locks");
fs.mkdirSync(mutationLocksDir, { recursive: true, mode: 0o700 });
// Atomic exclusive lease prevents concurrent paid selective retry inference
// across cooperating processes and across different claims. If a process
// crashes, the lock deliberately stays for operator billing reconciliation.
const ocrInferenceLockPath = path.join(mutationLocksDir, "selective-ocr-inference.lock");
function acquireOCRInferenceLease() {
  let fd;
  try { fd = fs.openSync(ocrInferenceLockPath, "wx", 0o600); }
  catch (e) {
    if (e.code === "EEXIST")
      throw Object.assign(Error("Selective OCR is already running"),
        { code: "OCR_CONCURRENT_INFERENCE_LIMIT" });
    throw e;
  }
  return () => { fs.closeSync(fd); fs.unlinkSync(ocrInferenceLockPath); };
}
function withCaseMutationLock(id, operation) {
  if (!casePath(id)) throw Error("INVALID_CLAIM_REFERENCE");
  const lockPath = path.join(mutationLocksDir, id + ".lock");
  let fd;
  try { fd = fs.openSync(lockPath, "wx", 0o600); }
  catch (e) {
    if (e.code === "EEXIST")
      throw Object.assign(Error("Claim mutation is already in progress"), { code: "CASE_MUTATION_BUSY" });
    throw e;
  }
  try { return operation(); }
  finally { fs.closeSync(fd); fs.unlinkSync(lockPath); }
}
function hasPurposeConsent(c,purpose,version) {
  return purposeConsentActive(c.privacy?.consents||[],purpose,version);
}
// This boundary guards the actual response representation, not a caller-provided
// verdict. Neither raw source documents nor confirmed facts are modified.
async function deliverGuarded(res, status, c, payload = c) {
  const consent = hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion || "local-demo");
  const { payload: safe, records } = await guardGeneratedPayload(payload, {
    locale: c.locale, recipient: "claimant", consent, provider: sie,
  });
  if (records.length) {
    c.message_guard_records ||= [];
    c.message_guard_records.push(...records.map(({ source_sha256, ...record }) => ({ ...record, source_sha256 })));
    c.message_guard_records = c.message_guard_records.slice(-150);
    writeCase(c);
  }
  if (records.some((r) => r.guard.verdict !== "safe") && safe && typeof safe === "object") {
    if (Object.hasOwn(safe, "workflow_preview") && safe.workflow_preview) safe.workflow_preview.message_held_for_review = true;
  }
  return json(res, status, safe);
}
function recordRequestConsent(c, b) {
  if (b?.processing_consent !== true || securityConfig.mode !== "local-demo") return;
  if (hasPurposeConsent(c, "third_party_document_processing", "local-demo")) return;
  c.privacy ||= { consents: [] };
  c.privacy.consents.push({ purpose: "third_party_document_processing", consented: true,
    copy_version: "local-demo", recorded_at: now(), actor_id: "synthetic-local-demo" });
}
function uploadedPath(caseId, documentId) {
  const target = secureUploadPath(filesDir, caseId, documentId);
  const dir = path.dirname(target);
  if (fs.existsSync(dir) && fs.lstatSync(dir).isSymbolicLink()) throw new Error("UPLOAD_SYMLINK_BLOCKED");
  return target;
}
function readUploadedBytes(caseId, documentId) {
  const target = uploadedPath(caseId, documentId);
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(target, flags);
  try {
    if (!fs.fstatSync(fd).isFile()) throw new Error("UPLOAD_NOT_REGULAR_FILE");
    const bytes = fs.readFileSync(fd);
    return storageKey ? decryptAtRest(bytes, storageKey, `document:${caseId}:${documentId}`) : bytes;
  } finally { fs.closeSync(fd); }
}
function writeUploadedBytes(caseId, documentId, data) {
  const target = uploadedPath(caseId, documentId);
  const dir = path.dirname(target);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (fs.lstatSync(dir).isSymbolicLink()) throw new Error("UPLOAD_SYMLINK_BLOCKED");
  const payload = storageKey ? encryptAtRest(data, storageKey, `document:${caseId}:${documentId}`) : data;
  const fd = fs.openSync(target, "wx", 0o600);
  try { fs.writeFileSync(fd, payload); } finally { fs.closeSync(fd); }
}
function event(c, action, detail = {}) {
  if (auditKey) appendAuditEntry(c.audit, action, {
    actor_id: detail.actor_id, claim_id: c.id, document_id: detail.document_id,
    role: detail.role, result: detail.result, reason_code: detail.reason_code,
  }, auditKey, now());
  else c.audit.push({ id: crypto.randomUUID(), action, at: now(), detail });
}
// Rebuilds the layout document the retry planner reasons about, purely from the
// stored OCR result. No inference and no mutation of the primary extraction.
function retryDocumentView(doc) {
  const analysis = doc.extraction?.ocr_json || null;
  const pages = (analysis?.raw_extraction?.pages || []).map((p, index) => ({
    page_number: Number.isInteger(p.ocr_page) ? p.ocr_page : index + 1,
    physical_page: p.physical_page ?? null,
    text: String(p.raw_text || ""), markdown: p.markdown ?? null,
    extraction_method: p.method || doc.extraction?.model || "unknown",
    source_width: p.source_width ?? null, source_height: p.source_height ?? null,
    coordinate_origin: p.coordinate_origin ?? null, coordinate_units: p.coordinate_units ?? null,
    bbox_format: p.bbox_format ?? null, exif_orientation: p.exif_orientation ?? null,
    pdf_raster_already_rotated: p.pdf_raster_already_rotated === true,
    pdf_rotation_degrees: p.pdf_rotation_degrees ?? null,
    blocks: p.blocks || [], confidence: null,
  }));
  return {
    id: doc.id, sha256: doc.sha256, mime_type: doc.mime_type,
    // Physical page count was established with pdf-lib before the initial OCR.
    // OCR page count is a separate, potentially incomplete sequence.
    page_count: Number.isInteger(doc.extraction?.page_count_check?.expected_page_count) ?
      doc.extraction.page_count_check.expected_page_count :
      doc.mime_type === "application/pdf" ? null : 1,
    ocr_page_count: analysis?.document?.page_count ?? pages.length,
    pages, extraction: { engine: doc.extraction?.model || "unknown" },
    latency_ms: doc.extraction?.latency_ms ?? null,
    usage: doc.extraction?.usage || null,
    quality_hold: doc.extraction?.quality_hold || null,
    page_count_check: doc.extraction?.page_count_check || null,
    ocr_audit: doc.extraction?.ocr_audit || null,
  };
}
// Parses a retry candidate with the SAME deterministic layout parser, so the
// comparison is between two readings of the source, not two model opinions.
function candidateComparisonView(candidate, doc) {
  const text = String(candidate.text || "").slice(0, 30000);
  const pages = text.split(/\f/).map((value, index) => ({
    page_number: index + 1, text: value,
    extraction_method: candidate.origin || "retry", confidence: null,
  }));
  const parsed = proposalView(buildTypedBillProposal({
    id: doc.id, sha256: doc.sha256, mime_type: doc.mime_type,
    page_count: pages.length, pages,
    extraction: { engine: candidate.model || candidate.origin || "retry" },
  }, null));
  return { totals: parsed.totals, items: parsed.line_items,
    arithmetic_status: parsed.arithmetic_status };
}
function uploadedSourceBytesIntact(c, documentId) {
  const doc = (c.documents || []).find((d) => d.id === documentId);
  if (!doc || !/^[a-f0-9-]{36}$/.test(doc.id) ||
      !/^[a-f0-9]{64}$/.test(doc.sha256 || "")) return false;
  try {
    const bytes = readUploadedBytes(c.id, doc.id);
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
const UUID_REVIEW = /^[a-f0-9-]{36}$/;
function phase6Status(error) {
  if (["PHASE6_CONFLICT", "PHASE6_SOURCE_STALE"].includes(error.code)) return 409;
  if (["PHASE6_FORBIDDEN", "PHASE6_SEPARATION_OF_DUTIES"].includes(error.code)) return 403;
  if (error.code === "PHASE6_NOT_FOUND") return 404;
  if (error.code === "PHASE6_INTEGRITY_FAILURE") return 503;
  return 422;
}
function phase6DisplayContracts(row, scope = null) {
  if (scope === "calculation_independent") return [];
  return row.artifact.plan.rule_reviews.map((review) => {
    const rule = require("./data/policies/financial-rules-legacy.json").rules.find((item) => item.id === review.rule_id);
    return { id: review.rule_id, title: rule.title, clause: review.clause, printed_pages: review.printed_pages,
      source_sha256: review.rule_source_sha256,
      required_facts: rule.required_facts.map((fact) => ({ key: fact.key, source_kinds: fact.source_kinds || [fact.source_kind] })),
      present_source_fact_count: Object.values(review.evidence_bindings).filter((binding) => binding.status === "source_present").length,
      missing_facts: Object.entries(review.evidence_bindings).filter(([, binding]) => binding.status === "missing").map(([key]) => key),
      calculation_status: "not_implemented_requires_review" };
  });
}
function phase6AdminView(row) {
  return { status: "pending_external_review", revision: row.revision, artifact_sha256: row.artifact.artifact_sha256,
    claim_evidence_sha256: row.artifact.claim_binding.claim_evidence_sha256,
    policy: { profile_id: row.artifact.plan.policy.profile_id, uin: row.artifact.plan.policy.uin, version: row.artifact.plan.policy.version, source_sha256: row.artifact.plan.policy.source_sha256, source_url: require("./data/policies/financial-rules-legacy.json").source_url },
    schedule: { document_id: row.artifact.plan.schedule.document_id, sha256: row.artifact.plan.schedule.sha256, uin: row.artifact.plan.schedule.schedule_uin, byte_integrity: row.artifact.plan.schedule.byte_integrity },
    source_integrity: row.artifact.claim_binding.source_integrity,
    source_inventory: row.artifact.plan.sources.map(({ document_id, kind, sha256, byte_integrity }) => ({ document_id, kind, sha256, byte_integrity })),
    review_contracts: phase6DisplayContracts(row), arithmetic_oracle: row.artifact.plan.calculation_oracle,
    assignments: row.assignments.map(({ reviewer_subject, scope, active, credential_status, independence_status }) => ({ reviewer_subject, scope, active, credential_status, independence_status })),
    submissions: row.artifact.reviews.map((r) => ({ target_id: r.rule_id, decision: r.decision, submitted_at: r.submitted_at, effective: false, credential_status: r.credential_status || "pending_verification" })),
    coverage_decision: null, estimated_payable_paise: null };
}
function phase6View(row, actor, { admin, owner, activeMine, staleEvidence }) {
  const base = { status: staleEvidence ? "stale_evidence_review_blocked" : "pending_external_review", revision: row.revision, artifact_sha256: row.artifact.artifact_sha256,
    claim_evidence_sha256: row.artifact.claim_binding.claim_evidence_sha256,
    source_integrity: { uploaded_documents_verified: !staleEvidence, official_wording_bytes_verified: false },
    review_status: { insurance_domain: "pending", calculation_independent: "pending", formal_acceptance: "pending_external_domain_acceptance" },
    policy: { uin: row.artifact.plan.policy.uin, version: row.artifact.plan.policy.version, source_sha256: row.artifact.plan.policy.source_sha256 },
    submissions: row.artifact.reviews.map((r) => ({ target_id: r.rule_id, decision: r.decision, submitted_at: r.submitted_at, effective: false })) };
  if (owner) return { ...base, schedule_status: "uploaded_source_bytes_hash_verified", coverage_decision: null, estimated_payable_paise: null };
  if (admin) return phase6AdminView(row);
  const scopes = activeMine.map((a) => a.scope);
  const scope = scopes[0];
  return { ...base,
    my_assignments: activeMine.map((a) => ({ scope: a.scope, active: a.active, credential_status: a.credential_status, independence_status: a.independence_status })),
    review_contracts: phase6DisplayContracts(row, scope),
    arithmetic_oracle: scope === "calculation_independent" ? row.artifact.plan.calculation_oracle : undefined,
    source_inventory: row.artifact.plan.sources.filter((s) => s.kind !== "policy_wording").map(({ document_id, kind, sha256, byte_integrity }) => ({ document_id, kind, sha256, byte_integrity })),
    submissions: row.artifact.reviews.filter((r) => r.oidc_subject === actor.user_id).map((r) => ({ target_id: r.rule_id, decision: r.decision, submitted_at: r.submitted_at, effective: false, rationale: r.rationale })),
    coverage_decision: null, estimated_payable_paise: null };
}
function listCases() {
  return fs
    .readdirSync(casesDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readCase(path.basename(f, ".json")))
    .filter(Boolean)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}
function createCase(input = {}, actor = null) {
  const c = {
    id: crypto.randomUUID(),
    ...(actor ? { owner_id:actor.user_id, tenant_id:actor.tenant_id } : {}),
    status: "INTAKE",
    locale: ["hi", "en", "hinglish"].includes(input.locale)
      ? input.locale
      : "en",
    created_at: now(),
    updated_at: now(),
    ...(securityConfig.retentionDays?{retention_policy_id:securityConfig.retentionPolicyId,retention_expires_at:retentionExpiry(now(),securityConfig.retentionDays)}:{ }),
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
    privacy: { consents: [] },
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
  const phase6Json = async () => {
    if (!phase6ReviewService) { error(res, 503, "PHASE6_SECURE_STORAGE_REQUIRED", "Secure Phase 6 storage keys are not configured."); return null; }
    return await bodyJson(req, res);
  };
  const phase6PublicProfile = (profile) => profile && ({ profile_id: profile.profile_id, claimed_professional_role: profile.claimed_professional_role,
    credential_summary: profile.credential_summary, scope: profile.scope, verification_status: profile.verification_status,
    qualification_status: profile.qualification_status, independence_status: profile.independence_status,
    qualification_reference: profile.qualification_reference, credential_issuer: profile.credential_issuer,
    credential_expires_at: profile.credential_expires_at, verification_method: profile.verification_method,
    verifier_subject: profile.verifier_subject, verifier_evidence_reference: profile.verifier_evidence_reference,
    independence_declaration: profile.independence_declaration, conflict_declaration: profile.conflict_declaration,
    account_status: profile.account_status, created_at: profile.created_at, updated_at: profile.updated_at });
  if (u.pathname === "/api/expert-review/profile" && req.method === "GET") {
    if (!phase6ReviewService) return error(res, 503, "PHASE6_SECURE_STORAGE_REQUIRED", "Secure Phase 6 storage keys are not configured.");
    if (req.claimsathiActor?.role !== "reviewer") return error(res, 403, "PHASE6_FORBIDDEN", "Reviewer account required.");
    return json(res, 200, { profile: phase6PublicProfile(phase6ReviewService.getProfile(req.claimsathiActor)) });
  }
  if (u.pathname === "/api/expert-review/profile" && req.method === "POST") {
    const b = await phase6Json(); if (!b) return;
    try { const profile = phase6ReviewService.registerProfile(req.claimsathiActor, b); return json(res, 201, { profile: phase6PublicProfile(profile) }); }
    catch (e) { return error(res, 400, e.code || "PHASE6_INVALID", "Reviewer profile could not be recorded."); }
  }
  const verificationMatch = u.pathname.match(/^\/api\/expert-review\/profiles\/([^/]+)\/verification-evidence$/);
  if (verificationMatch && req.method === "POST") {
    const b = await phase6Json(); if (!b) return;
    try {
      const profile = phase6ReviewService.recordVerificationEvidence(req.claimsathiActor, req.claimsathiActor?.tenant_id, decodeURIComponent(verificationMatch[1]), b);
      return json(res, 200, { profile: phase6PublicProfile(profile), verification_effective: false });
    } catch (e) { return error(res, e.code === "PHASE6_FORBIDDEN" || e.code === "PHASE6_SEPARATION_OF_DUTIES" ? 403 : 400, e.code || "PHASE6_INVALID", "Verification evidence remains pending and could not promote reviewer status."); }
  }
  if (u.pathname === "/api/expert-review/assignments" && req.method === "GET") {
    if (!phase6ReviewService) return error(res, 503, "PHASE6_SECURE_STORAGE_REQUIRED", "Secure Phase 6 storage keys are not configured.");
    if (req.claimsathiActor?.role !== "reviewer") return error(res, 403, "PHASE6_FORBIDDEN", "Reviewer account required.");
    return json(res, 200, { assignments: phase6ReviewService.listAssignments(req.claimsathiActor) });
  }
  const phase6Match = u.pathname.match(/^\/api\/claims\/([a-f0-9-]{36})\/expert-review(?:\/(prepare|assign|submit|revoke|audit))?$/);
  if (phase6Match) {
    if (!phase6ReviewService) return error(res, 503, "PHASE6_SECURE_STORAGE_REQUIRED", "Secure Phase 6 storage keys are not configured.");
    const [, claimId, action] = phase6Match, actor = req.claimsathiActor, claim = readCase(claimId);
    if (!claim) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
    if (!actor || actor.tenant_id !== claim.tenant_id) return error(res, 403, "PHASE6_FORBIDDEN", "You cannot access this review.");
    if (req.method === "POST") { /* CSRF is enforced in secureApiAuthorization before routing. */ }
    if (req.method === "POST" && action === "prepare") {
      const b = await phase6Json(); if (!b) return;
      if (actor.role !== "administrator" || !UUID_REVIEW.test(b.schedule_document_id || "")) return error(res, 403, "PHASE6_FORBIDDEN", "Administrator and an exact schedule document are required.");
      try { const row = phase6ReviewService.prepare(actor, claim, b); return json(res, 201, phase6AdminView(row)); }
      catch (e) { return error(res, phase6Status(e), e.code || "PHASE6_INVALID", "Review preparation failed closed; confirm exact policy identity and source evidence."); }
    }
    let row;
    try { row = phase6ReviewService.read(claim); } catch { return error(res, 503, "PHASE6_INTEGRITY_FAILURE", "Review integrity verification failed."); }
    if (!row) return error(res, 404, "PHASE6_REVIEW_NOT_FOUND", "No expert review has been prepared for this claim.");
    const admin = actor.role === "administrator", owner = actor.role === "claimant" && actor.user_id === claim.owner_id;
    const activeMine = row.assignments.filter((a) => a.active && a.reviewer_subject === actor.user_id);
    const reviewer = actor.role === "reviewer" && activeMine.length > 0;
    if (action === "assign" && req.method === "POST") {
      const b = await phase6Json(); if (!b) return;
      if (!admin) return error(res, 403, "PHASE6_FORBIDDEN", "Same-tenant administrator required.");
      try { const result = phase6ReviewService.assign(actor, claim, b); return json(res, 201, { status: "pending_external_review", ...result, effective: false }); }
      catch (e) { return error(res, phase6Status(e), e.code || "PHASE6_INVALID", "Reviewer assignment failed closed."); }
    }
    if (action === "revoke" && req.method === "POST") {
      const b = await phase6Json(); if (!b) return;
      if (!admin) return error(res, 403, "PHASE6_FORBIDDEN", "Same-tenant administrator required.");
      try { const result = phase6ReviewService.revoke(actor, claim, b); return json(res, 200, { status: "pending_external_review", ...result }); }
      catch (e) { return error(res, phase6Status(e), e.code || "PHASE6_INVALID", "Reviewer assignment could not be revoked."); }
    }
    if (action === "submit" && req.method === "POST") {
      const b = await phase6Json(); if (!b) return;
      if (!reviewer) return error(res, 403, "PHASE6_FORBIDDEN", "An active reviewer assignment is required.");
      try { const result = phase6ReviewService.submit(actor, claim, b); return json(res, 201, { status: "assertion_recorded_pending_verification", ...result, effective: false, coverage_decision: null, estimated_payable_paise: null }); }
      catch (e) { return error(res, phase6Status(e), e.code || "PHASE6_INVALID", "Review assertion could not be recorded."); }
    }
    if (req.method !== "GET") return error(res, 405, "METHOD_NOT_ALLOWED", "Method not allowed.");
    if (action === "audit") {
      if (!admin && !reviewer && !owner) return error(res, 403, "PHASE6_FORBIDDEN", "You cannot access this audit trail.");
      const events = admin ? row.audit : owner ? row.audit.map(({ sequence, at, action: eventAction, artifact_revision }) => ({ sequence, at, action: eventAction, artifact_revision })) : row.audit.filter((e) => e.actor_subject === actor.user_id).map((e) => ({ sequence: e.sequence, at: e.at, action: e.action, artifact_revision: e.artifact_revision, artifact_sha256: e.artifact_sha256, previous_hash: e.previous_hash, hash: e.hash }));
      return json(res, 200, { integrity: { valid: phase6ReviewService.auditValid(row), algorithm: "HMAC-SHA256", events } });
    }
    if (!admin && !owner && !reviewer) return error(res, 403, "PHASE6_FORBIDDEN", "You cannot access this review.");
    const staleEvidence = row.artifact.claim_binding.claim_evidence_sha256 !== phase6ReviewService.currentEvidenceHash(claim) || !phase6ReviewService.verifyBoundSources(claim, row);
    return json(res, 200, phase6View(row, actor, { admin, owner, activeMine, staleEvidence }));
  }
  if (req.method === "GET" && u.pathname === "/api/health")
    return json(res, 200, {
      status: "ok",
      mode: securityConfig.mode,
      external_submission: false,
    });
  if (req.method === "GET" && u.pathname === "/api/sie/status")
    return json(res, 200, await sie.status());
  if (req.method === "POST" && u.pathname === "/api/policy/retrieve") {
    const body = await bodyJson(req, res);
    if (!body) return;
    const result = await policyFulltextApi({ method: req.method, pathname: u.pathname, body, actor: req.claimsathiActor });
    return json(res, result.status, result.body);
  }
  if (req.method === "GET" && u.pathname === "/api/claims")
    return json(res, 200, {
      items: (authRuntime ? authRuntime.filterClaims(req.claimsathiActor,listCases()) : listCases()).map((c) => ({
        id: c.id,
        status: c.status,
        locale: c.locale,
        updated_at: c.updated_at,
      })),
    });
  if (req.method === "GET" && u.pathname === "/api/privacy/consent") {
    const c=readCase(u.searchParams.get("claim_id"));
    if(!c) return error(res,404,"CLAIM_NOT_FOUND","Claim not found.");
    if(authRuntime&&!authRuntime.isAuthorized(req.claimsathiActor,c,["claim:read_own"]))return error(res,403,"FORBIDDEN","You cannot access this claim.");
    return json(res,200,{copy_version:securityConfig.consentCopyVersion || null,consents:c.privacy?.consents || []});
  }
  if (req.method === "POST" && u.pathname === "/api/privacy/consent") {
    const b=await bodyJson(req,res);if(!b)return;
    const c=readCase(b.claim_id);if(!c)return error(res,404,"CLAIM_NOT_FOUND","Claim not found.");
    if(authRuntime&&!authRuntime.isAuthorized(req.claimsathiActor,c,["claim:write_own"]))return error(res,403,"FORBIDDEN","You cannot change consent for this claim.");
    const purpose=b.purpose;
    if(!["third_party_document_processing","claim_preparation"].includes(purpose)||typeof b.consented!=="boolean")
      return error(res,400,"INVALID_CONSENT","Choose a supported purpose and explicit consent value.");
    if(securityConfig.mode==="oidc"&&b.copy_version!==securityConfig.consentCopyVersion)
      return error(res,409,"CONSENT_COPY_VERSION_MISMATCH","Review the current consent notice before recording consent.");
    c.privacy ||= {consents:[]};
    c.privacy.consents.push({purpose,consented:b.consented,copy_version:securityConfig.consentCopyVersion || b.copy_version || "local-demo",recorded_at:now(),actor_id:req.claimsathiActor?.user_id || "synthetic-local-demo"});
    appendGlobalAudit("consent_recorded",{actor_id:req.claimsathiActor?.user_id,claim_id:c.id,result:b.consented?"granted":"withdrawn",reason_code:purpose});
    event(c,"consent_recorded",{actor_id:req.claimsathiActor?.user_id,role:req.claimsathiActor?.role,result:b.consented?"granted":"withdrawn"});
    writeCase(c);return json(res,200,{status:"recorded",purpose,consented:b.consented});
  }
  if (req.method === "GET" && u.pathname === "/api/privacy/export") {
    const c=readCase(u.searchParams.get("claim_id"));if(!c)return error(res,404,"CLAIM_NOT_FOUND","Claim not found.");
    if(authRuntime&&!authRuntime.isAuthorized(req.claimsathiActor,c,["claim:export_own"]))return error(res,403,"FORBIDDEN","You cannot export this claim.");
    const docs=[];
    for(const doc of c.documents||[]) { try { docs.push({...doc,content_base64:readUploadedBytes(c.id,doc.id).toString("base64")}); } catch { return error(res,409,"EXPORT_DOCUMENT_UNAVAILABLE","A document could not be read; export stopped."); } }
    event(c,"privacy_export_created",{actor_id:req.claimsathiActor?.user_id,role:req.claimsathiActor?.role,result:"success"});writeCase(c);
    appendGlobalAudit("privacy_export_created",{actor_id:req.claimsathiActor?.user_id,claim_id:c.id,result:"success"});
    return deliverGuarded(res,200,c,{format:"claimsathi-user-export-v1",exported_at:now(),claim:c,documents:docs});
  }
  if (req.method === "DELETE" && u.pathname === "/api/privacy/data") {
    if(securityConfig.mode!=="oidc"||!securityConfig.retentionPolicyId)
      return error(res,503,"RETENTION_POLICY_UNCONFIGURED","A reviewed retention policy is required before deletion requests can be processed.");
    const b=await bodyJson(req,res);if(!b)return;
    const c=readCase(b.claim_id);if(!c)return error(res,404,"CLAIM_NOT_FOUND","Claim not found.");
    if(authRuntime&&!authRuntime.isAuthorized(req.claimsathiActor,c,["claim:write_own"]))return error(res,403,"FORBIDDEN","You cannot delete this claim.");
    const claimFile=casePath(c.id),documentDir=path.join(filesDir,c.id);
    event(c,"privacy_deletion_confirmed",{actor_id:req.claimsathiActor?.user_id,role:req.claimsathiActor?.role,result:"success"});writeCase(c);
    appendGlobalAudit("privacy_deletion_confirmed",{actor_id:req.claimsathiActor?.user_id,claim_id:c.id,result:"success"});
    if(fs.existsSync(documentDir))fs.rmSync(documentDir,{recursive:true,force:false});
    fs.rmSync(claimFile,{force:false});
    return json(res,200,{status:"deleted",claim_id:c.id,policy_id:securityConfig.retentionPolicyId,deleted_at:now(),backup_expiry_status:"not_managed_by_this_app"});
  }
  if (req.method === "POST" && u.pathname === "/api/claims") {
    const b = await bodyJson(req, res);
    if (!b) return;
    const c = createCase(b,req.claimsathiActor || null);
    return json(res, 201, c);
  }
  if (req.method === "GET" && u.pathname === "/api/demo/sie-policy-bridge/source-image") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Synthetic evidence not enabled in secure mode.");
    try {
      const {record,sourceBytes}=verifiedHostedOCRSource();
      res.writeHead(200,{
        "Content-Type":"image/png",
        "Content-Length":sourceBytes.length,
        "Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff",
        "X-Synthetic-Evidence-Source-SHA256":record.source_sha256
      });
      return res.end(sourceBytes);
    }catch {
      return error(res,503,"SYNTHETIC_IMAGE_EVIDENCE_NOT_VERIFIED",
        "The sample source image did not pass its integrity check.");
    }
  }
  if (req.method === "GET" && u.pathname === "/api/demo/sie-policy-bridge") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Synthetic evidence not enabled in secure mode.");
    try{
      return json(res,200,runHostedOCRPolicyBridge(
        u.searchParams.get("variant")||"complete",
        u.searchParams.get("locale")||"en"));
    }catch(e){
      if(["BRIDGE_VARIANT_UNSUPPORTED","BRIDGE_LOCALE_UNSUPPORTED"].includes(e.message))
        return error(res,400,e.message,"Select a supported fictional example.");
      return error(res,503,"SIE_POLICY_BRIDGE_EVIDENCE_NOT_VERIFIED",
        "Synthetic evidence or policy could not be verified. No claim was prepared.");
    }
  }
  if (req.method === "POST" && u.pathname === "/api/demo/sie-policy-bridge/approve") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Synthetic approval is disabled in secure mode.");
    const b=await bodyJson(req,res);if(!b)return;
    try {
      const result=approveHostedOCRPolicyReview({
        variant:b.variant,locale:b.locale,
        expected_review_digest_sha256:b.expected_review_digest_sha256,
        confirmed:b.confirmed,reviewer_alias:b.reviewer_alias
      });
      // A synthetic approval only authorizes a local JSON download. It does
      // not mark any real claim approved or send money or external messages.
      return json(res,200,result);
    }catch(e){
      const known=[
        "BRIDGE_EXPLICIT_HUMAN_CONFIRMATION_REQUIRED",
        "BRIDGE_SYNTHETIC_REVIEWER_ALIAS_INVALID",
        "BRIDGE_SOURCE_OR_REVIEW_STATE_STALE",
        "BRIDGE_CLARIFICATION_REQUIRED_NO_EXPORT",
      ];
      if(known.includes(e.message))
        return error(res,409,e.message,"No synthetic export approved; review the latest evidence.");
      if(["BRIDGE_VARIANT_UNSUPPORTED","BRIDGE_LOCALE_UNSUPPORTED"].includes(e.message))
        return error(res,400,e.message,"Select a supported fictional example.");
      return error(res,503,"BRIDGE_APPROVAL_SAFETY_CHECK_FAILED",
        "No synthetic export was approved.");
    }
  }
  if (req.method === "GET" && u.pathname === "/api/demo/intake/challenges") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Synthetic stress lab unavailable in secure mode.");
    try{
      return json(res,200,benchmarkUnseenFictionalOcrChallenges());
    }catch {
      return error(res,503,"INTAKE_STRESS_EVIDENCE_NOT_VERIFIED","No synthetic benchmark is available.");
    }
  }
  if (req.method === "GET" && u.pathname === "/api/demo/intake/challenge") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Synthetic stress lab unavailable in secure mode.");
    try{
      return json(res,200,runUnseenFictionalOcrChallenge({
       name:u.searchParams.get("name"),locale:u.searchParams.get("locale")||"en"
      }));
    }catch(e){
      if(/^INTAKE_(?:UNKNOWN_CHALLENGE|CASE_NAME_INVALID|LOCALE_UNSUPPORTED)$/.test(e.message))
       return error(res,400,e.message,"Select a published fictional challenge name.");
      return error(res,503,"INTAKE_STRESS_CASE_UNAVAILABLE","No synthetic challenge was evaluated.");
    }
  }
  if (req.method === "POST" && u.pathname === "/api/demo/reviewer/preview") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Fictional reviewer lab unavailable in secure mode.");
    const b=await bodyJson(req,res);if(!b)return;
    try{
      return json(res,200,previewSyntheticReviewerCorrections({
       variant:b.variant,locale:b.locale,corrections:b.corrections
      }));
    }catch(e){
      if(/^REVIEW_/.test(e.message))
       return error(res,422,e.message,"Invalid fictional correction or insufficient evidence.");
      return error(res,503,"REVIEW_PREVIEW_FAILED_CLOSED","No synthetic review was prepared.");
    }
  }
  if (req.method === "POST" && u.pathname === "/api/demo/reviewer/approve") {
    if(authRuntime) return error(res,404,"NOT_FOUND","Fictional reviewer lab unavailable in secure mode.");
    const b=await bodyJson(req,res);if(!b)return;
    try{
      return json(res,200,approveSyntheticReviewerCorrections({
       variant:b.variant,locale:b.locale,corrections:b.corrections,
       expected_revision_digest_sha256:b.expected_revision_digest_sha256,
       confirmed:b.confirmed,reviewer_alias:b.reviewer_alias
      }));
    }catch(e){
      if(/^REVIEW_/.test(e.message))
       return error(res,409,e.message,"The revision was not verified or approval is blocked.");
      return error(res,503,"REVIEW_APPROVAL_FAILED_CLOSED","No synthetic export was approved.");
    }
  }
  if (req.method === "GET" && u.pathname === "/api/demo/fictional-policy") {
    // Public synthetic example only. LIVE deterministic rule execution
    // (not hosted SIE inference, not a real insurer/policy decision).
    if (authRuntime) return error(res,404,"NOT_FOUND","Fictional demo disabled in secure mode.");
    const variant=u.searchParams.get("variant")||"complete";
    const locale=u.searchParams.get("locale")||"en";
    try {
      const result=evaluateFictionalPolicyDemo(variant,locale);
      return json(res,200,{...result,
        mode:"LIVE_LOCAL_FICTIONAL_RULES_NOT_SIE_INFERENCE",
        external_messages_sent:0,sie_inference_calls:0});
    }catch(e){
      if(/^FICTIONAL_(?:DEMO_VARIANT_UNSUPPORTED|LOCALE_UNSUPPORTED)$/.test(e.message))
        return error(res,400,e.message,"Choose a supported fictional scenario or language.");
      return error(res,503,"FICTIONAL_DEMO_UNAVAILABLE",
        "The fictional sources could not be safely evaluated.");
    }
  }
  if (req.method === "GET" && u.pathname === "/api/demo/hackathon") {
    if (authRuntime) return error(res, 404, "NOT_FOUND", "Synthetic local demo is disabled in secure mode.");
    const directory = path.join(root, "work/hackathon-final-evidence");
    const runs = fs.existsSync(directory) ? fs.readdirSync(directory)
      .filter((item) => /^run-\d{4}-/.test(item) &&
        fs.existsSync(path.join(directory, item, "evidence-manifest.json"))).sort().reverse() : [];
    if (!runs.length) return json(res, 200, { status: "NO_RECORDED_RUN",
      synthetic_only: true, cases: [], note: "Run npm run demo:hackathon with configured SIE to produce recorded live evidence." });
    const dir = path.join(directory, runs[0]);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "evidence-manifest.json"), "utf8"));
    if (manifest.synthetic_only !== true) return error(res, 409, "NOT_SYNTHETIC", "Recorded evidence is not synthetic.");
    const report = JSON.parse(fs.readFileSync(path.join(dir, "execution-report.json"), "utf8"));
    const cases = (report.cases || []).map((row) => {
      const filename = row.id.replace("case-", "case_").replaceAll("-", "_") + ".json";
      if (!/^case_[a-z0-9_]+\.json$/.test(filename)) return null;
      const filepath = path.join(dir, filename);
      if (!fs.existsSync(filepath)) return null;
      const result = JSON.parse(fs.readFileSync(filepath, "utf8"));
      const preview = result.outcome?.workflow_preview || {};
      return { id: row.id, scenario: row.scenario, locale: row.locale,
        sources: row.sources, workflow_status: row.workflow_status,
        checked_at: report.finished_at, checks: row.checks,
        typed_record: preview.typed_record || null,
        matching: preview.expense_mappings || [],
        rules: preview.rule_results || [],
        guard: preview.guard || null, questions: preview.questions || [],
        final_message: preview.guard?.allowed === true ? preview.outgoing_message : null,
        // Recorded older runs guard the claimant reply but did not separately
        // guard the insurer draft. Never expose that unverified second message.
        query_draft: preview.query_guard?.allowed === true ? preview.query_draft : null,
        insurer_draft_requires_guard: Boolean(preview.query_draft && !preview.query_guard?.allowed),
        human_approval_required: preview.human_approval_required,
        external_submission_allowed: preview.submission_allowed,
      };
    }).filter(Boolean);
    return json(res, 200, {
      mode: "recorded_hosted_evaluation", synthetic_only: true,
      run_id: report.run_id, run_at: report.finished_at,
      overall_status: report.overall_status, cases,
      note: "Recorded results from actual synthetic HTTP uploads and configured SIE processing. This is not a live inference triggered by viewing the page.",
    });
  }
  if (req.method === "POST" && u.pathname === "/api/demo") {
    if (authRuntime) return error(res, 404, "NOT_FOUND", "Synthetic local demo endpoint is disabled in OIDC mode.");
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
        buf = Buffer.from(text, "utf8");
      writeUploadedBytes(c.id, docId, buf);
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
    return deliverGuarded(res, 201, c);
  }
  // Authorised original-document bytes for human verification. The path never
  // exposes a filesystem location: the case id and document id are resolved
  // through the existing encrypted upload store.
  const sourceMatch = u.pathname.match(
    /^\/api\/claims\/([a-f0-9-]{36})\/document-source\/([a-f0-9-]{36})$/,
  );
  if (req.method === "GET" && sourceMatch) {
    const owner = readCase(sourceMatch[1]);
    if (!owner) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
    const doc = (owner.documents || []).find((d) => d.id === sourceMatch[2]) || null;
    const checked = validateSourceRequest({ claimId: sourceMatch[1],
      documentId: sourceMatch[2], document: doc, mimeType: doc?.mime_type || null });
    if (!checked.ok)
      return error(res, checked.code === "DOCUMENT_NOT_FOUND" ? 404 : 415,
        checked.code, "This document cannot be displayed.");
    let bytes;
    try { bytes = readUploadedBytes(owner.id, doc.id); }
    catch { return error(res, 404, "SOURCE_UNAVAILABLE", "The original document could not be read."); }
    if (!Buffer.isBuffer(bytes) || !bytes.length)
      return error(res, 404, "SOURCE_UNAVAILABLE", "The original document could not be read.");
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== doc.sha256)
      return error(res, 409, "SOURCE_HASH_MISMATCH", "The uploaded source bytes no longer match the stored source hash.");
    const pageCount = Number.isInteger(doc.extraction?.page_count_check?.expected_page_count)
      ? doc.extraction.page_count_check.expected_page_count : null;
    try {
      res.writeHead(200, sourceHeaders({ mimeType: checked.mime_type,
        filename: doc.name || null, pageCount }));
    } catch {
      return error(res, 415, "SOURCE_PREVIEW_UNSUPPORTED_TYPE", "This document cannot be displayed.");
    }
    return res.end(bytes);
  }
  // Claim subroutes live in claim-routes.js; null means nothing matched here.
  if (u.pathname.startsWith("/api/claims/")) {
    const settled = await claimRoutesForRequest()(req, res, u);
    if (settled !== null) return settled;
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
      ".mjs": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
    };
    res.writeHead(200, {
      "content-type": types[ext] || "application/octet-stream",
      "x-content-type-options": "nosniff",
      "content-security-policy":
        "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      "referrer-policy": "no-referrer",
    });
    if (req.method === "HEAD") res.end();
    else res.end(data);
  });
}
function secureApiAuthorization(req,pathname) {
  if (pathname === "/api/health") return null;
  if (!authRuntime) {
    if (phase6TestAuth && pathname.startsWith("/api/")) {
      const subject = req.headers["x-phase6-test-subject"], tenant = req.headers["x-phase6-test-tenant"], role = req.headers["x-phase6-test-role"];
      if (typeof subject !== "string" || typeof tenant !== "string" || !["claimant", "reviewer", "administrator"].includes(role))
        return { status: 401, code: "PHASE6_TEST_IDENTITY_REQUIRED", message: "Synthetic test identity required." };
      if (!new Set(["GET", "HEAD", "OPTIONS"]).has(req.method)) {
        const expectedOrigin = `${req.socket.encrypted ? "https" : "http"}://${req.headers.host || ""}`;
        if (req.headers.origin !== expectedOrigin || req.headers["x-csrf-token"] !== "phase6-synthetic-test-csrf")
          return { status: 403, code: "CSRF_VALIDATION_FAILED", message: "Request security check failed." };
      }
      req.claimsathiActor = { user_id: subject, tenant_id: tenant, role };
    }
    return null;
  }
  const actor=authRuntime.authenticate(req);
  if (!actor) return {status:401,code:"AUTHENTICATION_REQUIRED",message:"Sign in to continue."};
  if (!authRuntime.verifyCsrf(req)) return {status:403,code:"CSRF_VALIDATION_FAILED",message:"Request security check failed."};
  if (/^\/api\/(?:expert-review(?:\/|$)|claims\/[a-f0-9-]{36}\/expert-review(?:\/|$))/.test(pathname)) { req.claimsathiActor=actor; return null; }
  if(pathname.startsWith("/api/privacy/")) { req.claimsathiActor=actor; return null; }
  if(pathname === "/api/policy/retrieve" && req.method === "POST") { req.claimsathiActor=actor; return null; }
  if (pathname === "/api/claims" && req.method === "GET") { req.claimsathiActor=actor; return null; }
  if (pathname === "/api/claims" && req.method === "POST") {
    const draft={owner_id:actor.user_id,tenant_id:actor.tenant_id};
    if (!authRuntime.isAuthorized(actor,draft,["claim:create"])) return {status:403,code:"FORBIDDEN",message:"You are not allowed to create a claim."};
    req.claimsathiActor=actor; return null;
  }
  if (pathname === "/api/sie/status" && req.method === "GET") { req.claimsathiActor=actor; return null; }
  const m=pathname.match(/^\/api\/claims\/([a-f0-9-]{36})(?:\/([a-z-]+)(?:\/([a-f0-9-]{36}))?)?$/);
  if (!m) return {status:403,code:"FORBIDDEN",message:"This action is not available."};
  const claim=readCase(m[1]);
  if (!claim) { req.claimsathiActor=actor; return null; }
  const permissions=permissionsForClaimRoute(req.method,m[2]);
  if (!permissions.length || !authRuntime.isAuthorized(actor,claim,permissions)) return {status:403,code:"FORBIDDEN",message:"You are not allowed to access this claim."};
  req.claimsathiActor=actor;
  return null;
}
const handleRequest = async (req,res) => {
  for (const [name, value] of Object.entries(securityHeaders({ secureTransport: Boolean(req.socket.encrypted) })))
    res.setHeader(name, value);
  let requestPath = "/";
  try { requestPath = new URL(req.url, "http://localhost").pathname; } catch {}
  if (authRuntime && requestPath.startsWith("/auth/")) {
    const limit=authRateLimiter.check({address:req.socket.remoteAddress,pathname:requestPath});
    if(!limit.allowed) {
      res.setHeader("retry-after",String(limit.retry_after_seconds));
      return error(res,429,"AUTH_RATE_LIMITED","Too many authentication requests. Try again shortly.");
    }
    try { if (await authRuntime.handleAuthRequest(req,res)) return; }
    catch { if (!res.headersSent) return error(res,400,"AUTHENTICATION_FAILED","Sign-in could not be completed."); }
  }
  if (requestPath === "/api" || requestPath.startsWith("/api/")) {
    const rate = apiRateLimiter.check({ address: req.socket.remoteAddress, pathname: requestPath });
    if (!rate.allowed) {
      res.setHeader("retry-after", String(rate.retry_after_seconds));
      return error(res, 429, "RATE_LIMITED", "Too many requests. Please wait before trying again.");
    }
    const denied=secureApiAuthorization(req,requestPath);
    if(denied) return error(res,denied.status,denied.code,denied.message);
  }
  // Scope every downstream SIE dispatch to the authenticated request.
  // AsyncLocalStorage follows awaited OCR, enrichment and guard calls.
  const serve = () => route(req,res).catch(() => {
    if (!res.headersSent)
      error(res,500,"INTERNAL_ERROR","Something went wrong. The local case was not processed.");
  });
  if(process.env.NODE_ENV==="production" && req.claimsathiActor)
    return withSIEScope(req.claimsathiActor,serve);
  return serve();
};
// Lazily built so each dependency above is already initialised.
let claimRoutes = null;
const claimRoutesForRequest = () =>
  (claimRoutes ??= createClaimRoutes({
    MAX_FILE,
    MIME,
    acquireOCRInferenceLease,
    amountPaise,
    analyzeRetryNeed,
    appendGlobalAudit,
    applyBillReview,
    assessFinancialRuleReadiness,
    bodyJson,
    buildBillReview,
    buildPolicyClausePool,
    buildTypedBillProposal,
    candidateComparisonView,
    compareCandidates,
    createFinancialLedger,
    cropSourceRegion,
    crosscheckFact,
    defaultBudget,
    deliverGuarded,
    draftClaimAnswer,
    error,
    evaluateWorkflow,
    event,
    executeRetryPlan,
    extractTextFile,
    findExpenseMentions,
    findFileType,
    getExpenseCandidates,
    guardMessage,
    hasPurposeConsent,
    inspectImageQuality,
    json,
    kinds,
    normalizeExpensePhrase,
    now,
    ocrCacheKey,
    path,
    prepareInsurerClaimForm,
    processCase,
    processDocument,
    parseNativePdfFields,
    nativePdfFieldEvidence,
    proposalView,
    rasterizePdfPages,
    readCase,
    readUploadedBytes,
    recordFact,
    recordRequestConsent,
    refreshBillReview,
    retryDocumentView,
    reusableOcr,
    runEnrichment,
    safeText,
    securityConfig,
    selectExpenseTerm,
    sie,
    simulateFinancialScenario,
    summarizeEvidence,
    uploadedSourceBytesIntact,
    withCaseMutationLock,
    writeCase,
    writeUploadedBytes,
    getAuthRuntime: () => authRuntime,
  }));

const server = securityConfig.mode === "oidc"
  ? https.createServer({key:securityConfig.tlsKey,cert:securityConfig.tlsCert,minVersion:"TLSv1.2"},handleRequest)
  : http.createServer(handleRequest);
async function start() {
  if(securityConfig.mode === "oidc") {
    const oidcEnv={...process.env,OIDC_CLIENT_SECRET:securityConfig.oidcClientSecret,
      OIDC_SESSION_STORE_DIR:process.env.OIDC_SESSION_STORE_DIR||path.join(dataDir,"oidc-sessions")};
    authRuntime=await createOidcRuntime(oidcEnv);
    const interval=Number(process.env.CLAIMSATHI_RETENTION_SWEEP_MS||3600000);
    if(!Number.isSafeInteger(interval)||interval<60000||interval>24*60*60*1000)
      throw Error("RETENTION_SWEEP_INTERVAL_MUST_BE_1_MIN_TO_24_HOURS");
    const sweep=()=>{
      try {
        const report=sweepExpiredClaims({dataDir,storageKey,auditKey,
          days:securityConfig.retentionDays,dryRun:false});
        if(report.deleted)console.log("Retention sweep purged synthetic/expired cases:",report.deleted);
        if(report.errors.length)console.error("Retention sweep blocked on invalid cases:",report.errors.length);
      }catch(e){console.error("Retention sweep failed closed:",String(e.message||e).slice(0,80));}
    };
    sweep();
    setInterval(sweep,interval).unref();
  }
  const bindAddress=securityConfig.mode==="oidc"?"0.0.0.0":(process.env.CLAIMSATHI_ALLOW_NETWORK_DEMO==="true"?"0.0.0.0":"127.0.0.1");
  if(securityConfig.mode==="local-demo"&&bindAddress==="0.0.0.0") console.warn("WARNING: network-accessible synthetic demo enabled; never use real patient data.");
  server.listen(PORT, bindAddress, () =>
    console.log(`ClaimSathi ${securityConfig.mode} listening on ${PORT}`),
  );
}
start().catch((err)=>{
  console.error(`ClaimSathi startup blocked: ${String(err?.message||err)}`);
  process.exitCode=1;
});
