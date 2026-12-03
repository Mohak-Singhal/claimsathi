// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Source modules resolve bundled fixtures and repository assets from the project root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");

// Offline evidence workflow for qualified review of financial-rule contracts.
// This records reviewer assertions only. It cannot authenticate reviewers,
// establish policy applicability, approve a claim, or calculate a payable.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const manifest = require("../data/policies/manifest.json");
const registry = require("../data/policies/financial-rules-legacy.json");
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");
const canonical = (value) => JSON.stringify(value);
const profile = manifest.profiles.find((item) => item.id === registry.profile_id);
const knownRules = new Map(registry.rules.map((rule) => [rule.id, rule]));
const decisions = new Set(["approve_rule_contract", "request_changes", "defer"]);
const reviewTargets = new Set([...knownRules.keys(), "POLICY_VERSION_AND_SCHEDULE", "ENDORSEMENT_AND_SETTLEMENT_EVIDENCE", "CALCULATION_ORACLE"]);
const sourceKinds = new Set(["policy_wording", "policy_schedule", "endorsement", "prior_settlement", "hospital_bill"]);

function assert(condition, message) { if (!condition) throw new TypeError(message); }
function isHash(value) { return typeof value === "string" && /^[a-f0-9]{64}$/.test(value); }
function assertNoDecisionFields(value) {
  const forbidden = new Set(["coverage_decision", "claim_decision", "estimated_payable_paise", "payable_paise", "approved_amount_paise", "insurer_approved_settlement_paise"]);
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    assert(!forbidden.has(key), `Review artifact may not include decision field: ${key}`);
    assertNoDecisionFields(item);
  }
}
function assertRef(ref, label) {
  assert(ref && typeof ref === "object" && typeof ref.document_id === "string" && ref.document_id.length >= 6 && isHash(ref.sha256), `${label} needs a document ID and SHA-256`);
}
function hashWithout(value, key) {
  const copy = structuredClone(value);
  delete copy[key];
  return sha(canonical(copy));
}

