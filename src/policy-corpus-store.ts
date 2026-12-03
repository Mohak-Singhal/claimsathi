// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { exactVersion, ingestPolicy, policyIntegrityValid, sha256, chunkPages } = require("./policy-fulltext");
const { encryptAtRest, decryptAtRest } = require("./security-foundation");

const MAX_RECORD_BYTES = 10 * 1024 * 1024;
const MAX_SOURCE_PDF_BYTES = 50 * 1024 * 1024;

function ensurePrivateDirectory(directory) {
  const requested = path.resolve(directory);
  if (fs.existsSync(requested) && fs.lstatSync(requested).isSymbolicLink()) throw new Error("POLICY_CORPUS_PATH_UNSAFE");
  let existing = requested;
  const suffix = [];
  while (!fs.existsSync(existing)) { suffix.unshift(path.basename(existing)); existing = path.dirname(existing); }
  const resolved = path.join(fs.realpathSync(existing), ...suffix);
  const parts = resolved.split(path.sep).filter(Boolean);
  let current = path.parse(resolved).root;
  for (const part of parts) {
    current = path.join(current, part);
    if (fs.existsSync(current)) {
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("POLICY_CORPUS_PATH_UNSAFE");
    } else fs.mkdirSync(current, { mode: 0o700 });
  }
  fs.chmodSync(resolved, 0o700);
  return resolved;
}

function sourceRightsValid(policy) {
  const rights = policy?.source_rights;
  if (!rights || !["synthetic_development", "authorized_policy"].includes(rights.mode)) return false;
  if (rights.mode === "synthetic_development") return rights.synthetic_fictional === true;
  return rights.mode === "authorized_policy" && rights.operator_confirmed === true &&
    typeof rights.evidence_reference === "string" && rights.evidence_reference.trim() &&
    typeof rights.deployment_policy_id === "string" && rights.deployment_policy_id.trim();
}

function pageTextHash(policy) { return sha256(policy.pages.map((page) => page.text).join("\n")); }
function recordContext(revision) { return `policy-corpus-record:${revision}`; }
function pdfContext(revision) { return `policy-corpus-pdf:${revision}`; }

