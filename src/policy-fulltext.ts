// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const crypto = require("node:crypto");

const REQUIRED = ["insurer", "policy_name", "uin", "version", "source_url", "document_hash"];
const MAX_POLICY_PAGES = 250;
const MAX_PAGE_TEXT_BYTES = 250_000;
const MAX_POLICY_TEXT_BYTES = 8 * 1024 * 1024;
const STOP = new Set("a an and are as at be by for from in is it of on or that the this to with under any each such will shall may must not no".split(" "));

function sha256(text) { return crypto.createHash("sha256").update(text, "utf8").digest("hex"); }
function normalize(text) {
  return String(text || "").normalize("NFKC").toLocaleLowerCase("en-IN")
    .replace(/[^\p{L}\p{N}%₹.-]+/gu, " ").trim().replace(/\s+/g, " ");
}
function tokens(text) { return normalize(text).split(" ").filter((t) => t.length > 1 && !STOP.has(t)); }

function ingestPolicy(input) {
  if (!input || typeof input !== "object") throw new TypeError("policy document is required");
  for (const key of ["insurer", "policy_name", "uin", "version", "source_url"]) {
    if (typeof input[key] !== "string" || !input[key].trim()) throw new Error(`missing policy metadata: ${key}`);
  }
  let sourceUrl;
  try { sourceUrl = new URL(input.source_url); } catch { throw new Error("source_url must be an absolute HTTPS URL"); }
  if (sourceUrl.protocol !== "https:") throw new Error("source_url must use HTTPS");
  const pages = Array.isArray(input.pages) ? input.pages : null;
  if (!pages || pages.length === 0 || pages.length > MAX_POLICY_PAGES || pages.some((p) => !Number.isInteger(p.page_number) || p.page_number < 1 || typeof p.text !== "string" || Buffer.byteLength(p.text, "utf8") > MAX_PAGE_TEXT_BYTES) ||
      new Set(pages.map((p) => p.page_number)).size !== pages.length) {
    throw new Error("pages with page_number and extracted text are required for source-resolvable ingestion");
  }
  const pageText = pages.map((p) => p.text).join("\n");
  if (typeof input.text !== "string" && !pageText.trim()) throw new Error("full policy wording text is required");
  const text = (input.text || pageText).replace(/\r\n?/g, "\n");
  if (Buffer.byteLength(pageText, "utf8") > MAX_POLICY_TEXT_BYTES) throw new Error("policy extracted text exceeds the 8 MiB limit");
  if (normalize(pageText) !== normalize(text)) throw new Error("page text does not reconcile to full wording");
  // Bind the index hash to the exact page text from which passages are served.
  const documentHash = sha256(pageText);
  if (input.document_hash && input.document_hash !== documentHash) throw new Error("policy document hash mismatch");
  const sourcePdfSha256 = input.source_pdf_sha256 || null;
  if (sourcePdfSha256 !== null && !/^[a-f0-9]{64}$/.test(sourcePdfSha256)) throw new Error("source_pdf_sha256 must be a lowercase SHA-256 hex digest");
  const policy = {
    insurer: input.insurer.trim(), policy_name: input.policy_name.trim(), uin: input.uin.trim(),
    version: input.version.trim(), source_url: input.source_url.trim(),
    effective_from: input.effective_from || null, effective_to: input.effective_to || null,
    document_hash: documentHash, source_checked_on: input.source_checked_on || null,
    extraction_method: input.extraction_method || "provided_text_adapter",
    ...(sourcePdfSha256 ? { source_pdf_sha256: sourcePdfSha256 } : {}),
    source_acquired_on: input.source_acquired_on || null,
    source_rights: input.source_rights || null,
    extraction: input.extraction || null,
    corpus_revision_id: input.corpus_revision_id || null,
    pages: pages.map((p, index) => {
      const pageTextSha256 = sha256(p.text);
      if (p.page_text_sha256 && p.page_text_sha256 !== pageTextSha256) throw new Error(`page text hash mismatch at page ${p.page_number}`);
      return {
        page_number: p.page_number,
        pdf_page_index: Number.isInteger(p.pdf_page_index) ? p.pdf_page_index : p.page_number,
        printed_page_label: p.printed_page_label ?? null,
        text: p.text,
        page_text_sha256: pageTextSha256,
        extraction_status: p.extraction_status || "extracted",
        extraction_warnings: Array.isArray(p.extraction_warnings) ? p.extraction_warnings.slice(0, 20) : [],
        ocr_required: p.ocr_required === true,
        review_required: p.review_required === true,
      };
    }),
  };
  policy.chunks = chunkPages(policy);
  return policy;
}

