// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const crypto = require("node:crypto");
const { authorize, permissionsForClaimRoute, retentionExpiry, retentionExpired, purposeConsentActive, appendAuditEntry, verifyAuditChain, securityHeaders, secureUploadPath, auditEvent, cookieOptions, createRateLimiter, loadExternalStorageKey, encryptAtRest, decryptAtRest, assertSecurityMode } = require("../src/security-foundation");

const claim = { tenant_id: "t1", owner_id: "u1", reviewer_ids: ["r1"] };

test("authorization denies missing, wrong-role, cross-tenant, and non-owner access", () => {
  assert.equal(authorize({ actor: { role: "claimant", user_id: "u1", tenant_id: "t1" }, claim, permission: "claim:read_own" }), true);
  assert.equal(authorize({ actor: { role: "claimant", user_id: "u2", tenant_id: "t1" }, claim, permission: "claim:read_own" }), false);
  assert.equal(authorize({ actor: { role: "claimant", user_id: "u1", tenant_id: "t2" }, claim, permission: "claim:read_own" }), false);
  assert.equal(authorize({ actor: { role: "reviewer", user_id: "r1", tenant_id: "t1" }, claim, permission: "claim:approve_own" }), false);
  assert.equal(authorize({ actor: { role: "reviewer", user_id: "r1", tenant_id: "t1" }, claim, permission: "claim:read_assigned" }), true);
  assert.equal(authorize({ actor: { role: "reviewer", user_id: "r2", tenant_id: "t1" }, claim, permission: "claim:read_assigned" }), false);
  assert.equal(authorize({ actor: null, claim, permission: "claim:read_own" }), false);
});

test("assigned reviewers can correct evidence only; they cannot upload or process claims",()=>{
  const actor={role:"reviewer",user_id:"r1",tenant_id:"t1"};
  assert.deepEqual(permissionsForClaimRoute("POST","source-evidence-review"),["claim:write_own","claim:correct_assigned"]);
  assert.deepEqual(permissionsForClaimRoute("POST","documents"),["claim:write_own"]);
  assert.deepEqual(permissionsForClaimRoute("POST","process"),["claim:write_own"]);
  assert.equal(permissionsForClaimRoute("POST","process").some(p=>authorize({actor,claim,permission:p})),false);
  assert.equal(permissionsForClaimRoute("POST","documents").some(p=>authorize({actor,claim,permission:p})),false);
  assert.equal(permissionsForClaimRoute("POST","source-evidence-review").some(p=>authorize({actor,claim,permission:p})),true);
});

test("retention requires an explicit positive configured policy duration",()=>{
  const expiry=retentionExpiry("2026-11-30T00:00:00.000Z",30);
  assert.equal(expiry,"2026-12-30T00:00:00.000Z");
  assert.equal(retentionExpired(expiry,Date.parse("2026-12-30T00:00:00.000Z")),true);
  assert.equal(retentionExpired(expiry,Date.parse("2026-12-29T23:59:59.999Z")),false);
  assert.throws(()=>retentionExpiry("2026-11-30",0),/reviewed positive/);
  assert.throws(()=>retentionExpired("",Date.now()),/configured retention expiry/);
});

test("external-keyed audit chain detects altered, reordered, and appended events",()=>{
  const key=crypto.randomBytes(32),rows=[];
  appendAuditEntry(rows,"consent_recorded",{actor_id:"u1",claim_id:"c1",result:"granted"},key,"2026-11-30T00:00:00.000Z");
  appendAuditEntry(rows,"privacy_export_created",{actor_id:"u1",claim_id:"c1"},key,"2026-11-30T00:01:00.000Z");
  assert.equal(verifyAuditChain(rows,key),true);
  const edited=JSON.parse(JSON.stringify(rows));edited[0].metadata.result="withdrawn";
  assert.equal(verifyAuditChain(edited,key),false);
  assert.equal(verifyAuditChain([rows[1],rows[0]],key),false);
  assert.equal(verifyAuditChain([...rows,{...rows[1],action:"forged"}],key),false);
  assert.equal(verifyAuditChain(rows,crypto.randomBytes(32)),false);
});

test("purpose-specific consent requires the latest approved-copy grant and withdrawal blocks reuse",()=>{
  const consents=[
    {purpose:"third_party_document_processing",consented:true,copy_version:"v1",recorded_at:"2026-11-30T00:00:00.000Z"},
    {purpose:"claim_preparation",consented:true,copy_version:"v1",recorded_at:"2026-11-30T00:01:00.000Z"},
  ];
  assert.equal(purposeConsentActive(consents,"third_party_document_processing","v1"),true);
  assert.equal(purposeConsentActive(consents,"third_party_document_processing","v2"),false);
  consents.push({purpose:"third_party_document_processing",consented:false,copy_version:"v1",recorded_at:"2026-11-30T00:02:00.000Z"});
  assert.equal(purposeConsentActive(consents,"third_party_document_processing","v1"),false);
  const sameMillisecond=[
    {purpose:"claim_preparation",consented:true,copy_version:"v1",recorded_at:"2026-11-30T00:05:00.000Z"},
    {purpose:"claim_preparation",consented:false,copy_version:"v1",recorded_at:"2026-11-30T00:05:00.000Z"},
  ];
  assert.equal(purposeConsentActive(sameMillisecond,"claim_preparation","v1"),false,
    "An appended withdrawal must win when timestamp precision collides");
});