function validateReviewPlan(plan) {
  assert(plan && typeof plan === "object" && plan.schema_version === "1.0", "Review plan schema is invalid");
  assertNoDecisionFields(plan);
  assert(plan.case_id && typeof plan.case_id === "string", "Case reference is required");
  assert(plan.policy?.profile_id === registry.profile_id && plan.policy?.uin === registry.uin &&
    plan.policy?.version === registry.policy_version && plan.policy?.source_sha256 === registry.source_sha256,
  "Policy identity, version, or wording hash differs from the registered source");
  assert(plan.schedule?.exactly_one_schedule === true && plan.schedule?.schedule_uin === registry.uin &&
    plan.schedule?.claimant_confirmed_uin === registry.uin,
  "Exactly one schedule with an exact matching UIN is required");
  assertRef(plan.schedule, "Policy schedule");
  assert(Array.isArray(plan.sources) && plan.sources.length >= 3, "Policy wording, schedule and claim-source inventory are required");
  const sourceMap = new Map();
  for (const source of plan.sources) {
    assert(sourceKinds.has(source.kind) && typeof source.document_id === "string" && source.document_id.length >= 6 && isHash(source.sha256), "Source inventory contains an invalid document reference");
    assert(!sourceMap.has(source.document_id), "Duplicate source document ID");
    if (source.kind === "policy_wording") assert(source.sha256 === registry.source_sha256, "Policy wording source hash must match the exact registered version");
    sourceMap.set(source.document_id, source);
  }
  assert([...sourceMap.values()].some((source) => source.kind === "policy_wording" && source.sha256 === registry.source_sha256), "Exact official policy wording must appear in the source inventory");
  assert([...sourceMap.values()].some((source) => source.kind === "hospital_bill"), "Hospital bill source evidence is required for rule review");
  assert([...sourceMap.values()].filter((source) => source.kind === "policy_schedule").length === 1, "Source inventory must contain exactly one policy schedule");
  assert(sourceMap.get(plan.schedule.document_id)?.kind === "policy_schedule" && sourceMap.get(plan.schedule.document_id)?.sha256 === plan.schedule.sha256,
    "Schedule must resolve to its exact source inventory row");
  const sourceState = plan.case_source_status;
  assert(sourceState && ["present", "none_declared", "unknown"].includes(sourceState.endorsements?.status) &&
    ["present", "none_declared", "unknown"].includes(sourceState.prior_settlements?.status),
  "Endorsements and prior settlements need attached evidence or an explicit unresolved/none declaration");
  for (const [name, group] of [["Endorsements", sourceState.endorsements], ["Prior settlements", sourceState.prior_settlements]]) {
    assert(typeof group.reason === "string" && group.reason.trim().length >= 12, `${name} status needs a review note`);
    for (const ref of group.references || []) {
      assertRef(ref, name);
      const src = sourceMap.get(ref.document_id);
      assert(src && src.sha256 === ref.sha256 && src.kind === (name === "Endorsements" ? "endorsement" : "prior_settlement"), `${name} reference does not match the source inventory`);
    }
    if (group.status === "present") assert(group.references?.length > 0, `${name} marked present needs source evidence`);
  }
  assert(plan.calculation_oracle && typeof plan.calculation_oracle.id === "string" &&
    typeof plan.calculation_oracle.version === "string" && isHash(plan.calculation_oracle.source_sha256) &&
    isHash(plan.calculation_oracle.fixtures_sha256) && isHash(plan.calculation_oracle.expected_outputs_sha256) &&
    Number.isInteger(plan.calculation_oracle.case_count) && plan.calculation_oracle.case_count > 0,
  "Independent calculation oracle identity and frozen hashes are required");
  assert(plan.calculation_oracle.review_status === "pending_external_review", "Oracle review cannot be self-marked complete");
  assert(Array.isArray(plan.reviewers) && plan.reviewers.length >= 2, "At least two external reviewer references are required");
  const reviewerIds = new Set();
  const reviewerRoles = new Set();
  for (const reviewer of plan.reviewers) {
    assert(typeof reviewer.id === "string" && reviewer.id.length >= 4 && !reviewerIds.has(reviewer.id), "Reviewer references must be distinct");
    reviewerIds.add(reviewer.id);
    assert(["insurance_domain", "calculation_independent", "adjudicator"].includes(reviewer.role), "Reviewer role is invalid");
    reviewerRoles.add(reviewer.role);
    assert(reviewer.identity_verification?.status === "pending_external_verification" && reviewer.qualification_verification?.status === "pending_external_verification" && reviewer.independence_verification?.status === "pending_external_verification",
      "Reviewer identity, qualifications, and independence must remain externally verified prerequisites");
    for (const item of [reviewer.identity_verification, reviewer.qualification_verification, reviewer.independence_verification])
      assert(item.reference === null, "No reviewer verification reference can be fabricated in this unintegrated workflow");
  }
  assert(reviewerRoles.has("insurance_domain") && reviewerRoles.has("calculation_independent"), "Insurance-domain and independent-calculation reviewers are both required");
  assert(Array.isArray(plan.rule_reviews) && plan.rule_reviews.length === registry.rules.length, "Every registered financial rule needs a review checklist");
  const seen = new Set();
  for (const review of plan.rule_reviews) {
    const rule = knownRules.get(review.rule_id);
    assert(rule && !seen.has(review.rule_id), "Unknown or duplicate rule review");
    seen.add(review.rule_id);
    assert(review.rule_source_sha256 === registry.source_sha256 && review.clause === rule.clause &&
      canonical(review.printed_pages) === canonical(rule.printed_pages), "Rule review source clause/page does not match registered wording");
    assert(review.calculation_status === "not_implemented_requires_review", "Rule calculation must remain non-executable pending review");
    const bindings = review.evidence_bindings;
    assert(bindings && typeof bindings === "object", "Every rule needs explicit evidence bindings");
    const expectedKeys = rule.required_facts.map((fact) => fact.key).sort();
    assert(canonical(Object.keys(bindings).sort()) === canonical(expectedKeys), "Rule evidence bindings must cover each required fact exactly once");
    for (const fact of rule.required_facts) {
      const binding = bindings[fact.key];
      assert(binding && ["source_present", "missing"].includes(binding.status), `Evidence state for ${fact.key} is invalid`);
      if (binding.status === "source_present") {
        const ref = sourceMap.get(binding.document_id);
        const kinds = fact.source_kinds || [fact.source_kind];
        assert(kinds.includes("qualified_review") === false && ref && ref.sha256 === binding.sha256 && kinds.includes(ref.kind), `Evidence source for ${fact.key} has the wrong kind, ID or hash`);
      } else assert(typeof binding.reason === "string" && binding.reason.trim().length >= 12, `Missing source for ${fact.key} requires an explanation`);
    }
    assert(!Object.hasOwn(review, "approved_amount_paise") && !Object.hasOwn(review, "payable_paise") && !Object.hasOwn(review, "coverage_decision"), "Review records may not include coverage or payable decisions");
  }
  return true;
}