function clauseLabel(text, fallback) {
  const m = text.match(/^\s*((?:section\s+)?[A-Z]?\d+(?:\.\d+){0,4}(?:\([a-z0-9]+\))?|[A-Z][.)])\s*[-:.)]?\s*([^\n.]{0,100})/i);
  return m ? `${m[1]} ${m[2]}`.trim() : fallback;
}

function chunkPages(policy) {
  const chunks = [];
  for (const page of policy.pages) {
    // Keep heading-led paragraphs intact; cap long blocks into overlapping sentences.
    const blocks = page.text.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
    let offset = 0;
    for (const block of blocks) {
      const parts = block.length <= 1400 ? [block] : block.match(/[^.!?]+[.!?]?/g).reduce((acc, sentence) => {
        const last = acc[acc.length - 1];
        if (last && last.length + sentence.length <= 1200) acc[acc.length - 1] += sentence;
        else acc.push(sentence.trim());
        return acc;
      }, []);
      for (const part of parts) {
        const start = page.text.indexOf(part, offset);
        const end = start + part.length;
        const preceding = page.text.slice(0, start).match(/(?:^|\n)\s*((?:SECTION\s+)?[A-Z]?\d+(?:\.\d+){0,4}|[A-Z][.)])\s+[^\n]{0,120}/ig) || [];
        const clause = clauseLabel(part, preceding.at(-1)?.trim() || `Page ${page.page_number}`);
        chunks.push({
          chunk_id: `${policy.document_hash.slice(0, 12)}:p${page.page_number}:c${chunks.length + 1}`,
          insurer: policy.insurer, policy_name: policy.policy_name, uin: policy.uin,
          version: policy.version, source_url: policy.source_url,
          document_hash: policy.document_hash, page_number: page.page_number,
          clause_id: clause, text: part, start_offset: Math.max(start, 0), end_offset: Math.max(end, 0),
          terms: tokens(part),
        });
        offset = Math.max(end, offset);
      }
    }
  }
  return chunks;
}

function exactVersion(policy, selected) {
  return Boolean(policy && selected && policy.uin === selected.uin && policy.version === selected.version &&
    policy.document_hash === selected.document_hash && policy.source_url === selected.source_url &&
    policy.insurer === selected.insurer && policy.policy_name === selected.policy_name);
}

function policyIntegrityValid(policy) {
  if (!policy || !Array.isArray(policy.pages) || !policy.pages.length ||
      !policy.pages.every((p) => Number.isInteger(p.page_number) && p.page_number > 0 && typeof p.text === "string") ||
      new Set(policy.pages.map((p) => p.page_number)).size !== policy.pages.length) return false;
  const pageText = policy.pages.map((p) => p.text).join("\n");
  if (sha256(pageText) !== policy.document_hash) return false;
  if (policy.pages.some((p) => p.page_text_sha256 && sha256(p.text) !== p.page_text_sha256)) return false;
  if (policy.source_pdf_sha256 && !/^[a-f0-9]{64}$/.test(policy.source_pdf_sha256)) return false;
  // Never serve caller-mutated cached chunks; passages are rebuilt from the
  // pages bound by document_hash on each retrieval.
  return true;
}

function lexicalScore(queryTerms, chunk, idf) {
  const counts = new Map();
  for (const term of chunk.terms) counts.set(term, (counts.get(term) || 0) + 1);
  let score = 0;
  for (const term of new Set(queryTerms)) {
    const tf = counts.get(term) || 0;
    if (tf) score += (idf.get(term) || 1) * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * chunk.terms.length / 160));
  }
  const phrase = normalize(chunk.text).includes(normalize(queryTerms.join(" ")));
  return score + (phrase ? 2 : 0);
}

