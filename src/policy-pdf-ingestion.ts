// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { ingestPolicy, sha256 } = require("./policy-fulltext");

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const UIN_PATTERN = /\b[A-Z]{4,}\d{5}V\d{6}\b/gi;
const SAFE_HTTPS = /^https:\/\//i;
const RIGHTS_MODES = new Set(["synthetic_development", "authorized_policy"]);

function dateOnly(value, label) {
  const parsed = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value)
    throw new Error(`${label} must be a valid YYYY-MM-DD date`);
}

function checkedPdf(input) {
  if (!input || typeof input !== "object") throw new TypeError("policy PDF ingestion input is required");
  if (typeof input.pdf_path !== "string" || !path.isAbsolute(input.pdf_path)) throw new Error("pdf_path must be an absolute local path");
  const fullPath = path.resolve(input.pdf_path);
  const stat = fs.lstatSync(fullPath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("policy PDF must be a regular non-symlink file");
  if (stat.size < 8 || stat.size > MAX_PDF_BYTES) throw new Error("policy PDF must be between 8 bytes and 50 MiB");
  const bytes = fs.readFileSync(fullPath);
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("source is not a PDF by signature");
  for (const key of ["insurer", "policy_name", "uin", "version", "source_url", "source_acquired_on"])
    if (typeof input[key] !== "string" || !input[key].trim()) throw new Error(`missing policy metadata: ${key}`);
  dateOnly(input.source_acquired_on, "source_acquired_on");
  if (!SAFE_HTTPS.test(input.source_url) || new URL(input.source_url).protocol !== "https:") throw new Error("source_url must be an official HTTPS URL");
  if (!RIGHTS_MODES.has(input.source_rights?.mode)) throw new Error("source_rights.mode must be synthetic_development or authorized_policy");
  if (input.source_rights.mode === "synthetic_development") {
    if (input.source_rights.synthetic_fictional !== true) throw new Error("synthetic corpus requires explicit synthetic_fictional: true");
  } else {
    if (input.source_rights.operator_confirmed !== true || typeof input.source_rights.evidence_reference !== "string" || !input.source_rights.evidence_reference.trim() ||
        typeof input.source_rights.deployment_policy_id !== "string" || !input.source_rights.deployment_policy_id.trim())
      throw new Error("authorized corpus requires operator confirmation, rights evidence reference and deployment policy ID");
  }
  const expected = input.expected_policy_identity;
  if (expected && ["insurer", "policy_name", "uin", "version"].some((k) => expected[k] !== input[k]))
    throw new Error("expected policy identity conflicts with ingestion metadata");
  return { fullPath, bytes };
}

function command(commandName, args, maxBuffer = 8 * 1024 * 1024) {
  const result = spawnSync(commandName, args, { encoding: null, maxBuffer, timeout: 120_000, windowsHide: true });
  if (result.error) throw new Error(`${commandName} could not run: ${result.error.message}`);
  return result;
}

function executableVersion(binary) {
  const result = spawnSync(binary, ["-v"], { encoding: "utf8", timeout: 5000, windowsHide: true });
  const version = `${result.stdout || ""}${result.stderr || ""}`.trim().split(/\r?\n/)[0];
  if (result.error || result.status !== 0 || !version) throw new Error(`${binary} version could not be determined`);
  return version.slice(0, 200);
}

function pageRotation(pdfPath, pageIndex) {
  const result = command("pdfinfo", ["-f", String(pageIndex), "-l", String(pageIndex), pdfPath], 256 * 1024);
  if (result.status !== 0) throw new Error("PDF page metadata could not be read");
  const line = result.stdout.toString("utf8").split(/\r?\n/).find((entry) => new RegExp(`^Page\\s+${pageIndex}\\s+rot:`).test(entry.trim()));
  const match = line?.match(/rot:\s*(-?\d+)/i);
  const parsed = match ? Number(match[1]) : null;
  return Number.isInteger(parsed) ? ((parsed % 360) + 360) % 360 : null;
}

function printedPageLabel(text) {
  const lines = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  for (const line of [...lines.slice(0, 3), ...lines.slice(-3)]) {
    const match = line.match(/^(?:printed\s+)?page\s+((?:\d{1,4}|[ivxlcdm]{1,12}))(?:\s*(?:of|\/)\s*(?:\d{1,4}|[ivxlcdm]{1,12}))?\s*$/i);
    if (match) return { value: match[1], source_line: line, verification: "exact_extracted_line_unverified_against_rendered_page" };
  }
  return null;
}

function layoutWarnings(text) {
  const warnings = [];
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const aligned = lines.filter((line) => (line.match(/\S[ \t]{4,}\S/g) || []).length >= 1).length;
  if (lines.length >= 4 && aligned >= Math.max(2, Math.ceil(lines.length * 0.2))) warnings.push("POSSIBLE_COLUMNS_OR_TABLE_LAYOUT");
  if (/[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(text)) warnings.push("UNEXPECTED_GLYPH_OR_CONTROL_CHARACTER");
  return warnings;
}

function policyRevisionId({ sourcePdfSha256, extractedTextSha256, identity, extractionConfigSha256, acquiredOn }) {
  return crypto.createHash("sha256").update(JSON.stringify({
    source_pdf_sha256: sourcePdfSha256, extracted_text_sha256: extractedTextSha256,
    insurer: identity.insurer, policy_name: identity.policy_name, uin: identity.uin,
    version: identity.version, source_url: identity.source_url, source_acquired_on: acquiredOn,
    extraction_config_sha256: extractionConfigSha256,
  })).digest("hex");
}

function ingestPolicyPdf(input, options = {}) {
  const { fullPath, bytes } = checkedPdf(input);
  const sourcePdfSha256 = sha256(bytes);
  const info = command("pdfinfo", [fullPath], 256 * 1024);
  if (info.status !== 0) throw new Error("PDF is corrupt, unreadable, or password protected");
  const infoText = info.stdout.toString("utf8");
  if (/^Encrypted:\s+yes\b/im.test(infoText)) throw new Error("password-protected PDFs are not accepted");
  const pageCount = Number(infoText.match(/^Pages:\s+(\d+)/im)?.[1]);
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > 250) throw new Error("PDF page count must be between 1 and 250");
  if (Number.isInteger(input.expected_page_count) && input.expected_page_count !== pageCount)
    throw new Error(`PDF page count ${pageCount} does not match expected_page_count ${input.expected_page_count}`);
  const pdfinfoVersion = executableVersion("pdfinfo");
  const pdftotextVersion = executableVersion("pdftotext");
  const config = {
    layout: "pdftotext -layout",
    encoding: "UTF-8",
    page_selection: "each original PDF page independently; one-based page index",
    rotation: "read from pdfinfo; no image rotation or OCR correction",
    printed_page_label: "explicit extracted Page/Printed Page line only; not visually verified",
    warning_rules: "heuristic possible columns/table, empty page, duplicate page text, unexpected glyph/control",
    ...(input.extraction_configuration && typeof input.extraction_configuration === "object" ? input.extraction_configuration : {}),
  };
  const configSha256 = sha256(JSON.stringify(config));
  const pages = [];
  for (let pageIndex = 1; pageIndex <= pageCount; pageIndex++) {
    const extracted = command("pdftotext", ["-f", String(pageIndex), "-l", String(pageIndex), "-layout", "-enc", "UTF-8", fullPath, "-"], 2 * 1024 * 1024);
    if (extracted.status !== 0) throw new Error(`PDF text extraction failed on page ${pageIndex}`);
    const text = extracted.stdout.toString("utf8").replace(/\f+$/u, "").replace(/\n+$/u, "");
    const warnings = layoutWarnings(text);
    const rotation = pageRotation(fullPath, pageIndex);
    if (text.trim() && pages.some((p) => p.text.trim() === text.trim())) warnings.push("DUPLICATE_PAGE_TEXT");
    if (!text.trim()) warnings.push("NO_EXTRACTABLE_TEXT_OCR_REQUIRED");
    pages.push({
      page_number: pageIndex,
      pdf_page_index: pageIndex,
      printed_page_label: printedPageLabel(text),
      text,
      page_text_sha256: sha256(text),
      extraction_status: text.trim() ? (warnings.length ? "review_required" : "extracted") : "evidence_gap",
      extraction_warnings: warnings,
      ocr_required: !text.trim(),
      review_required: warnings.length > 0,
      rotation_degrees: rotation,
    });
  }
  const extractedText = pages.map((page) => page.text).join("\n");
  const extractedTextSha256 = sha256(extractedText);
  const foundUins = [...new Set([...extractedText.matchAll(UIN_PATTERN)].map((match) => match[0].toUpperCase()))];
  const uinMatches = foundUins.length === 1 && foundUins[0] === input.uin.toUpperCase();
  const identityWarnings = [];
  if (foundUins.length > 1) identityWarnings.push("MULTIPLE_POLICY_UINS_IN_SOURCE");
  else if (foundUins.length === 1 && !uinMatches) identityWarnings.push("SOURCE_UIN_MISMATCH");
  else if (!foundUins.length) identityWarnings.push("SOURCE_UIN_NOT_EXTRACTED");
  const identityStatus = uinMatches ? "exact_uin_literal_found" : "review_required";
  const allPagesExtracted = pages.every((page) => page.extraction_status === "extracted");
  const ingestible = uinMatches && allPagesExtracted;
  const identity = {
    insurer: input.insurer.trim(), policy_name: input.policy_name.trim(), uin: input.uin.trim().toUpperCase(),
    version: input.version.trim(), source_url: new URL(input.source_url).href,
  };
  const corpusRevisionId = policyRevisionId({ sourcePdfSha256, extractedTextSha256, identity, extractionConfigSha256: configSha256, acquiredOn: input.source_acquired_on });
  const policy = ingestPolicy({
    ...identity,
    text: extractedText,
    pages,
    document_hash: extractedTextSha256,
    source_pdf_sha256: sourcePdfSha256,
    source_acquired_on: input.source_acquired_on,
    source_rights: input.source_rights,
    source_checked_on: input.source_acquired_on,
    extraction_method: "poppler_pdftotext_layout",
    corpus_revision_id: corpusRevisionId,
    extraction: {
      tool: "Poppler pdftotext/pdfinfo",
      tool_version: `${pdftotextVersion}; ${pdfinfoVersion}`,
      configuration: config,
      configuration_sha256: configSha256,
      page_count: pageCount,
      identity_status: identityStatus,
      identity_warnings: identityWarnings,
      overall_status: ingestible ? "extracted_pending_operator_review" : "review_required_not_indexable",
      output_pdf_bytes_retained_by_caller: true,
    },
  });
  return {
    status: ingestible ? "extracted_pending_operator_review" : "review_required_not_indexable",
    ingestible,
    policy,
    source_pdf_bytes: bytes,
    report: {
      source_pdf_sha256: sourcePdfSha256,
      extracted_text_sha256: extractedTextSha256,
      page_count: pageCount,
      page_hashes: pages.map(({ pdf_page_index, printed_page_label, page_text_sha256, extraction_status, extraction_warnings, ocr_required, review_required }) =>
        ({ pdf_page_index, printed_page_label, page_text_sha256, extraction_status, extraction_warnings, ocr_required, review_required })),
      extraction_tool: "Poppler pdftotext/pdfinfo",
      extraction_tool_version: `${pdftotextVersion}; ${pdfinfoVersion}`,
      extraction_configuration: config,
      extraction_configuration_sha256: configSha256,
      source_rights: input.source_rights,
      identity_status: identityStatus,
      identity_warnings: identityWarnings,
      corpus_revision_id: corpusRevisionId,
    },
  };
}

module.exports = { MAX_PDF_BYTES, checkedPdf, printedPageLabel, layoutWarnings, policyRevisionId, ingestPolicyPdf };