function createReviewArtifact(plan, { createdAt = new Date().toISOString() } = {}) {
  validateReviewPlan(plan);
  const artifact = {
    schema_version: "1.0", artifact_type: "CONTROLLED_FINANCIAL_RULE_REVIEW_RECORD",
    state: "BLOCKED_PENDING_EXTERNAL_IDENTITY_QUALIFICATION_AND_INDEPENDENCE_VERIFICATION",
    created_at: createdAt, revision: 1, plan: structuredClone(plan), reviews: [], audit: [],
    claim_decision_enabled: false, rule_execution_enabled: false,
    coverage_decision: null, estimated_payable_paise: null,
  };
  artifact.audit.push(makeAuditEvent(null, "review_artifact_created", { revision: 1 }, createdAt));
  artifact.artifact_sha256 = hashWithout(artifact, "artifact_sha256");
  return artifact;
}

function makeAuditEvent(previous, action, payload, at) {
  const body = { sequence: previous ? previous.sequence + 1 : 1, previous_sha256: previous?.event_sha256 || null,
    at, action, payload: structuredClone(payload) };
  return { ...body, event_sha256: sha(canonical(body)) };
}

function verifyReviewArtifact(artifact) {
  assert(artifact?.schema_version === "1.0" && artifact.artifact_type === "CONTROLLED_FINANCIAL_RULE_REVIEW_RECORD", "Review artifact type/version invalid");
  validateReviewPlan(artifact.plan);
  assert(artifact.claim_decision_enabled === false && artifact.rule_execution_enabled === false &&
    artifact.coverage_decision === null && artifact.estimated_payable_paise === null,
  "Review artifacts cannot enable insurer decisions or payable values");
  assert(artifact.state === "BLOCKED_PENDING_EXTERNAL_IDENTITY_QUALIFICATION_AND_INDEPENDENCE_VERIFICATION", "Review state cannot be self-promoted");
  assert(artifact.artifact_sha256 === hashWithout(artifact, "artifact_sha256"), "Review artifact hash mismatch");
  assert(Array.isArray(artifact.audit) && artifact.audit.length > 0, "Audit trail is missing");
  let previous = null;
  for (const [index, event] of artifact.audit.entries()) {
    const { event_sha256, ...body } = event;
    assert(body.sequence === index + 1 && body.previous_sha256 === (previous?.event_sha256 || null) && event_sha256 === sha(canonical(body)), "Audit chain hash or sequence mismatch");
    previous = event;
  }
  assert(Array.isArray(artifact.reviews), "Review submissions must be an array");
  for (const review of artifact.reviews) {
    assert(artifact.plan.reviewers.some((r) => r.id === review.reviewer_id), "Review submission is not from a referenced reviewer");
    assert(Number.isInteger(review.revision) && review.revision > 0 && review.revision <= artifact.revision && reviewTargets.has(review.rule_id) && decisions.has(review.decision), "Review is stale, unknown or malformed");
    assert(typeof review.rationale === "string" && review.rationale.trim().length >= 20, "Expert review rationale is required");
    assert(review.identity_authenticated === false && review.qualification_authenticated === false && review.independence_authenticated === false,
      "This prototype cannot authenticate external reviewers or their credentials");
    assert(!Object.hasOwn(review, "coverage_decision") && !Object.hasOwn(review, "payable_paise"), "Expert review cannot record claim outcome or payable amount");
  }
  return true;
}