function retrieveClauses(policies, selected, query, options = {}) {
  if (!selected || !query || !String(query).trim()) return { status: "evidence_gap", reason: "policy_identity_or_query_missing", candidates: [], message: "Confirm the exact policy version and the question to search." };
  const policy = (Array.isArray(policies) ? policies : []).find((p) => exactVersion(p, selected) && policyIntegrityValid(p));
  if (!policy) return { status: "evidence_gap", reason: "exact_policy_wording_unavailable", candidates: [], message: "No wording with the exact selected policy identity and document hash is indexed." };
  const q = tokens(query);
  if (!q.length) return { status: "evidence_gap", reason: "query_has_no_searchable_terms", candidates: [], message: "Add a specific term or phrase from the question." };
  const chunks = chunkPages(policy);
  const df = new Map();
  for (const term of new Set(q)) df.set(term, chunks.filter((c) => c.terms.includes(term)).length);
  const idf = new Map([...df].map(([term, count]) => [term, Math.log(1 + (chunks.length + 0.5) / (count + 0.5))]));
  const ranked = chunks.map((chunk) => {
    const lexical = lexicalScore(q, chunk, idf);
    let score = lexical;
    // Optional caller-provided semantic score adapter; no embedding model is implied by this module.
    if (typeof options.semanticScore === "function") {
      const semantic = Number(options.semanticScore(query, chunk));
      if (Number.isFinite(semantic)) score = 0.65 * lexical + 0.35 * Math.max(0, semantic);
    }
    return { chunk, score, lexical_score: lexical };
  }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, options.limit || 5);
  const max = ranked[0]?.score || 0;
  const ambiguityRatio = Number.isFinite(options.ambiguityRatio) ? options.ambiguityRatio : 0.95;
  if (ambiguityRatio < 0 || ambiguityRatio > 1) throw new RangeError("ambiguityRatio must be between 0 and 1");
  const ambiguous = ranked.length > 1 && max > 0 && ranked[1].score / max >= ambiguityRatio;
  const candidates = ranked.map(({ chunk, score }) => ({
    score: Number(score.toFixed(4)), passage: chunk.text,
    source: {
      insurer: chunk.insurer, policy_name: chunk.policy_name, uin: chunk.uin, version: chunk.version,
      document_hash: chunk.document_hash, source_url: chunk.source_url,
      page_number: chunk.page_number, clause_id: chunk.clause_id,
      start_offset: chunk.start_offset, end_offset: chunk.end_offset,
      ...(policy.source_pdf_sha256 ? { source_pdf_sha256: policy.source_pdf_sha256 } : {}),
      ...(policy.corpus_revision_id ? { corpus_revision_id: policy.corpus_revision_id } : {}),
      ...(policy.pages.find((page) => page.page_number === chunk.page_number)?.pdf_page_index != null
        ? { pdf_page_index: policy.pages.find((page) => page.page_number === chunk.page_number).pdf_page_index } : {}),
      ...(policy.pages.find((page) => page.page_number === chunk.page_number)?.printed_page_label != null
        ? { printed_page_label: policy.pages.find((page) => page.page_number === chunk.page_number).printed_page_label } : {}),
    },
    applicability: "candidate_only_requires_human_review",
    confidence: score >= max * 0.72 && score > 0 ? "candidate" : "low",
  }));
  if (!candidates.length || candidates[0].confidence === "low") return {
    status: "evidence_gap", reason: "no_relevant_passage", candidates,
    message: "No sufficiently relevant source passage was found; this is an evidence gap, not a policy conclusion.",
  };
  return { status: ambiguous ? "ambiguous" : "candidates_found", candidates,
    ambiguous, automatic_coverage_decision: false };
}

function evaluateRecallAt5(queries, policies) {
  let found = 0, eligible = 0;
  const perQuery = [];
  for (const item of queries || []) {
    const policy = policies.find((p) => exactVersion(p, item.selected_policy));
    if (!policy || !Array.isArray(item.relevant_clause_ids)) { perQuery.push({ id: item.id, status: "excluded_missing_exact_policy_or_labels" }); continue; }
    eligible++;
    const out = retrieveClauses(policies, item.selected_policy, item.query, { limit: 5 });
    const hit = out.candidates.some((c) => item.relevant_clause_ids.includes(c.source.clause_id));
    if (hit) found++;
    perQuery.push({ id: item.id, hit, returned_clause_ids: out.candidates.map((c) => c.source.clause_id) });
  }
  return { metric: "query_level_recall_at_5", found, eligible, recall_at_5: eligible ? found / eligible : null, independently_validated: false, per_query: perQuery };
}

module.exports = { REQUIRED, MAX_POLICY_PAGES, MAX_PAGE_TEXT_BYTES, MAX_POLICY_TEXT_BYTES, sha256, ingestPolicy, chunkPages, exactVersion, policyIntegrityValid, retrieveClauses, evaluateRecallAt5 };
