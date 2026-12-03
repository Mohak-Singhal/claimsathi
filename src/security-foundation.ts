// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Fail-closed primitives for a future authenticated deployment. These helpers
// are intentionally not represented as an authentication system by themselves.
const path = require("node:path");
const crypto = require("node:crypto");
const fs = require("node:fs");

const ROLE_PERMISSIONS = Object.freeze({
  claimant: new Set(["claim:create", "claim:read_own", "claim:write_own", "claim:approve_own", "claim:export_own"]),
  reviewer: new Set(["claim:read_assigned", "claim:comment_assigned", "claim:correct_assigned"]),
  administrator: new Set(["claim:read_tenant", "reviewer:assign", "audit:read"]),
});

function authorize({ actor, claim, permission }) {
  if (!actor || !claim || typeof permission !== "string") return false;
  if (!ROLE_PERMISSIONS[actor.role]?.has(permission)) return false;
  if (actor.tenant_id !== claim.tenant_id) return false;
  if (permission.endsWith("_own") && actor.user_id !== claim.owner_id) return false;
  if (permission.endsWith("_assigned") && !(claim.reviewer_ids || []).includes(actor.user_id)) return false;
  return true;
}
function permissionsForClaimRoute(method, action) {
  if(method==="GET"&&(!action||["readiness","privacy-screen"].includes(action)))return ["claim:read_own","claim:read_assigned","claim:read_tenant"];
  if(method==="GET"&&["package","insurer-form"].includes(action))return ["claim:export_own"];
  // Original source bytes for human verification: same read scopes as the claim.
  if(method==="GET"&&action==="document-source")return ["claim:read_own","claim:read_assigned","claim:read_tenant"];
  if(method==="POST"&&action==="approval")return ["claim:approve_own"];
  if(method==="POST"&&action==="source-evidence-review")return ["claim:write_own","claim:correct_assigned"];
  if(method==="POST")return ["claim:write_own"];
  return [];
}
function retentionExpiry(createdAt, days) {
  if(!Number.isInteger(days)||days<1)throw new TypeError("A reviewed positive retention duration is required");
  const start=Date.parse(createdAt);if(!Number.isFinite(start))throw new TypeError("A valid creation date is required");
  return new Date(start+days*86400000).toISOString();
}
function retentionExpired(expiresAt, now=Date.now()) {
  const expiry=Date.parse(expiresAt);if(!Number.isFinite(expiry))throw new TypeError("A configured retention expiry is required");
  return expiry<=now;
}
function purposeConsentActive(records,purpose,version) {
  if(!Array.isArray(records)||typeof purpose!=="string"||typeof version!=="string")return false;
  let latest=null;
  for(const record of records) {
    if(!record||record.purpose!==purpose||typeof record.recorded_at!=="string")continue;
    // When multiple actions share a millisecond, the later appended record wins.
    // Never resurrect consent from an earlier grant after a withdrawal.
    if(!latest || record.recorded_at.localeCompare(latest.recorded_at)>=0)latest=record;
  }
  return Boolean(latest&&latest.consented===true&&latest.copy_version===version);
}

function securityHeaders({ secureTransport = false } = {}) {
  const headers = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), geolocation=(), payment=(), usb=()",
    "content-security-policy": "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "cache-control": "no-store",
  };
  if (secureTransport) headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
  return headers;
}

function secureUploadPath(root, caseId, documentId) {
  if (!/^[a-f0-9-]{36}$/i.test(caseId || "") || !/^[a-f0-9-]{36}$/i.test(documentId || ""))
    throw new TypeError("Invalid case or document identifier");
  const base = path.resolve(root);
  const target = path.resolve(base, caseId, documentId);
  if (!target.startsWith(base + path.sep)) throw new TypeError("Upload path escaped storage root");
  return target;
}

function auditEvent(action, metadata = {}, at = new Date().toISOString()) {
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(action || "")) throw new TypeError("Invalid audit action");
  const safe = {};
  for (const key of ["actor_id", "claim_id", "document_id", "role", "result", "reason_code"]) {
    const value = metadata[key];
    if (typeof value === "string" && value.length <= 128 && !/[\r\n\u0000-\u001f]/.test(value)) safe[key] = value;
  }
  // Deliberately omit arbitrary metadata: notes, OCR text and health information
  // must not enter audit logs through a convenience serializer.
  return Object.freeze({ id: crypto.randomUUID(), action, at, metadata: Object.freeze(safe) });
}