function recordExpertReview(artifact, submission, { at = new Date().toISOString() } = {}) {
  verifyReviewArtifact(artifact);
  assert(submission && submission.base_artifact_sha256 === artifact.artifact_sha256, "Submission must reference the exact current artifact hash");
  assert(submission.revision === artifact.revision, "Submission revision is stale");
  const reviewer = artifact.plan.reviewers.find((item) => item.id === submission.reviewer_id);
  assert(reviewer && reviewer.role === submission.reviewer_role, "Reviewer identity reference or role mismatch");
  assert(reviewTargets.has(submission.rule_id) && decisions.has(submission.decision), "Rule or review decision is invalid");
  if (submission.rule_id === "CALCULATION_ORACLE") assert(reviewer.role === "calculation_independent", "Only the independently referenced calculation reviewer may review the oracle");
  if (submission.rule_id === "POLICY_VERSION_AND_SCHEDULE" || submission.rule_id === "ENDORSEMENT_AND_SETTLEMENT_EVIDENCE")
    assert(reviewer.role === "insurance_domain", "Only the insurance-domain reviewer may review policy identity or claim-source evidence");
  assert(typeof submission.rationale === "string" && submission.rationale.trim().length >= 20, "A specific review rationale is required");
  const review = {
    reviewer_id: reviewer.id, reviewer_role: reviewer.role,
    rule_id: submission.rule_id, decision: submission.decision,
    rationale: submission.rationale.trim(), revision: artifact.revision,
    submitted_at: at,
    identity_authenticated: false, qualification_authenticated: false, independence_authenticated: false,
    approval_effective: false,
  };
  const next = structuredClone(artifact);
  next.reviews.push(review);
  const previous = next.audit.at(-1);
  next.audit.push(makeAuditEvent(previous, "external_review_assertion_recorded", {
    reviewer_id: review.reviewer_id, rule_id: review.rule_id, decision: review.decision,
    revision: review.revision, approval_effective: false,
  }, at));
  next.artifact_sha256 = hashWithout(next, "artifact_sha256");
  verifyReviewArtifact(next);
  return next;
}

function parsePaise(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d{1,2}))?$/);
  assert(match, "Oracle currency fixture has invalid decimal precision");
  return BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0"));
}
function parseBasisPoints(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d{1,2}))?$/);
  assert(match, "Oracle percentage fixture has invalid decimal precision");
  return BigInt(match[1]) * 100n + BigInt((match[2] || "").padEnd(2, "0"));
}
function independentOracleSnapshot() {
  const file = path.join(PROJECT_ROOT, "data/evals/financial-scenario-oracles.json");
  const bytes = fs.readFileSync(file);
  const input = JSON.parse(bytes.toString("utf8"));
  const outputs = input.cases.map((item) => {
    const base = parsePaise(item.base_rupees);
    const cap = parsePaise(item.cap_rupees);
    const deductible = parsePaise(item.deductible_rupees);
    const bps = parseBasisPoints(item.copay_percent);
    const afterCap = base < cap ? base : cap;
    const appliedDeductible = afterCap < deductible ? afterCap : deductible;
    const afterDeductible = afterCap - appliedDeductible;
    const copay = (afterDeductible * bps + 5000n) / 10000n;
    const remaining = afterDeductible - copay;
    return { id: item.id, base_paise: String(base), after_cap_paise: String(afterCap), deductible_applied_paise: String(appliedDeductible), after_deductible_paise: String(afterDeductible), copay_basis_points: String(bps), copay_applied_paise: String(copay), hypothetical_remaining_paise: String(remaining), fixture_expected_paise: String(item.expected_remaining_paise), fixture_matches: remaining === BigInt(item.expected_remaining_paise) };
  });
  return { id: "phase6-synthetic-independent-arithmetic-oracle", version: "1.0", source_sha256: sha(fs.readFileSync(__filename)),
    fixtures_sha256: sha(bytes), expected_outputs_sha256: sha(canonical(outputs)), case_count: outputs.length,
    formula: { money: "integer paise (BigInt)", cap: "min(base, cap)", deductible: "min(post_cap, deductible)", copay: "half-up integer paise: floor((post_deductible_paise * basis_points + 5000) / 10000)", stage_order: "synthetic fixture assumption only; not an insurer rule" },
    outputs, review_status: "pending_external_review", independently_recomputed_by_this_module: true, qualified_external_review: false };
}

module.exports = { createReviewArtifact, recordExpertReview, validateReviewPlan, verifyReviewArtifact, independentOracleSnapshot, registry, sha };
