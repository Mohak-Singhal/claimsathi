// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { createReviewArtifact, recordExpertReview, verifyReviewArtifact, sha } = require("./phase6-expert-review");
const { registry, independentOracleSnapshot } = require("./phase6-expert-review");
const { encryptAtRest, decryptAtRest, verifyAuditChain } = require("./security-foundation");

const SCOPES = new Set(["insurance_domain", "calculation_independent"]);
const DECISIONS = new Set(["approve_rule_contract", "request_changes", "defer"]);
const TARGETS = new Set([...registry.rules.map((rule) => rule.id), "CALCULATION_ORACLE"]);
const HEX = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9-]{36}$/;
const FORBIDDEN = new Set(["coverage_decision", "claim_decision", "estimated_payable_paise", "payable_paise", "approved_amount_paise", "insurer_approved_settlement_paise", "rule_execution_enabled", "claim_decision_enabled"]);
function assert(ok, message, code = "PHASE6_INVALID") { if (!ok) { const error = new Error(message); error.code = code; throw error; } }
function hashBytes(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function hashObject(value) { return hashBytes(Buffer.from(JSON.stringify(value))); }
function rehashArtifact(artifact) { const copy = structuredClone(artifact); delete copy.artifact_sha256; artifact.artifact_sha256 = hashObject(copy); return artifact; }
function cleanNoDecision(value) {
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (FORBIDDEN.has(key)) {
      if (key === "rule_execution_enabled" || key === "claim_decision_enabled") assert(item === false, `Phase 6 guard ${key} must remain false`);
      else assert(item === null || item === false, `Phase 6 outcome field ${key} must remain empty`);
    }
    cleanNoDecision(item);
  }
}
function ensureStoreDirectory(directory) {
  const requested = path.resolve(directory);
  if (fs.existsSync(requested) && fs.lstatSync(requested).isSymbolicLink()) throw Error("PHASE6_STORE_PATH_UNSAFE");
  let cursor = requested; const suffix = [];
  while (!fs.existsSync(cursor)) { suffix.unshift(path.basename(cursor)); cursor = path.dirname(cursor); }
  const resolved = path.join(fs.realpathSync(cursor), ...suffix);
  fs.mkdirSync(resolved, { recursive: true, mode: 0o700 });
  const stat = fs.lstatSync(resolved);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error("PHASE6_STORE_PATH_UNSAFE");
  fs.chmodSync(resolved, 0o700); return resolved;
}
function oracleRecord() { return independentOracleSnapshot(); }
function evidenceSnapshot(claim) {
  return {
    claim_id: claim.id, tenant_id: claim.tenant_id || null, owner_id: claim.owner_id || null,
    policy_uin: claim.confirmed?.uin || null, policy_number: claim.confirmed?.policy_number || null,
    documents: (claim.documents || []).map((doc) => ({ id: doc.id, kind: doc.kind, sha256: doc.sha256 })).sort((a,b) => a.id.localeCompare(b.id)),
    financial_facts: claim.financial_context?.facts || {},
  };
}
function appendEvent(rows, key, action, actor, revision, artifactHash, at) {
  const previous = rows.at(-1)?.hash || "0".repeat(64);
  const body = { sequence: rows.length + 1, previous_hash: previous, at, action,
    actor_subject: actor.user_id, tenant_id: actor.tenant_id, actor_role: actor.role,
    artifact_revision: revision, artifact_sha256: artifactHash };
  return [...rows, { ...body, hash: crypto.createHmac("sha256", key).update(JSON.stringify(body)).digest("hex") }];
}
function auditValid(rows, key) { return Array.isArray(rows) && verifyAuditChain(rows, key); }