function appendAuditEntry(rows, action, metadata, key, at = new Date().toISOString()) {
  if (!Array.isArray(rows) || !Buffer.isBuffer(key) || key.length !== 32) throw new TypeError("Audit chain requires rows and an external 32-byte key");
  const previous = rows.length ? rows[rows.length - 1].hash : "0".repeat(64);
  const event = auditEvent(action, metadata, at);
  const payload = JSON.stringify({ ...event, previous_hash: previous });
  const hash = crypto.createHmac("sha256", key).update(payload).digest("hex");
  const row = Object.freeze({ ...event, previous_hash: previous, hash });
  rows.push(row);
  return row;
}

function verifyAuditChain(rows, key) {
  if (!Array.isArray(rows) || !Buffer.isBuffer(key) || key.length !== 32) return false;
  let previous = "0".repeat(64);
  for (const row of rows) {
    if (!row || row.previous_hash !== previous || typeof row.hash !== "string") return false;
    const { hash, ...body } = row;
    const expected = crypto.createHmac("sha256", key).update(JSON.stringify(body)).digest();
    let actual; try { actual = Buffer.from(hash, "hex"); } catch { return false; }
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return false;
    previous = hash;
  }
  return true;
}

function cookieOptions({ production = process.env.NODE_ENV === "production" } = {}) {
  return Object.freeze({ httpOnly: true, secure: production, sameSite: "Strict", path: "/", maxAge: 60 * 60 * 1000 });
}

function createRateLimiter({ windowMs = 60_000, apiLimit = 120, expensiveLimit = 12,
  maxKeys = 10_000, now = Date.now } = {}) {
  if (![windowMs, apiLimit, expensiveLimit, maxKeys].every(Number.isFinite) ||
      windowMs <= 0 || apiLimit <= 0 || expensiveLimit <= 0 || maxKeys <= 0)
    throw new TypeError("Rate-limit settings must be positive finite numbers");
  const buckets = new Map();
  return Object.freeze({
    check({ address, pathname }) {
      const source = typeof address === "string" && address.length <= 128 ? address : "unknown";
      const route = typeof pathname === "string" ? pathname : "/";
      // Every route that can spend paid inference belongs in the strict window,
      // including a selective second-pass OCR retry.
      const costly = /^\/api\/claims\/[a-f0-9-]{36}\/(?:sie-analyze|sie-guard|sie-enrich|process|retry-ocr)$/.test(route);
      const limit = costly ? expensiveLimit : apiLimit;
      const key = `${source}:${costly ? "expensive" : "api"}`;
      const time = now();
      let bucket = buckets.get(key);
      if (!bucket || time - bucket.startedAt >= windowMs) bucket = { startedAt: time, count: 0 };
      if (bucket.count >= limit) {
        buckets.set(key, bucket);
        return { allowed: false, limit, retry_after_seconds: Math.max(1, Math.ceil((bucket.startedAt + windowMs - time) / 1000)) };
      }
      bucket.count++;
      buckets.delete(key);
      buckets.set(key, bucket);
      while (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value);
      return { allowed: true, limit, remaining: limit - bucket.count };
    },
  });
}

function loadExternalStorageKey(filePath) {
  if (typeof filePath !== "string" || !path.isAbsolute(filePath))
    throw new TypeError("Storage key must be supplied by absolute external key-file path");
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error("Storage key file must be a regular non-symlink file with mode 0600 or stricter");
  const encoded = fs.readFileSync(filePath, "utf8").trim();
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded)
    throw new Error("External storage key must be canonical base64 encoding of exactly 32 random bytes");
  return key;
}

function encryptAtRest(plaintext, key, context) {
  if (!Buffer.isBuffer(plaintext) || !Buffer.isBuffer(key) || key.length !== 32 || typeof context !== "string" || !context)
    throw new TypeError("Encryption needs bytes, a 32-byte external key and a non-empty context");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([Buffer.from("CSGCM1\0", "ascii"), iv, cipher.getAuthTag(), ciphertext]);
}