test("security headers disable sniffing, framing and shared caching", () => {
  const h = securityHeaders();
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.equal(h["x-frame-options"], "DENY");
  assert.equal(h["cache-control"], "no-store");
  assert.equal(h["strict-transport-security"], undefined);
  assert.match(securityHeaders({ secureTransport: true })["strict-transport-security"], /max-age=/);
});

test("upload path is constrained to UUID-owned files below the storage root", () => {
  const root = path.resolve("/tmp/claimsathi-files");
  const p = secureUploadPath(root, "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222");
  assert.equal(p, path.join(root, "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"));
  assert.throws(() => secureUploadPath(root, "../../outside", "22222222-2222-4222-8222-222222222222"), /Invalid/);
  assert.throws(() => secureUploadPath(root, "11111111-1111-4111-8111-111111111111", "../secret"), /Invalid/);
});

test("audit serialization allowlists metadata and excludes health text or freeform values", () => {
  const row = auditEvent("document_opened", { actor_id: "u-1", claim_id: "c-1", note: "synthetic medical detail", ocr_text: "secret", result: "allowed\nforged" }, "2026-11-30T00:00:00.000Z");
  assert.deepEqual(row.metadata, { actor_id: "u-1", claim_id: "c-1" });
  assert.equal(JSON.stringify(row).includes("synthetic medical detail"), false);
  assert.throws(() => auditEvent("invalid action!", {}), /Invalid audit action/);
});

test("session cookie defaults are HTTP-only, strict same-site and production secure", () => {
  assert.deepEqual(cookieOptions({ production: true }), { httpOnly: true, secure: true, sameSite: "Strict", path: "/", maxAge: 3600000 });
  assert.equal(cookieOptions({ production: false }).secure, false);
});

test("API and expensive inference routes have separate per-address windows", () => {
  let now = 1000;
  const limiter = createRateLimiter({ windowMs: 1000, apiLimit: 2, expensiveLimit: 1, now: () => now });
  const ordinary = { address: "127.0.0.1", pathname: "/api/health" };
  const costly = { address: "127.0.0.1", pathname: "/api/claims/11111111-1111-4111-8111-111111111111/sie-analyze" };
  assert.equal(limiter.check(ordinary).allowed, true);
  assert.equal(limiter.check(costly).allowed, true);
  assert.equal(limiter.check(costly).allowed, false);
  assert.equal(limiter.check(ordinary).allowed, true);
  assert.equal(limiter.check(ordinary).allowed, false);
  now += 1000;
  assert.equal(limiter.check(costly).allowed, true);
  // A selective OCR retry spends the same paid inference, so it shares the
  // strict window instead of the ordinary API allowance.
  const retry = { address: "127.0.0.2",
    pathname: "/api/claims/11111111-1111-4111-8111-111111111111/retry-ocr" };
  assert.equal(limiter.check(retry).allowed, true);
  assert.equal(limiter.check(retry).allowed, false);
});

test("rate limiter rejects unsafe configuration and bounds stored client keys", () => {
  assert.throws(() => createRateLimiter({ apiLimit: 0 }), /positive finite/);
  let now = 1;
  const limiter = createRateLimiter({ windowMs: 100, apiLimit: 1, expensiveLimit: 1, maxKeys: 2, now: () => now });
  for (const address of ["client-1", "client-2", "client-3"])
    assert.equal(limiter.check({ address, pathname: "/api/health" }).allowed, true);
  assert.equal(limiter.check({ address: "client-3", pathname: "/api/health" }).allowed, false);
});

test("external storage keys require protected non-symlink key files and authenticated encryption", () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-key-"));
  try {
    const key=crypto.randomBytes(32), file=path.join(dir,"storage.key");
    fs.writeFileSync(file,key.toString("base64")+"\n",{mode:0o600,flag:"wx"});
    const loaded=loadExternalStorageKey(file);
    const encrypted=encryptAtRest(Buffer.from("synthetic sensitive record"),loaded,"case:case-id");
    assert.equal(decryptAtRest(encrypted,loaded,"case:case-id").toString(),"synthetic sensitive record");
    assert.throws(()=>decryptAtRest(encrypted,loaded,"document:case-id"));
    const altered=Buffer.from(encrypted); altered[altered.length-1]^=1;
    assert.throws(()=>decryptAtRest(altered,loaded,"case:case-id"));
    const weak=path.join(dir,"weak.key");
    fs.writeFileSync(weak,key.toString("base64"),{mode:0o644,flag:"wx"});
    assert.throws(()=>loadExternalStorageKey(weak),/mode 0600/);
    assert.deepEqual(assertSecurityMode({AUTH_MODE:"local-demo"}),{mode:"local-demo",storageKey:null});
    assert.throws(()=>assertSecurityMode({AUTH_MODE:"oidc"}),/external storage key file is not configured/);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
