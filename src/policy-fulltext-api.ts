// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const { retrieveClauses, exactVersion, policyIntegrityValid, chunkPages } = require("./policy-fulltext");

const ROUTE = "/api/policy/retrieve";
const IDENTITY_FIELDS = ["insurer", "policy_name", "uin", "version", "source_url", "document_hash"];

function validIdentity(value) {
  if (!value || typeof value !== "object" || !IDENTITY_FIELDS.every((key) => typeof value[key] === "string" && value[key].trim() && value[key].length <= 500)) return false;
  try { if (new URL(value.source_url).protocol !== "https:") return false; } catch { return false; }
  return /^[a-f0-9]{64}$/.test(value.document_hash);
}

function verifyCandidateCitation(candidate, policy) {
  const source = candidate?.source;
  if (!source || !exactVersion(policy, source) || !policyIntegrityValid(policy)) return false;
  if (policy.source_pdf_sha256) {
    if (source.source_pdf_sha256 !== policy.source_pdf_sha256 ||
        source.corpus_revision_id !== policy.corpus_revision_id ||
        policy.source_pdf_integrity_verified !== true) return false;
  }
  const page = policy.pages.find((item) => item.page_number === source.page_number);
  if (!page || page.text.slice(source.start_offset, source.end_offset) !== candidate.passage) return false;
  if (source.pdf_page_index != null && source.pdf_page_index !== page.pdf_page_index) return false;
  if (source.printed_page_label != null && JSON.stringify(source.printed_page_label) !== JSON.stringify(page.printed_page_label)) return false;
  return chunkPages(policy).some((chunk) => chunk.page_number === page.page_number &&
    chunk.clause_id === source.clause_id && chunk.text === candidate.passage &&
    chunk.start_offset === source.start_offset && chunk.end_offset === source.end_offset);
}

/**
 * Build an app-ready API adapter. The host app must supply authorization and
 * exact-version policy lookup; no corpus or identity is inferred here.
 * authorize must return true only after the caller's authenticated actor has
 * permission to search the selected claim/policy context.
 */
function createPolicyFulltextApi({ getPolicies, authorize }) {
  if (typeof getPolicies !== "function") throw new TypeError("getPolicies callback is required");
  if (typeof authorize !== "function") throw new TypeError("authorize callback is required");

  return async function handlePolicyFulltextApi(request) {
    const method = String(request?.method || "").toUpperCase();
    const pathname = String(request?.pathname || "");
    if (method !== "POST" || pathname !== ROUTE) {
      return { status: 404, body: { error: { code: "NOT_FOUND", message: "Policy retrieval route not found." } } };
    }
    if (!(await authorize(request))) {
      return { status: 403, body: { error: { code: "FORBIDDEN", message: "Policy retrieval is not authorized for this context." } } };
    }
    const input = request.body;
    if (!input || !validIdentity(input.selected_policy) || typeof input.query !== "string" ||
        !input.query.trim() || input.query.length > 1000) {
      return { status: 400, body: { error: { code: "INVALID_REQUEST", message: "Provide an exact policy identity and a query of 1–1000 characters." } } };
    }
    let policies;
    try { policies = await getPolicies(request, input.selected_policy); }
    catch {
      return { status: 200, body: { status: "evidence_gap", reason: "policy_corpus_integrity_failure", candidates: [], message: "Policy source verification failed; no passages are available." } };
    }
    const result = retrieveClauses(Array.isArray(policies) ? policies : [], input.selected_policy, input.query, { limit: 5 });
    const selectedPolicy = (Array.isArray(policies) ? policies : []).find((policy) => exactVersion(policy, input.selected_policy));
    if (selectedPolicy && result.candidates.some((candidate) => !verifyCandidateCitation(candidate, selectedPolicy))) {
      return { status: 200, body: { status: "evidence_gap", reason: "citation_verification_failed", candidates: [], message: "A source citation could not be verified; no passages are available." } };
    }
    return { status: 200, body: { ...result, query: input.query, source_resolution_required: true } };
  };
}

module.exports = { ROUTE, IDENTITY_FIELDS, validIdentity, verifyCandidateCitation, createPolicyFulltextApi };