function createPhase6ReviewService({ directory, encryptionKey, auditKey, readDocumentBytes, now = () => new Date().toISOString() } = {}) {
  assert(typeof directory === "string" && path.isAbsolute(directory), "Phase 6 storage directory must be absolute");
  assert(Buffer.isBuffer(encryptionKey) && encryptionKey.length === 32, "Phase 6 review storage requires an external 32-byte encryption key", "PHASE6_STORAGE_KEY_REQUIRED");
  assert(Buffer.isBuffer(auditKey) && auditKey.length === 32, "Phase 6 review storage requires an external 32-byte audit key", "PHASE6_AUDIT_KEY_REQUIRED");
  assert(typeof readDocumentBytes === "function", "Source document reader is required");
  const root = ensureStoreDirectory(directory);
  const profilePath = path.join(root, "reviewer-profiles.enc");
  const profileLock = path.join(root, "reviewer-profiles.lock");

  function target(claimId) { assert(UUID.test(claimId || ""), "Claim ID is invalid"); return path.join(root, `${claimId}.enc`); }
  function lock(file) {
    let fd; try { fd = fs.openSync(file, "wx", 0o600); } catch (e) { if (e.code === "EEXIST") assert(false, "A Phase 6 update is already in progress", "PHASE6_CONFLICT"); throw e; }
    return () => { try { fs.closeSync(fd); } finally { try { fs.unlinkSync(file); } catch {} } };
  }
  function readEncrypted(file, context, max = 4 * 1024 * 1024) {
    const st = fs.lstatSync(file); assert(st.isFile() && !st.isSymbolicLink() && st.size <= max && (st.mode & 0o077) === 0, "Phase 6 record is unsafe", "PHASE6_INTEGRITY_FAILURE");
    const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    let bytes; try { bytes = fs.readFileSync(fd); } finally { fs.closeSync(fd); }
    return JSON.parse(decryptAtRest(bytes, encryptionKey, context).toString("utf8"));
  }
  function writeEncrypted(file, context, value) {
    const bytes = encryptAtRest(Buffer.from(JSON.stringify(value)), encryptionKey, context);
    const temp = path.join(root, `.${crypto.randomUUID()}.tmp`);
    const fd = fs.openSync(temp, "wx", 0o600);
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    try { fs.renameSync(temp, file); } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
  }
  function readProfiles() {
    if (!fs.existsSync(profilePath)) return { schema_version: "1.0", profiles: [], audit: [] };
    const value = readEncrypted(profilePath, "phase6:reviewer-profiles");
    assert(auditValid(value.audit, auditKey), "Reviewer profile audit chain is invalid", "PHASE6_INTEGRITY_FAILURE");
    return value;
  }
  function writeProfiles(row) { writeEncrypted(profilePath, "phase6:reviewer-profiles", row); }
  function load(claimId) {
    const file = target(claimId); if (!fs.existsSync(file)) return null;
    const row = readEncrypted(file, `phase6:claim:${claimId}`);
    assert(row.schema_version === "1.0" && row.claim_id === claimId && auditValid(row.audit, auditKey), "Phase 6 audit or record integrity failed", "PHASE6_INTEGRITY_FAILURE");
    verifyReviewArtifact(row.artifact); cleanNoDecision(row);
    return row;
  }
  function persist(row) { rehashArtifact(row.artifact); verifyReviewArtifact(row.artifact); cleanNoDecision(row); writeEncrypted(target(row.claim_id), `phase6:claim:${row.claim_id}`, row); }
  function documentSource(claim, docId, expectedKinds) {
    const doc = (claim.documents || []).find((item) => item.id === docId);
    assert(doc && expectedKinds.includes(doc.kind), "Required source document is missing or has the wrong type", "PHASE6_SOURCE_INVALID");
    assert(HEX.test(doc.sha256 || ""), "Source document hash is invalid", "PHASE6_SOURCE_INVALID");
    const bytes = readDocumentBytes(claim.id, doc.id);
    assert(Buffer.isBuffer(bytes) && hashBytes(bytes) === doc.sha256, "Uploaded source bytes no longer match the claim revision", "PHASE6_SOURCE_STALE");
    return { document_id: doc.id, kind: doc.kind, sha256: doc.sha256, byte_integrity: "verified_against_claim_hash" };
  }
  function currentEvidenceHash(claim) { return hashObject(evidenceSnapshot(claim)); }
  function verifyBoundSources(claim, row) {
    try {
      for (const source of row.artifact.plan.sources) if (source.kind !== "policy_wording") documentSource(claim, source.document_id, [source.kind]);
      return true;
    } catch { return false; }
  }
  function registerProfile(actor, input) {
    assert(actor?.role === "reviewer", "Only an authenticated reviewer account can register its own profile", "PHASE6_FORBIDDEN");
    assert(typeof actor.user_id === "string" && actor.user_id.length >= 1 && typeof actor.tenant_id === "string" && actor.tenant_id.length >= 1, "Authenticated OIDC subject and tenant required", "PHASE6_FORBIDDEN");
    assert(input && typeof input.claimed_professional_role === "string" && input.claimed_professional_role.length <= 120 &&
      typeof input.credential_summary === "string" && input.credential_summary.length <= 300 &&
      typeof input.scope === "string" && SCOPES.has(input.scope) &&
      typeof input.independence_declaration === "string" && input.independence_declaration.length <= 1000 &&
      typeof input.conflict_declaration === "string" && input.conflict_declaration.length <= 1000,
    "Reviewer profile fields are invalid");
    const release = lock(profileLock);
    try {
      const row = readProfiles();
      let profile = row.profiles.find((p) => p.tenant_id === actor.tenant_id && p.oidc_subject === actor.user_id);
      if (profile) {
        assert(profile.verification_status === "pending_verification", "Verified or closed reviewer profiles cannot be overwritten", "PHASE6_CONFLICT");
        profile = { ...profile, claimed_professional_role: input.claimed_professional_role.trim(), credential_summary: input.credential_summary.trim(), scope: input.scope, independence_declaration: input.independence_declaration.trim(), conflict_declaration: input.conflict_declaration.trim(), updated_at: now() };
        row.profiles[row.profiles.findIndex((p) => p.tenant_id === actor.tenant_id && p.oidc_subject === actor.user_id)] = profile;
      } else {
        profile = { profile_id: crypto.randomUUID(), oidc_subject: actor.user_id, tenant_id: actor.tenant_id, application_role: "reviewer",
          claimed_professional_role: input.claimed_professional_role.trim(), credential_summary: input.credential_summary.trim(), scope: input.scope,
          verification_status: "pending_verification", qualification_status: "pending_verification", independence_status: "pending_verification",
          qualification_reference: null, credential_issuer: null, credential_expires_at: null, verification_method: null, verifier_subject: null,
          verifier_evidence_reference: null, independence_declaration: input.independence_declaration.trim(), conflict_declaration: input.conflict_declaration.trim(), account_status: "active", created_at: now(), updated_at: now() };
        row.profiles.push(profile);
      }
      row.audit = appendEvent(row.audit, auditKey, "reviewer_profile_registered", actor, 0, "0".repeat(64), now());
      writeProfiles(row); return structuredClone(profile);
    } finally { release(); }
  }
  function getProfile(actor) {
    const p = readProfiles().profiles.find((item) => item.tenant_id === actor?.tenant_id && item.oidc_subject === actor?.user_id);
    return p ? structuredClone(p) : null;
  }
  function recordVerificationEvidence(actor, tenantId, reviewerSubject, input) {
    assert(actor.user_id !== reviewerSubject, "A reviewer cannot verify their own identity or qualifications", "PHASE6_SEPARATION_OF_DUTIES");
    assert(actor?.role === "administrator" && actor.tenant_id === tenantId, "Same-tenant administrator required", "PHASE6_FORBIDDEN");
    assert(input && ["qualification", "independence", "identity"].includes(input.verification_type) && typeof input.evidence_reference === "string" && input.evidence_reference.trim().length >= 8 && input.evidence_reference.length <= 500,
      "External verification reference and type required");
    const release = lock(profileLock);
    try {
      const row = readProfiles(); const profile = row.profiles.find((p) => p.tenant_id === tenantId && p.oidc_subject === reviewerSubject);
      assert(profile, "Reviewer profile not found", "PHASE6_NOT_FOUND");
      assert(profile.verification_status === "pending_verification", "Profile is not pending verification", "PHASE6_CONFLICT");
      profile.verifier_subject = actor.user_id; profile.verifier_evidence_reference = input.evidence_reference.trim(); profile.verification_method = "manual_external_reference_pending_trusted_verifier"; profile.updated_at = now();
      // No trusted verifier integration exists, so data-entry cannot promote status.
      profile.verification_status = "pending_verification"; profile.qualification_status = "pending_verification"; profile.independence_status = "pending_verification";
      row.audit = appendEvent(row.audit, auditKey, "reviewer_verification_evidence_recorded_pending", actor, 0, "0".repeat(64), now());
      writeProfiles(row); return structuredClone(profile);
    } finally { release(); }
  }
  function prepare(actor, claim, input) {
    assert(actor?.role === "administrator" && actor.tenant_id === claim.tenant_id, "Same-tenant administrator required to prepare review", "PHASE6_FORBIDDEN");
    assert(!claim.approved_at, "Locked claims cannot start expert review", "PHASE6_CONFLICT");
    assert(claim.confirmed?.uin === registry.uin, "Only the exact registered policy UIN may be prepared", "PHASE6_POLICY_MISMATCH");
    const schedules = (claim.documents || []).filter((doc) => doc.kind === "policy_schedule");
    assert(schedules.length === 1 && schedules[0].id === input.schedule_document_id, "Exactly one selected policy schedule is required", "PHASE6_SOURCE_INVALID");
    const schedule = documentSource(claim, input.schedule_document_id, ["policy_schedule"]);
    const scheduleBytes = readDocumentBytes(claim.id, input.schedule_document_id);
    const scheduleText = ((claim.documents.find((d) => d.id === input.schedule_document_id).extraction?.text) || (claim.documents.find((d) => d.id === input.schedule_document_id).text_content) || scheduleBytes.toString("utf8")).toUpperCase();
    assert(scheduleText.includes(registry.uin), "Uploaded schedule text does not contain the exact registered UIN", "PHASE6_POLICY_MISMATCH");
    const bills = (claim.documents || []).filter((doc) => doc.kind === "hospital_bill");
    assert(bills.length > 0, "A hospital bill source is required", "PHASE6_SOURCE_INVALID");
    const sources = [{ document_id: `registered-policy-${registry.profile_id}`, kind: "policy_wording", sha256: registry.source_sha256, byte_integrity: "registered_hash_only_source_bytes_not_present" }, schedule, ...bills.map((bill) => documentSource(claim, bill.id, ["hospital_bill"]))];
    for (const doc of claim.documents || []) if (["endorsement", "prior_settlement", "discharge_summary"].includes(doc.kind)) sources.push(documentSource(claim, doc.id, [doc.kind]));
    const oracle = oracleRecord();
    const sourceState = {
      endorsements: { status: sources.some((s) => s.kind === "endorsement") ? "present" : "unknown", reason: "No independently verified endorsement status is available; source inventory is review context only.", references: sources.filter((s) => s.kind === "endorsement").map((s) => ({ document_id: s.document_id, sha256: s.sha256 })) },
      prior_settlements: { status: sources.some((s) => s.kind === "prior_settlement") ? "present" : "unknown", reason: "No independently verified settlement history is available; attached sources do not establish completeness.", references: sources.filter((s) => s.kind === "prior_settlement").map((s) => ({ document_id: s.document_id, sha256: s.sha256 })) },
    };
    const ruleReviews = registry.rules.map((rule) => {
      const evidence_bindings = {};
      for (const fact of rule.required_facts) {
        const accepted = fact.source_kinds || [fact.source_kind];
        const value = claim.financial_context?.facts?.[fact.key];
        const ref = value && sources.find((s) => s.document_id === value.source_document_id && s.sha256 === value.source_sha256 && accepted.includes(s.kind));
        if (ref) evidence_bindings[fact.key] = { status: "source_present", document_id: ref.document_id, sha256: ref.sha256 };
        else evidence_bindings[fact.key] = { status: "missing", reason: "Claim evidence is not independently verified for this required contract fact." };
      }
      return { rule_id: rule.id, rule_source_sha256: registry.source_sha256, clause: rule.clause, printed_pages: rule.printed_pages,
        calculation_status: "not_implemented_requires_review", evidence_bindings };
    });
    const plan = {
      schema_version: "1.0", case_id: claim.id,
      policy: { profile_id: registry.profile_id, uin: registry.uin, version: registry.policy_version, source_sha256: registry.source_sha256 },
      schedule: { ...schedule, exactly_one_schedule: true, schedule_uin: registry.uin, claimant_confirmed_uin: claim.confirmed.uin },
      sources, case_source_status: sourceState,
      calculation_oracle: { ...oracle, review_status: "pending_external_review" },
      reviewers: ["insurance_domain", "calculation_independent"].map((role) => ({ id: `unassigned-${role}`, role,
        identity_verification: { status: "pending_external_verification", reference: null }, qualification_verification: { status: "pending_external_verification", reference: null }, independence_verification: { status: "pending_external_verification", reference: null } })),
      rule_reviews: ruleReviews,
    };
    const evidenceHash = currentEvidenceHash(claim);
    const artifact = createReviewArtifact(plan, { createdAt: now() });
    artifact.claim_binding = { claim_id: claim.id, tenant_id: claim.tenant_id, owner_id: claim.owner_id,
      claim_evidence_sha256: evidenceHash, prepared_at: now(), source_integrity: { uploaded_documents_verified: true, official_wording_bytes_verified: false } };
    rehashArtifact(artifact);
    const audit = appendEvent([], auditKey, "expert_review_prepared", actor, 1, artifact.artifact_sha256, now());
    const row = { schema_version: "1.0", claim_id: claim.id, tenant_id: claim.tenant_id, revision: 1, artifact, assignments: [], profiles: [], audit };
    persist(row); return structuredClone(row);
  }
  function mutate(claim, baseRevision, actor, fn) {
    const release = lock(target(claim.id) + ".lock");
    try {
      const row = load(claim.id); assert(row && row.tenant_id === claim.tenant_id, "Review artifact not found", "PHASE6_NOT_FOUND");
      assert(row.revision === baseRevision, "Review artifact revision is stale", "PHASE6_CONFLICT");
      assert(row.artifact.claim_binding.claim_evidence_sha256 === currentEvidenceHash(claim), "Claim evidence changed since review preparation", "PHASE6_SOURCE_STALE");
      assert(verifyBoundSources(claim, row), "Uploaded source bytes changed since review preparation", "PHASE6_SOURCE_STALE");
      const result = fn(row); row.revision++; row.artifact.revision = row.revision;
      rehashArtifact(row.artifact);
      row.audit = appendEvent(row.audit, auditKey, result.action, actor, row.revision, row.artifact.artifact_sha256, now());
      persist(row); return { row: structuredClone(row), value: result.value };
    } finally { release(); }
  }
  function assign(actor, claim, input) {
    assert(actor?.role === "administrator" && actor.tenant_id === claim.tenant_id, "Same-tenant administrator required", "PHASE6_FORBIDDEN");
    assert(typeof input.reviewer_subject === "string" && input.reviewer_subject.length <= 200 && SCOPES.has(input.reviewer_scope), "Reviewer assignment fields are invalid");
    const profile = readProfiles().profiles.find((p) => p.tenant_id === claim.tenant_id && p.oidc_subject === input.reviewer_subject);
    assert(profile && profile.application_role === "reviewer" && profile.scope === input.reviewer_scope && profile.account_status === "active", "Target must be an active same-tenant reviewer profile with matching scope", "PHASE6_REVIEWER_INVALID");
    assert(profile.verification_status === "pending_verification", "No unverified or rejected professional may be treated as verified", "PHASE6_REVIEWER_INVALID");
    const { row } = mutate(claim, input.base_revision, actor, (current) => {
      assert(!current.assignments.some((a) => a.reviewer_subject === profile.oidc_subject && a.active), "Reviewer already has an active assignment", "PHASE6_CONFLICT");
      assert(!current.assignments.some((a) => a.active && a.scope === profile.scope), "Only one active reviewer per scope is allowed", "PHASE6_SEPARATION_OF_DUTIES");
      assert(!current.assignments.some((a) => a.active && a.reviewer_subject === profile.oidc_subject), "Insurance and arithmetic scopes require distinct authenticated subjects", "PHASE6_SEPARATION_OF_DUTIES");
      current.assignments.push({ reviewer_subject: profile.oidc_subject, tenant_id: profile.tenant_id, scope: profile.scope, active: true,
        assigned_by: actor.user_id, assigned_at: now(), credential_status: profile.qualification_status, independence_status: profile.independence_status });
      const planReviewer = current.artifact.plan.reviewers.find((r) => r.role === profile.scope);
      if (planReviewer && planReviewer.id.startsWith("unassigned-")) planReviewer.id = profile.oidc_subject;
      else assert(false, "Review scope is already bound to another reviewer", "PHASE6_SEPARATION_OF_DUTIES");
      return { action: "reviewer_assigned", value: { reviewer_subject: profile.oidc_subject, scope: profile.scope, effective: false } };
    });
    return { revision: row.revision, artifact_sha256: row.artifact.artifact_sha256, assignment: row.assignments.at(-1) };
  }
  function revoke(actor, claim, input) {
    assert(actor?.role === "administrator" && actor.tenant_id === claim.tenant_id, "Same-tenant administrator required", "PHASE6_FORBIDDEN");
    const { row } = mutate(claim, input.base_revision, actor, (current) => {
      const assignment = current.assignments.find((a) => a.reviewer_subject === input.reviewer_subject && a.active);
      assert(assignment, "Active reviewer assignment not found", "PHASE6_NOT_FOUND");
      assignment.active = false; assignment.revoked_at = now(); assignment.revoked_by = actor.user_id;
      return { action: "reviewer_assignment_revoked", value: { reviewer_subject: assignment.reviewer_subject, active: false } };
    });
    return { revision: row.revision, artifact_sha256: row.artifact.artifact_sha256, assignments: row.assignments };
  }
  function submit(actor, claim, input) {
    assert(actor?.role === "reviewer" && actor.tenant_id === claim.tenant_id, "Same-tenant reviewer account required", "PHASE6_FORBIDDEN");
    assert(input && typeof input.reviewer_role === "string" && input.reviewer_role.length < 40 && TARGETS.has(input.target_id) && DECISIONS.has(input.decision) &&
      typeof input.rationale === "string" && input.rationale.trim().length >= 20 && input.rationale.length <= 2000 && Array.isArray(input.evidence_refs || []), "Review submission payload is invalid");
    assert(!Object.hasOwn(input, "effective") && !Object.hasOwn(input, "coverage_decision") && !Object.hasOwn(input, "payable_paise") && !Object.hasOwn(input, "rule_execution_enabled"), "Review requests cannot set effective approval or decision fields");
    const { row, value } = mutate(claim, input.base_revision, actor, (current) => {
      const assignment = current.assignments.find((a) => a.reviewer_subject === actor.user_id && a.scope === input.reviewer_role && a.active);
      assert(assignment, "Reviewer has no active assignment for this scope", "PHASE6_FORBIDDEN");
      assert(input.artifact_sha256 === current.artifact.artifact_sha256, "Submission artifact hash is stale", "PHASE6_CONFLICT");
      assert(input.target_id === "CALCULATION_ORACLE" ? assignment.scope === "calculation_independent" : assignment.scope === "insurance_domain", "Reviewer scope cannot submit this target", "PHASE6_FORBIDDEN");
      const evidence_refs = (input.evidence_refs || []).map((ref) => {
        assert(ref && typeof ref.document_id === "string" && HEX.test(ref.sha256 || ""), "Evidence reference requires document ID/hash");
        const doc = current.artifact.plan.sources.find((s) => s.document_id === ref.document_id && s.sha256 === ref.sha256);
        assert(doc && doc.kind !== "policy_wording", "Evidence reference does not match an uploaded claim source", "PHASE6_SOURCE_INVALID");
        documentSource(claim, doc.document_id, [doc.kind]);
        return { document_id: doc.document_id, sha256: doc.sha256, kind: doc.kind };
      });
      const planReviewer = current.artifact.plan.reviewers.find((r) => r.id === actor.user_id && r.role === assignment.scope);
      assert(planReviewer, "Authenticated subject is not bound to this review plan", "PHASE6_FORBIDDEN");
      const next = recordExpertReview(current.artifact, { base_artifact_sha256: input.artifact_sha256, revision: current.artifact.revision,
        reviewer_id: actor.user_id, reviewer_role: assignment.scope, rule_id: input.target_id, decision: input.decision, rationale: input.rationale.trim() }, { at: now() });
      const review = next.reviews.at(-1);
      review.oidc_subject = actor.user_id; review.tenant_id = actor.tenant_id; review.credential_status = assignment.credential_status;
      review.independence_status = assignment.independence_status; review.evidence_refs = evidence_refs;
      review.effective = false; review.approval_effective = false;
      current.artifact = next;
      return { action: "review_assertion_recorded_pending_verification", value: { target_id: input.target_id, decision: input.decision, effective: false, credential_status: assignment.credential_status } };
    });
    return { revision: row.revision, artifact_sha256: row.artifact.artifact_sha256, submission: value };
  }
  function read(claim) { return load(claim.id); }
  function listAssignments(actor) {
    return fs.readdirSync(root).filter((n) => /^[a-f0-9-]{36}\.enc$/.test(n)).map((n) => load(n.slice(0, -4))).filter((r) => r && r.tenant_id === actor.tenant_id && r.assignments.some((a) => a.active && a.reviewer_subject === actor.user_id)).map((r) => ({ claim_id: r.claim_id, revision: r.revision, artifact_sha256: r.artifact.artifact_sha256, my_assignments: r.assignments.filter((a) => a.active && a.reviewer_subject === actor.user_id).map((a) => ({ scope: a.scope, active: a.active, credential_status: a.credential_status, independence_status: a.independence_status })) }));
  }
  return Object.freeze({ directory: root, registerProfile, getProfile, recordVerificationEvidence, prepare, assign, revoke, submit, read, listAssignments, auditValid: (row) => auditValid(row.audit, auditKey), currentEvidenceHash, verifyBoundSources });
}

module.exports = { SCOPES, DECISIONS, TARGETS, createPhase6ReviewService, evidenceSnapshot, currentEvidenceHash: (claim) => hashObject(evidenceSnapshot(claim)) };