function decryptAtRest(envelope, key, context) {
  if (!Buffer.isBuffer(envelope) || !Buffer.isBuffer(key) || key.length !== 32 || typeof context !== "string" || !context)
    throw new TypeError("Decryption needs encrypted bytes, a 32-byte external key and a non-empty context");
  if (envelope.length < 35 || envelope.subarray(0, 7).toString("ascii") !== "CSGCM1\0")
    throw new Error("Encrypted storage envelope is missing or invalid");
  const iv = envelope.subarray(7, 19), tag = envelope.subarray(19, 35), ciphertext = envelope.subarray(35);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function assertSecurityMode(env = process.env) {
  const mode = env.AUTH_MODE || "local-demo";
  // A production process must never silently boot with unauthenticated
  // local-demo routes or the synthetic public-network demo switch.
  if (env.NODE_ENV === "production" && mode !== "oidc")
    throw new Error("PRODUCTION_MODE_BLOCKED: AUTH_MODE=oidc is required");
  if (env.NODE_ENV === "production" && env.CLAIMSATHI_ALLOW_NETWORK_DEMO === "true")
    throw new Error("PRODUCTION_MODE_BLOCKED: network demo mode must be disabled");
  if (mode === "local-demo") return { mode, storageKey: env.CLAIMSATHI_STORAGE_KEY_FILE ? loadExternalStorageKey(env.CLAIMSATHI_STORAGE_KEY_FILE) : null };
  if (mode !== "oidc") throw new Error("AUTH_MODE must be local-demo or oidc");
  if (!env.CLAIMSATHI_STORAGE_KEY_FILE) throw new Error("SECURE_MODE_BLOCKED: external storage key file is not configured");
  const storageKey = loadExternalStorageKey(env.CLAIMSATHI_STORAGE_KEY_FILE);
  if (!env.CLAIMSATHI_AUDIT_KEY_FILE) throw new Error("SECURE_MODE_BLOCKED: external audit integrity key file is not configured");
  const auditKey = loadExternalStorageKey(env.CLAIMSATHI_AUDIT_KEY_FILE);
  if (!env.CLAIMSATHI_RETENTION_POLICY_ID || !/^\d+$/.test(env.CLAIMSATHI_RETENTION_DAYS || "") || Number(env.CLAIMSATHI_RETENTION_DAYS) < 1 || env.CLAIMSATHI_RETENTION_REVIEWED !== "true")
    throw new Error("SECURE_MODE_BLOCKED: reviewed retention policy ID, positive retention days, and explicit review flag are required");
  if (!env.CLAIMSATHI_CONSENT_COPY_VERSION || !env.CLAIMSATHI_CONSENT_COPY_REVIEWED || env.CLAIMSATHI_CONSENT_COPY_REVIEWED !== "true")
    throw new Error("SECURE_MODE_BLOCKED: approved consent copy version and explicit review flag are required");
  if (!env.CLAIMSATHI_TLS_CERT_FILE || !env.CLAIMSATHI_TLS_KEY_FILE)
    throw new Error("SECURE_MODE_BLOCKED: direct HTTPS certificate and private-key paths are not configured");
  const tlsFiles={};
  for (const file of [env.CLAIMSATHI_TLS_CERT_FILE, env.CLAIMSATHI_TLS_KEY_FILE]) {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("SECURE_MODE_BLOCKED: TLS certificate/key must be regular non-symlink files");
  }
  if ((fs.statSync(env.CLAIMSATHI_TLS_KEY_FILE).mode & 0o077)!==0) throw new Error("SECURE_MODE_BLOCKED: TLS private key file must have mode 0600 or stricter");
  if (!env.OIDC_ISSUER || !env.OIDC_CLIENT_ID || !env.OIDC_CLIENT_SECRET_FILE || !env.OIDC_ROLE_CLAIM || !env.OIDC_TENANT_CLAIM ||
      !env.OIDC_ROLE_MAP || !env.CLAIMSATHI_PUBLIC_ORIGIN)
    throw new Error("SECURE_MODE_BLOCKED: OIDC issuer, client secret, explicit role/tenant mapping, and HTTPS public origin are required");
  const oidcSecretStat=fs.lstatSync(env.OIDC_CLIENT_SECRET_FILE);
  if(!oidcSecretStat.isFile()||oidcSecretStat.isSymbolicLink()||(oidcSecretStat.mode&0o077)!==0)
    throw new Error("SECURE_MODE_BLOCKED: OIDC client secret must be a protected regular file with mode 0600 or stricter");
  const tlsCert=fs.readFileSync(env.CLAIMSATHI_TLS_CERT_FILE);
  const tlsKey=fs.readFileSync(env.CLAIMSATHI_TLS_KEY_FILE);
  return { mode, storageKey, auditKey, retentionDays:Number(env.CLAIMSATHI_RETENTION_DAYS), retentionPolicyId:env.CLAIMSATHI_RETENTION_POLICY_ID, consentCopyVersion:env.CLAIMSATHI_CONSENT_COPY_VERSION, tlsCert, tlsKey, oidcClientSecret:fs.readFileSync(env.OIDC_CLIENT_SECRET_FILE,"utf8").trim() };
}

module.exports = { ROLE_PERMISSIONS, authorize, permissionsForClaimRoute, retentionExpiry, retentionExpired, purposeConsentActive, securityHeaders, secureUploadPath, auditEvent, appendAuditEntry, verifyAuditChain, cookieOptions, createRateLimiter, loadExternalStorageKey, encryptAtRest, decryptAtRest, assertSecurityMode };