function createPolicyCorpusStore({ directory, encryptionKey = null } = {}) {
  if (typeof directory !== "string" || !path.isAbsolute(directory)) throw new TypeError("absolute policy corpus directory is required");
  if (encryptionKey !== null && (!Buffer.isBuffer(encryptionKey) || encryptionKey.length !== 32)) throw new TypeError("corpus encryption key must be an external 32-byte key");
  const root = ensurePrivateDirectory(directory);

  function file(revision, ext) {
    if (!/^[a-f0-9]{64}$/.test(revision || "")) throw new TypeError("invalid corpus revision ID");
    return path.join(root, `${revision}.${ext}`);
  }

  function readRegular(filePath, maxBytes) {
    const stat = fs.lstatSync(filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxBytes) throw new Error("POLICY_CORPUS_FILE_UNSAFE");
    const fd = fs.openSync(filePath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      if (!fs.fstatSync(fd).isFile()) throw new Error("POLICY_CORPUS_FILE_UNSAFE");
      return fs.readFileSync(fd);
    } finally { fs.closeSync(fd); }
  }

  function decode(filePath, revision) {
    const bytes = readRegular(filePath, MAX_RECORD_BYTES);
    const markedEncrypted = bytes.subarray(0, 7).toString("ascii") === "CSGCM1\0";
    if (encryptionKey && !markedEncrypted) throw new Error("POLICY_CORPUS_ENCRYPTION_REQUIRED");
    if (!encryptionKey && markedEncrypted) throw new Error("POLICY_CORPUS_KEY_REQUIRED");
    return JSON.parse((markedEncrypted ? decryptAtRest(bytes, encryptionKey, recordContext(revision)) : bytes).toString("utf8"));
  }

  function loadRecord(revision) {
    const record = decode(file(revision, "json"), revision);
    if (record.schema_version !== "1.0" || record.revision_id !== revision || record.policy?.corpus_revision_id !== revision)
      throw new Error("POLICY_CORPUS_RECORD_IDENTITY_INVALID");
    if (!sourceRightsValid(record.policy)) throw new Error("POLICY_CORPUS_RIGHTS_METADATA_INVALID");
    const pdfPath = file(revision, "pdf");
    const pdfEnvelope = readRegular(pdfPath, MAX_SOURCE_PDF_BYTES + 128);
    const encrypted = pdfEnvelope.subarray(0, 7).toString("ascii") === "CSGCM1\0";
    if (encryptionKey && !encrypted) throw new Error("POLICY_CORPUS_ENCRYPTION_REQUIRED");
    if (!encryptionKey && encrypted) throw new Error("POLICY_CORPUS_KEY_REQUIRED");
    const pdfBytes = encrypted ? decryptAtRest(pdfEnvelope, encryptionKey, pdfContext(revision)) : pdfEnvelope;
    if (pdfBytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("POLICY_CORPUS_SOURCE_PDF_INVALID");
    if (sha256(pdfBytes) !== record.policy.source_pdf_sha256) throw new Error("POLICY_CORPUS_SOURCE_PDF_HASH_MISMATCH");
    const policy = ingestPolicy({ ...record.policy, text: record.policy.pages.map((page) => page.text).join("\n") });
    if (policy.document_hash !== record.policy.document_hash || pageTextHash(policy) !== record.policy.document_hash || !policyIntegrityValid(policy))
      throw new Error("POLICY_CORPUS_TEXT_HASH_MISMATCH");
    if (!policy.extraction || policy.extraction.identity_status !== "exact_uin_literal_found" ||
        policy.extraction.overall_status !== "extracted_pending_operator_review" ||
        policy.pages.some((page) => page.extraction_status !== "extracted" || page.review_required || page.ocr_required))
      throw new Error("POLICY_CORPUS_REVIEW_REQUIRED");
    policy.chunks = chunkPages(policy);
    policy.source_pdf_integrity_verified = true;
    return { policy, pdfBytes };
  }

  function listRevisions() {
    return fs.readdirSync(root).filter((name) => /^[a-f0-9]{64}\.json$/.test(name)).map((name) => name.slice(0, 64)).sort();
  }

  function addPolicy(policyInput, pdfBytes) {
    if (!Buffer.isBuffer(pdfBytes) || pdfBytes.length < 8 || pdfBytes.length > MAX_SOURCE_PDF_BYTES) throw new Error("source PDF bytes are required and must be at most 50 MiB");
    if (pdfBytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("POLICY_CORPUS_SOURCE_PDF_INVALID");
    if (!policyInput || !policyInput.corpus_revision_id || !policyIntegrityValid(policyInput)) throw new Error("POLICY_CORPUS_POLICY_INVALID");
    if (!sourceRightsValid(policyInput)) throw new Error("POLICY_CORPUS_RIGHTS_REQUIRED");
    if (policyInput.source_rights.mode === "authorized_policy" && !encryptionKey)
      throw new Error("AUTHORIZED_POLICY_CORPUS_REQUIRES_EXTERNAL_ENCRYPTION_KEY");
    if (sha256(pdfBytes) !== policyInput.source_pdf_sha256) throw new Error("POLICY_CORPUS_SOURCE_PDF_HASH_MISMATCH");
    if (pageTextHash(policyInput) !== policyInput.document_hash) throw new Error("POLICY_CORPUS_TEXT_HASH_MISMATCH");
    if (policyInput.extraction?.identity_status !== "exact_uin_literal_found" ||
        policyInput.extraction?.overall_status !== "extracted_pending_operator_review" ||
        policyInput.pages.some((page) => page.extraction_status !== "extracted" || page.review_required || page.ocr_required))
      throw new Error("POLICY_CORPUS_REVIEW_REQUIRED");
    const sameIdentity = listRevisions().map(loadRecord).map(({ policy }) => policy).filter((existing) =>
      existing.insurer === policyInput.insurer && existing.policy_name === policyInput.policy_name &&
      existing.uin === policyInput.uin && existing.version === policyInput.version && existing.source_url === policyInput.source_url);
    if (sameIdentity.some((existing) => existing.document_hash !== policyInput.document_hash || existing.source_pdf_sha256 !== policyInput.source_pdf_sha256))
      throw new Error("POLICY_CORPUS_IDENTITY_SOURCE_CONFLICT");
    const revision = policyInput.corpus_revision_id;
    const recordPath = file(revision, "json"), pdfPath = file(revision, "pdf");
    if (fs.existsSync(recordPath) || fs.existsSync(pdfPath)) throw new Error("POLICY_CORPUS_REVISION_EXISTS");
    const policy = ingestPolicy({ ...policyInput, text: policyInput.pages.map((page) => page.text).join("\n") });
    policy.chunks = chunkPages(policy);
    const record = { schema_version: "1.0", revision_id: revision, ingested_at: new Date().toISOString(), policy };
    const recordBytes = Buffer.from(JSON.stringify(record), "utf8");
    if (recordBytes.length > MAX_RECORD_BYTES) throw new Error("POLICY_CORPUS_RECORD_TOO_LARGE");
    const pdfStored = encryptionKey ? encryptAtRest(pdfBytes, encryptionKey, pdfContext(revision)) : pdfBytes;
    const recordStored = encryptionKey ? encryptAtRest(recordBytes, encryptionKey, recordContext(revision)) : recordBytes;
    let pdfCreated = false;
    try {
      const pdfFd = fs.openSync(pdfPath, "wx", 0o600);
      pdfCreated = true;
      try { fs.writeFileSync(pdfFd, pdfStored); } finally { fs.closeSync(pdfFd); }
      const recordFd = fs.openSync(recordPath, "wx", 0o600);
      try { fs.writeFileSync(recordFd, recordStored); } finally { fs.closeSync(recordFd); }
    } catch (error) {
      if (pdfCreated && !fs.existsSync(recordPath)) fs.rmSync(pdfPath, { force: true });
      throw error;
    }
    return { revision_id: revision, source_pdf_sha256: policy.source_pdf_sha256, extracted_text_sha256: policy.document_hash, encrypted_at_rest: Boolean(encryptionKey) };
  }

  function getPolicies(selected) {
    if (!selected) return [];
    const results = [];
    for (const revision of listRevisions()) {
      const { policy } = loadRecord(revision);
      if (exactVersion(policy, selected)) results.push(policy);
    }
    return results;
  }

  function removePolicy(revision, expectedSourcePdfSha256) {
    const { policy } = loadRecord(revision);
    if (policy.source_pdf_sha256 !== expectedSourcePdfSha256) throw new Error("POLICY_CORPUS_REMOVAL_HASH_MISMATCH");
    fs.unlinkSync(file(revision, "json"));
    fs.unlinkSync(file(revision, "pdf"));
    return { revision_id: revision, removed: true };
  }

  return Object.freeze({ directory: root, addPolicy, getPolicies, listRevisions, loadRecord, removePolicy, encryptedAtRest: Boolean(encryptionKey) });
}

module.exports = { MAX_RECORD_BYTES, MAX_SOURCE_PDF_BYTES, createPolicyCorpusStore, sourceRightsValid, pageTextHash };
