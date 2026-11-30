"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const state = {
  claim: null,
  claims: [],
  pendingKind: "other",
  recorder: null,
  recognition: null,
  chunks: [],
  startedAt: 0,
  timer: null,
  toastTimer: null,
  sieStatus: { configured: false, ready: false },
};
const HDFC_LEGACY_FORM_UIN = "HDFHLIP25041V062425";
const HDFC_FORM_URL = "https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/claim-forms/myoptima-secure---cf-58675432702.pdf";
const HDFC_FORM_SHA256 = "59ea31d360652b468c0a06cfdc86902c64398cf0c58aad7828c6625cbba13cef";
const kinds = [
  ["hospital_bill", "▤", "Hospital bill", "Final bill & breakdown"],
  ["payment_receipt", "₹", "Payment receipt", "Proof of payment"],
  ["discharge_summary", "＋", "Discharge summary", "Hospital discharge note"],
  ["policy_schedule", "▧", "Policy schedule", "Policy number & UIN"],
  ["policy_wording", "≡", "Policy wording", "Insurer terms & clauses"],
  ["endorsement", "↺", "Policy endorsement", "Renewals or benefit changes"],
  ["claim_form", "☷", "Claim form", "Insurer form, if available"],
  ["settlement_statement", "≋", "Settlement statement", "Insurer reimbursement details"],
  ["prior_settlement", "↺", "Prior claim history", "Previously settled invoices"],
  ["insurer_query", "?", "Insurer query", "Request for more information"],
  ["prescription", "✚", "Prescription", "Supporting medical paperwork"],
  ["other", "＋", "Something else", "Query letter, prescription…"],
];
const statusText = {
  INTAKE: "Getting started",
  COLLECTING_DOCUMENTS: "Documents in progress",
  EXTRACTING: "Reviewing documents",
  MATCHING: "Checking details",
  VALIDATING: "Checking what’s ready",
  NEEDS_CLARIFICATION: "A few details needed",
  ON_HOLD: "Needs a closer look",
  READY_FOR_REVIEW: "Ready for your review",
  USER_APPROVED: "Approved to prepare",
  PACKAGE_EXPORTED: "Package prepared",
};
function esc(v = "") {
  return String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function toast(message, error = false) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.toggle("error", error);
  el.classList.remove("hidden");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => el.classList.add("hidden"), 3300);
}
async function api(path, options = {}) {
  const r = await fetch(`/api${path}`, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data;
  try {
    data = await r.json();
  } catch {
    throw Error("The local app returned an unreadable response.");
  }
  if (!r.ok)
    throw Error(data?.error?.message || data?.reason || data?.code || "Something went wrong. Try again.");
  return data;
}
function showScreen(which) {
  $("#home-screen").classList.toggle("hidden", which !== "home");
  $("#case-screen").classList.toggle("hidden", which !== "case");
  $("#breadcrumb").textContent =
    which === "home" ? "My claims" : "Claim workspace";
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function localeSpeechCode() {
  return (
    { hi: "hi-IN", en: "en-IN", hinglish: "en-IN" }[
      $("#language-select").value
    ] || "hi-IN"
  );
}
function formatDate(iso) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}
function renderClaims() {
  const list = $("#claim-list");
  $("#claim-count").textContent =
    `${state.claims.length} ${state.claims.length === 1 ? "claim" : "claims"}`;
  $("#empty-state").classList.toggle("hidden", state.claims.length > 0);
  list.innerHTML = state.claims
    .map(
      (c) =>
        `<button class="claim-card" data-claim="${esc(c.id)}"><span class="claim-icon">✳</span><span class="claim-info"><strong>Reimbursement claim</strong><span>Updated ${formatDate(c.updated_at)} · ${esc(c.locale.toUpperCase())}</span></span><span class="status-pill ${c.status === "READY_FOR_REVIEW" || c.status === "USER_APPROVED" || c.status === "PACKAGE_EXPORTED" ? "ready" : c.status.includes("HOLD") || c.status.includes("CLARIFICATION") ? "hold" : ""}">${esc(statusText[c.status] || c.status)}</span><span aria-hidden="true">→</span></button>`,
    )
    .join("");
  $$("[data-claim]").forEach((b) =>
    b.addEventListener("click", () => openClaim(b.dataset.claim)),
  );
}
async function refreshClaims() {
  try {
    const res = await api("/claims");
    state.claims = res.items;
    renderClaims();
  } catch (e) {
    toast(e.message, true);
  }
}
async function newClaim(intake = "") {
  const locale = $("#language-select").value;
  state.claim = await api("/claims", {
    method: "POST",
    body: JSON.stringify({ locale, intake_text: intake }),
  });
  $("#story-input").value = intake;
  showScreen("case");
  renderCase();
}
async function sampleClaim() {
  try {
    state.claim = await api("/demo", { method: "POST", body: "{}" });
    showScreen("case");
    renderCase();
    toast(
      "Loaded a synthetic example. Names, policy and documents are fictional.",
    );
  } catch (e) {
    toast(e.message, true);
  }
}
async function openClaim(id) {
  try {
    state.claim = await api(`/claims/${id}`);
    $("#story-input").value = state.claim.intake_text || "";
    showScreen("case");
    renderCase();
  } catch (e) {
    toast(e.message, true);
  }
}
function renderUploads() {
  const grid = $("#upload-grid");
  grid.innerHTML = kinds
    .map(
      ([kind, icon, title, sub]) =>
        `<button class="upload-tile" data-kind="${kind}"><span class="upload-icon">${icon}</span><span><strong>${title}</strong><span>${sub}</span></span></button>`,
    )
    .join("");
  $$("[data-kind]").forEach((b) =>
    b.addEventListener("click", () => {
      state.pendingKind = b.dataset.kind;
      $("#file-input").click();
    }),
  );
}
function renderDocuments() {
  const docs = state.claim?.documents || [];
  $("#doc-count").textContent = `${docs.length} added`;
  let old = $("#attached-list");
  if (old) old.remove();
  if (!docs.length) return;
  const box = document.createElement("div");
  box.id = "attached-list";
  box.className = "attached-list";
  box.innerHTML = docs
    .map(
      (d) =>
        `<div class="attached-doc"><span>▤</span><strong title="${esc(d.name)}">${esc(d.name)}</strong><span>${esc(d.kind.replaceAll("_", " "))} · ${(d.size_bytes / 1024).toFixed(0)} KB</span></div>`,
    )
    .join("");
  $("#upload-grid").after(box);
}
function renderCase() {
  if (!state.claim) return;
  const c = state.claim;
  renderInsuranceIntelligence(c);
  $("#case-eyebrow").textContent =
    `REIMBURSEMENT CLAIM · ${c.id.slice(0, 8).toUpperCase()}`;
  $("#case-title").textContent = c.intake_text
    ? "Let’s get your paperwork together."
    : "Let’s start with your story.";
  if (document.activeElement !== $("#story-input"))
    $("#story-input").value = c.intake_text || "";
  $("#language-select").value = c.locale || "en";
  const pill = $("#status-pill");
  pill.textContent = statusText[c.status] || c.status;
  pill.className = `status-pill ${c.status === "READY_FOR_REVIEW" ? "ready" : c.status.includes("HOLD") || c.status.includes("CLARIFICATION") ? "hold" : ""}`;
  for (const [field, value] of Object.entries(c.confirmed || {})) {
    const input = $(`[data-field="${field}"]`);
    if (input && document.activeElement !== input) input.value = value || "";
  }
  renderDocuments();
  renderSIEControls();
  renderReview();
}
function renderSIEControls() {
  $("#runtime-badge").innerHTML = `<i></i> ${state.sieStatus.configured ? (state.sieStatus.ready ? "SIE connected" : "SIE unavailable") : "Local demo"}`;
  $("#case-mode").textContent = state.sieStatus.configured ? (state.sieStatus.ready ? "SIE CONNECTED" : "SIE UNAVAILABLE") : "LOCAL DEMO";
  $("#privacy-heading").textContent = state.sieStatus.configured ? "Files stay local until consent" : "Your documents stay here";
  $("#privacy-copy").textContent = state.sieStatus.configured ? "SIE processing is optional and consent-gated" : "Local demo · files stored on this device";
  $("#aside-safety-text").textContent = state.sieStatus.configured
    ? "Files stay on this device unless you choose SIE processing. Check the service location before sharing real patient information."
    : "Your documents stay on this device in local demo mode. Don’t use real patient information in this public demonstration.";
  $("#privacy-dialog-copy").textContent = state.sieStatus.configured
    ? "Files stay in the app’s local data folder unless you check consent and run SIE processing. Confirm whether your configured SIE endpoint is self-hosted or remote before sharing patient data. The demo does not interpret coverage or submit claims."
    : "In this local demo, files stay in the app’s local data folder. Scanned files are not processed, coverage is not interpreted, and claims are not submitted or sent to an insurer.";
  const box = $("#sie-controls");
  box.classList.toggle("hidden", !state.sieStatus.configured);
  if (!state.sieStatus.configured) return;
  $("#sie-status-copy").textContent = state.sieStatus.ready
    ? "Connected to the configured SIE inference service. Files are sent only after you check consent and run extraction."
    : "SIE is configured but unavailable. Documents stay unprocessed until it is ready.";
  $("#sie-analyze").disabled = !state.sieStatus.ready || !$("#sie-consent").checked || !state.claim?.documents?.length || Boolean(state.claim?.approved_at);
  const extracted = (state.claim?.documents || []).filter((d) => d.extraction);
  const results = $("#sie-results");
  if (extracted.length) {
    const workflow = state.claim.workflow_preview;
    const preview = workflow ? `<section class="workflow-preview"><strong>Evidence review preview · ${esc(workflow.status)}</strong><p>${esc(workflow.outgoing_message || "Message held for safety review.")}</p>${(workflow.rule_results || []).map((r) => `<article><strong>${esc(r.rule_id)} · ${esc(r.status)}</strong><p>${esc(r.explanation)}</p><small>${(r.evidence || []).map((e) => `${esc(e.source_ref.slice(0, 8))} · page ${esc(e.page)}`).join("; ")}</small></article>`).join("")}${(workflow.expense_mappings || []).map((m) => `<article><strong>${esc(m.source_phrase)} → ${esc(m.normalized_category || "needs confirmation")}</strong><p>Semantic candidate: ${esc(m.sie_candidate || "unavailable")} · raw score ${esc(m.sie_score ?? "not available")}</p></article>`).join("")}<small>Not a coverage decision. Confirm every value and category against the original source.</small></section>` : "";
    results.innerHTML = `<p><strong>Model suggestions — verify against the original files.</strong></p>${preview}${extracted.map((d) => `<article><strong>${esc(d.kind.replaceAll("_", " "))} · source ${esc(d.id.slice(0, 8))}</strong><p>${esc(d.extraction.text || "No readable text returned; check the original document.")}</p><p>${esc(JSON.stringify(d.extraction.structured || {}))}</p><small>${esc(d.extraction.model)} + ${esc(d.extraction.extraction_model)} · ${d.extraction.latency_ms + d.extraction.extraction_latency_ms} ms</small></article>`).join("")}`;
    results.classList.remove("hidden");
  } else results.classList.add("hidden");
}
async function runSIEAnalysis() {
  const consent = $("#sie-consent");
  if (!consent.checked) return toast("Review and check the SIE processing consent first.", true);
  const button = $("#sie-analyze");
  button.disabled = true;
  button.textContent = "Processing documents…";
  $("#sie-results").classList.add("hidden");
  try {
    const result = await api(`/claims/${state.claim.id}/sie-analyze`, {
      method: "POST",
      body: JSON.stringify({ processing_consent: true }),
    });
    const rows = result.documents.map((d) => `<article><strong>${esc(d.kind.replaceAll("_", " "))} · source ${esc(d.document_id.slice(0, 8))}</strong><p>${esc(d.text || "No readable text returned; check the original document.")}</p><p>${esc(JSON.stringify(d.structured || {}))}</p><small>${d.models.map(esc).join(" · ")} · ${d.latency_ms} ms</small></article>`).join("");
    $("#sie-results").innerHTML = `<p><strong>Model suggestions — verify against the original files.</strong></p>${rows || "<p>No supported files to process.</p>"}`;
    $("#sie-results").classList.remove("hidden");
    state.claim = await api(`/claims/${state.claim.id}`);
    renderCase();
    consent.checked = false;
    renderSIEControls();
  } catch (e) {
    toast(e.message, true);
  } finally {
    button.textContent = "Extract with SIE";
    renderSIEControls();
  }
}
function renderReview() {
  const c = state.claim;
  if (!c) return;
  const panel = $("#review-panel");
  const hasReview = [
    "NEEDS_CLARIFICATION",
    "ON_HOLD",
    "READY_FOR_REVIEW",
    "USER_APPROVED",
    "PACKAGE_EXPORTED",
  ].includes(c.status);
  panel.classList.toggle("hidden", !hasReview);
  if (!hasReview) return;
  const docs = c.documents || [];
  const options = (selected) => `<option value="">Select uploaded source</option>${docs.map((d) => `<option value="${esc(d.id)}" ${selected === d.id ? "selected" : ""}>${esc(d.name)} · ${esc(d.id.slice(0, 8))}</option>`).join("")}`;
  const billSource = c.reconciliation?.evidence?.find((e) => e.role === "bill_total")?.document_id || docs.find((d) => d.kind === "hospital_bill")?.id || "";
  const settlementSource = c.reconciliation?.evidence?.find((e) => e.role === "settlement_statement")?.document_id || docs.find((d) => d.kind === "other")?.id || "";
  $("#settlement-bill-source").innerHTML = options(billSource);
  $("#settlement-paid-source").innerHTML = options(settlementSource);
  if (document.activeElement !== $("#settlement-bill")) $("#settlement-bill").value = c.reconciliation ? (Number(c.reconciliation.bill_total_paise) / 100).toFixed(2) : (c.confirmed?.total_bill_rupees || "");
  if (document.activeElement !== $("#settlement-paid")) $("#settlement-paid").value = c.reconciliation ? (Number(c.reconciliation.reimbursed_paise) / 100).toFixed(2) : "";
  const settlement = $("#settlement-result");
  if (c.reconciliation) {
    const value = Number(c.reconciliation.unexplained_paise) / 100;
    settlement.textContent = `${c.reconciliation.status === "reconciled" ? "Amounts reconcile." : `Unexplained difference: ₹${value.toFixed(2)}.`} ${c.reconciliation.conclusion}${c.reconciliation.suggested_query ? ` Suggested question for your review: “${c.reconciliation.suggested_query}”` : ""}`;
    settlement.classList.remove("hidden");
  } else settlement.classList.add("hidden");
  const questions = c.questions || [];
  $("#questions-box").innerHTML = questions.length
    ? `<div class="question-list"><h3>To keep this accurate, please check:</h3><ul>${questions.map((q) => `<li>${esc(q.question)}</li>`).join("")}</ul></div>`
    : "";
  const findings = (c.findings || [])
    .map(
      (f) =>
        `<div class="finding-card"><h3>${f.status === "hold" ? "Manual review needed" : "Document check"}</h3><p>${esc(f.summary)}<br><span>${f.evidence.length} uploaded source(s) linked · page references need claimant review</span></p></div>`,
    )
    .join("");
  const policyChecks = (c.policy_checks || []).map((check) => {
    const ref = check.evidence_refs?.[0];
    const pages = ref?.policy_pages || (ref?.page ? [ref.page] : []);
    const sourceLink = ref?.source_url?.startsWith("https://")
      ? ` · <a href="${esc(ref.source_url)}" target="_blank" rel="noopener noreferrer">${check.kind === "policy_version_resolution" ? "official policy source identity" : `official policy wording §${esc(ref.clause)}${pages.length ? ` (PDF p. ${esc(pages.join("–"))})` : ""}`}</a>`
      : "";
    const scheduleRef = ref?.document_id
      ? ` · schedule source ${esc(ref.document_id.slice(0, 8))}`
      : "";
    return `<div class="finding-card"><h3>Policy check · ${esc(check.status || check.action)}</h3><p>${esc(check.summary)}<br><span>${esc(check.rule_id)}${sourceLink}${scheduleRef}</span></p></div>`;
  }).join("");
  $("#findings-box").innerHTML = `${findings}${policyChecks ? `<section aria-label="Preliminary policy checks"><h3>Preliminary policy checks</h3><p>These compare claimant-confirmed details with a versioned policy profile. They do not decide coverage or eligibility.</p>${policyChecks}</section>` : ""}`;
  $("#approve-check").checked = false;
  $("#approve-btn").disabled = !$("#approve-check").checked || c.status !== "READY_FOR_REVIEW";
  $("#export-links").classList.toggle(
    "hidden",
    !["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status),
  );
  if (["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status)) showExports();
}
function renderInsuranceIntelligence(c) {
  const root = $("#insurance-intelligence");
  if (!root) return;
  const checks = c.policy_checks || [];
  const resolution = checks.find((x) => x.kind === "policy_version_resolution")?.resolution || null;
  const profile = resolution?.selected_profile || checks.map((x) => x.profile || x.policy_profile).find(Boolean) || null;
  const workflows = c.workflow_preview?.expense_mappings || [];
  const confirmedUin = c.confirmed?.uin || "Not confirmed";
  const identity = resolution?.identity_status || profile?.identity_status || profile?.resolution_status || (checks.some((x) => x.status === "hold") ? "needs confirmation" : checks.length ? "reviewed checks only" : "not assessed");
  const amount = String(c.confirmed?.total_bill_rupees || "").trim();
  const displayAmount = /^\d+(?:\.\d{1,2})?$/.test(amount) ? `₹${amount}` : "Not confirmed";
  const ruleChecks = checks.filter((x) => x.kind !== "policy_version_resolution");
  const supported = ruleChecks.filter((x) => x.status === "supported").length;
  const unknowns = resolution?.unknown_rule_categories || profile?.unsupported_conditions || profile?.unknown_conditions || [
    "Coverage, waiting periods, room limits, co-pay, deductibles, sublimits, exclusions and remaining benefits are not assessed without applicable schedule and endorsement evidence.",
  ];
  const unknownList = Array.isArray(unknowns) ? unknowns : [unknowns];
  const expenseSummary = workflows.length
    ? `${workflows.length} expense line suggestion${workflows.length === 1 ? "" : "s"}; claimant confirmation required.`
    : "No bill line items have been normalized yet. Add readable bill text or use consented SIE extraction.";
  const reference = profile?.source_url || checks.flatMap((x) => x.evidence_refs || []).map((x) => x.source_url).find((x) => typeof x === "string" && x.startsWith("https://"));
  const link = reference ? `<a href="${esc(reference)}" target="_blank" rel="noopener noreferrer">Open official policy source</a>` : "No policy wording source selected.";
  const version = profile?.version || profile?.policy_version || checks.find((x) => x.policy_version)?.policy_version || "Not resolved";
  const effectiveDates = profile?.effective_from ? ` · effective from ${profile.effective_from}${profile.effective_to ? ` through ${profile.effective_to}` : ""}` : "";
  const hash = profile?.source_sha256 || checks.flatMap((x) => x.evidence_refs || []).map((x) => x.source_sha256).find(Boolean);
  const assessments = c.workflow_preview?.expense_assessments || [];
  const expenseDetails = workflows.map((item, index) => {
    const assessment = assessments[index];
    const status = assessment?.assessment || "REQUIRES_PROFESSIONAL_REVIEW";
    return `<li><strong>${esc(item.source_phrase)}</strong> → ${esc(item.normalized_label || "category needs confirmation")} · ${esc(item.match_method || "unknown method")}<br><small>${esc(status)} · ${esc(assessment?.next_action || item.reason || "Confirm with the original bill; coverage not assessed.")}</small></li>`;
  }).join("");
  const ledger = c.financial_ledger || null;
  const ledgerText = ledger
    ? `<details open><summary>Confirmed bill-line arithmetic · ${esc(ledger.line_item_reconciliation)}</summary><p>${esc(ledger.entries?.length || 0)} claimant-confirmed lines; arithmetic bill-line sum: ${ledger.confirmed_line_item_sum_paise == null ? "unknown" : "₹" + esc((BigInt(ledger.confirmed_line_item_sum_paise) / 100n).toString()) + "." + esc((BigInt(ledger.confirmed_line_item_sum_paise) % 100n).toString().padStart(2, "0"))}.</p><p>Prior reimbursement balance is arithmetic only, not remaining insurance coverage or a payable amount.</p><p>Estimated reimbursement: not calculated · ${esc(ledger.issues?.length || 0)} review condition(s).</p></details>`
    : "";
  const waiting = c.waiting_period_screen || null;
  const waitingHtml = waiting ? `<details><summary>Legacy initial waiting-period screen · ${esc(waiting.assessment)}</summary><p>${esc(waiting.reason)}</p><p>Calendar window: ${esc(waiting.date_window)} · elapsed days: ${esc(waiting.elapsed_days ?? "unknown")}. This is not an exclusion determination.</p>${waiting.clause_reference?.source_url ? `<p><a href="${esc(waiting.clause_reference.source_url)}" target="_blank" rel="noopener noreferrer">Official HDFC ERGO Excl03 clause · printed page 30</a></p>` : ""}<ul>${(waiting.next_actions || []).map((action) => `<li>${esc(action)}</li>`).join("")}</ul></details>` : "";
  const finance = c.financial_rule_readiness || null;
  const financeHtml = finance ? `<details><summary>Policy financial-rule input contracts · ${esc(finance.rules?.length || 0)} source-bound topics</summary><p>${esc(finance.explanation)} Estimated payable: not calculated.</p>${(finance.rules || []).map((rule) => `<article><strong>${esc(rule.title)}</strong> · ${esc(rule.assessment)}<p>${esc(rule.scope)}</p><small><a href="${esc(rule.source_reference.source_url)}" target="_blank" rel="noopener noreferrer">${esc(rule.source_reference.clause)} · printed pages ${esc(rule.source_reference.printed_pages.join(", "))}</a></small><p>Missing or unverified: ${esc(rule.missing_or_unverified_facts.join(", ") || "none reported; professional review still required")}</p><small>${esc(rule.next_action)}</small></article>`).join("")}</details>` : "";
  const scenario = c.financial_scenario || null;
  const scenarioHtml = scenario && scenario.status === "ILLUSTRATIVE_ONLY_REQUIRES_QUALIFIED_REVIEW"
    ? `<details><summary>Assumption-only arithmetic · NOT a claim estimate</summary><p>${esc(scenario.explanation)}</p><ul>${(scenario.steps || []).map((step) => `<li>${esc(step.operation)} (assumed order ${esc(step.assumed_order)}): before ${esc(step.before_paise)} paise, adjustment ${esc(step.adjustment_paise)} paise, after ${esc(step.after_paise)} paise. Contract applicability has NOT been verified.</li>`).join("")}</ul><p>Illustrative remainder ${esc(scenario.illustrative_remaining_paise)} paise; NOT a coverage amount or payable estimate. Official reimbursement remains unknown.</p></details>`
    : "";
  const evidence = c.source_evidence_review || null;
  const sourceFacts = [...new Map((finance?.rules || []).flatMap((rule) => rule.required_facts || [])
    .filter((item) => !item.key.startsWith("review.") && !((item.source_kinds || [item.source_kind]).includes("qualified_review")))
    .map((item) => [item.key, item])).values()];
  const evidenceItems = evidence?.items || [];
  const evidenceHtml = evidence ? `<details><summary>Source-evidence review · ${esc(evidenceItems.length)} recorded facts</summary>
  <p>${esc(evidence.explanation || "No source-evidence review has been run.")}</p>
  <ul>${evidenceItems.map((item) => `<li><strong>${esc(item.fact_key)}</strong> = ${esc(item.value)} · ${esc(item.status)} · ${esc(item.source_text_origin)} · uploaded source ${esc(item.source_document_id)}. <small>Exact text match does not authenticate the file or prove insurance applicability.</small></li>`).join("")}</ul>
  ${!c.approved_at && evidence.status !== "POLICY_IDENTITY_HOLD" && sourceFacts.length ? `
  <form id="evidence-entry-form"><strong>Record a claimant-checked excerpt</strong>
  <p><label>Input contract <select name="fact_key" required>${sourceFacts.map((item) => `<option value="${esc(item.key)}">${esc(item.key)}</option>`).join("")}</select></label></p>
  <p><label>Uploaded source <select name="source_document_id" required>${(c.documents || []).map((doc) => `<option value="${esc(doc.id)}">${esc(doc.kind)} · ${esc(doc.name || doc.id)}</option>`).join("")}</select></label></p>
  <p><label>Value exactly appearing in source <input name="value" maxlength="160" required></label></p>
  <p><label>Exact supporting quotation <textarea name="source_quote" maxlength="600" required></textarea></label></p>
  <p><label><input type="checkbox" name="claimant_acknowledged" required> I checked this text against the uploaded document. This is not insurer validation.</label></p>
  <button type="submit">Record for human crosscheck</button></form>
  ${evidenceItems.some((item) => item.status === "AWAITING_HUMAN_CROSSCHECK") ? `
  <form id="evidence-crosscheck-form"><strong>Human source crosscheck — self-declared only</strong>
  <p><label>Pending record <select name="record_id">${evidenceItems.filter((item) => item.status === "AWAITING_HUMAN_CROSSCHECK").map((item) => `<option value="${esc(item.record_id)}">${esc(item.fact_key)} · ${esc(item.value)}</option>`).join("")}</select></label></p>
  <p><label>Your role <select name="reviewer_role"><option value="claimant">Claimant</option><option value="advisor">Advisor</option><option value="other">Other</option></select></label></p>
  <p><label>Source check <select name="decision"><option value="matches_source">Quote matches uploaded text</option><option value="disputed">Disputed — needs correction</option></select></label></p>
  <p><label>Crosscheck note <textarea name="reviewer_note" minlength="8" maxlength="500" required></textarea></label></p>
  <button type="submit">Record source crosscheck</button><p>Role and credentials are not independently verified. Qualified insurance review is still required.</p></form>` : ""}` : "<p>Evidence entry is unavailable until the exact eligible policy schedule is resolved, or the case is unlocked.</p>"}
  <p>Qualified insurance sign-off: not established. Payable amount: not calculated.</p></details>` : "";
  const clauseCandidates = c.workflow_preview?.policy_clause_candidates || [];
  const clauseDetails = clauseCandidates.map((item) => {
    const ref = item.evidence_refs?.[0];
    const clauseUrl = ref?.source_url?.startsWith("https://") ? `<a href="${esc(ref.source_url)}" target="_blank" rel="noopener noreferrer">${esc(item.rule_id)} · pages ${esc((ref.policy_pages || [ref.page]).join("–"))}</a>` : esc(item.rule_id);
    return `<li>${clauseUrl} · candidate only · raw score ${esc(item.score ?? "unavailable")}</li>`;
  }).join("");
  root.innerHTML = `<h3>Insurance intelligence · human review required</h3><p>Policy version: <strong>${esc(version)}</strong>${esc(effectiveDates)} · UIN: <strong>${esc(profile?.uin || confirmedUin)}</strong> · identity: ${esc(identity)}</p><div class="intel-metrics"><div class="intel-metric"><strong>${esc(displayAmount)}</strong><span>claimant-confirmed bill total</span></div><div class="intel-metric"><strong>${supported}/${ruleChecks.length}</strong><span>supported policy checks</span></div><div class="intel-metric"><strong>${workflows.length}</strong><span>expense suggestions</span></div></div><p>${expenseSummary}</p><p>${link}${hash ? ` · source SHA-256 ${esc(hash)}` : ""}</p>${expenseDetails ? `<details open><summary>Expense line suggestions</summary><ul>${expenseDetails}</ul></details>` : ""}${ledgerText}${waitingHtml}${financeHtml}${evidenceHtml}${scenarioHtml}${clauseDetails ? `<details><summary>Policy clause candidates (SIE)</summary><ul>${clauseDetails}</ul><p>Identity-filtered retrieval is for discovery only; applicability is not inferred.</p></details>` : ""}<details><summary>What remains unknown</summary><ul>${unknownList.map((x) => `<li>${esc(typeof x === "string" ? x : x.label || x.condition || JSON.stringify(x))}</li>`).join("")}</ul><p>A wording-level rule or category match does not establish coverage. No payable amount is calculated from unverified limits or balances.</p></details>`;
  const entryForm = $("#evidence-entry-form", root);
  entryForm?.addEventListener("submit", async (evt) => {
    evt.preventDefault();
    const data = new FormData(entryForm);
    const document = (c.documents || []).find((doc) => doc.id === data.get("source_document_id"));
    try {
      await api(`/claims/${c.id}/source-evidence`, {
        method: "POST",
        body: JSON.stringify({
          fact_key: data.get("fact_key"),
          value: data.get("value"),
          source_quote: data.get("source_quote"),
          source_document_id: document?.id,
          source_sha256: document?.sha256,
          claimant_acknowledged: data.get("claimant_acknowledged") === "on",
        }),
      });
      state.claim = await api(`/claims/${c.id}`);
      renderCase();
      toast("Quoted text recorded for human crosscheck, not insurance validation.");
    } catch (err) { toast(err.message, true); }
  });
  const checkForm = $("#evidence-crosscheck-form", root);
  checkForm?.addEventListener("submit", async (evt) => {
    evt.preventDefault();
    const data = new FormData(checkForm);
    const selected = evidenceItems.find((item) => item.record_id === data.get("record_id"));
    try {
      await api(`/claims/${c.id}/source-evidence-review`, {
        method: "POST",
        body: JSON.stringify({
          fact_key: selected?.fact_key,
          record_id: selected?.record_id,
          decision: data.get("decision"),
          reviewer_role: data.get("reviewer_role"),
          reviewer_note: data.get("reviewer_note"),
        }),
      });
      state.claim = await api(`/claims/${c.id}`);
      renderCase();
      toast("Human source crosscheck recorded; professional review remains required.");
    } catch (err) { toast(err.message, true); }
  });
}
function answerClaimQuestion(question, c) {
  const q = String(question || "").normalize("NFKC").toLocaleLowerCase("en-IN");
  const hi = /[\u0900-\u097f]|mera|meri|kyun|kyon|kitna|kaunsa|kya/.test(q) || c.locale === "hi";
  const amount = String(c.confirmed?.total_bill_rupees || "").trim();
  if (/kitna|claim amount|how much|payable|claim ban/.test(q)) {
    return hi
      ? `Aapka confirmed bill total ${/^\d+(?:\.\d{1,2})?$/.test(amount) ? `₹${amount}` : "abhi confirm nahi hai"}. Isse payable claim nahi maana ja sakta; verified policy limits aur settlement history ke bina amount calculate nahi hota. Insurer final decision karta hai.`
      : `The confirmed bill total is ${/^\d+(?:\.\d{1,2})?$/.test(amount) ? `₹${amount}` : "not available"}. That is not a payable estimate. Verified policy limits and settlement history are missing, so no claim amount is calculated; the insurer decides.`;
  }
  if (/missing|document|paper|kaunsa|कौन|दस्तावेज|कागज/.test(q)) {
    const missing = (c.questions || []).map((item) => item.question).filter(Boolean);
    return missing.length ? (hi ? `Abhi in baaton ki pushti chahiye: ${missing.join(" ")}` : `These items still need confirmation: ${missing.join(" ")}`)
      : (hi ? "Abhi koi missing item record nahi hai. Original documents ko phir bhi check karein." : "No missing item is recorded. Please still check the original documents.");
  }
  if (/room|rent|कमरा|किराया/.test(q)) {
    return hi
      ? "Is policy version ke liye room-rent limit ka rule yahan reviewed nahi hai. Current schedule, endorsements aur exact room category verify karayein; koi limit assume nahi ki gayi."
      : "A room-rent limit has not been reviewed for this policy version here. Verify the current schedule, endorsements and exact room category; no limit is assumed.";
  }
  if (/deduction|settlement|कटौती|काटा|kyun|why/.test(q)) {
    const audit = c.reconciliation;
    if (!audit) return hi ? "Settlement statement abhi compare nahi hua. Amounts aur source documents add karke human review karein." : "The settlement has not been compared yet. Add the amounts and source documents for review.";
    const paise = String(audit.unexplained_paise ?? audit.difference_paise ?? "0");
    const money = /^-?\d+$/.test(paise) ? `₹${paise.slice(0, -2) || "0"}.${paise.slice(-2).padStart(2, "0")}` : "an amount";
    return hi ? `${money} ka arithmetic difference ${audit.status === "reconciled" ? "documented adjustment se match karta hai" : "abhi unexplained hai"}. Isse policy ke hisaab se valid ya invalid nahi kaha gaya; itemized reason maangein.` : `The arithmetic difference is ${money} and ${audit.status === "reconciled" ? "matches a documented adjustment" : "remains unexplained"}. This does not establish whether the deduction follows the policy; request an itemized reason.`;
  }
  if (/expense|item|खर्च|बिल/.test(q)) {
    const items = c.workflow_preview?.expense_mappings || [];
    if (items.length) return items.map((item) => `${item.source_phrase}: ${item.normalized_label || "category needs confirmation"}. ${item.reason || "Terminology only; coverage not assessed."}`).join(" ");
  }
  return hi
    ? "Is sawaal ka jawab confirmed claim records ya reviewed rule mein nahi mila. Relevant document add karein ya advisor/insurer se confirm karein."
    : "The confirmed claim records and reviewed rules do not answer that question. Add the relevant document or ask an advisor or insurer to confirm.";
}
async function reconcileSettlement() {
  if (!state.claim) return;
  const button = $("#settlement-check");
  button.disabled = true;
  try {
    state.claim.reconciliation = await api(`/claims/${state.claim.id}/reconcile`, {
      method: "POST",
      body: JSON.stringify({ bill_total_rupees: $("#settlement-bill").value, reimbursed_rupees: $("#settlement-paid").value, bill_source_document_id: $("#settlement-bill-source").value, settlement_source_document_id: $("#settlement-paid-source").value }),
    });
    renderCase();
  } catch (e) { toast(e.message, true); }
  finally { button.disabled = false; }
}
function collectFields() {
  const data = { intake_text: $("#story-input").value.trim() };
  $$("[data-field]").forEach(
    (el) => (data[el.dataset.field] = el.value.trim()),
  );
  return data;
}
async function saveFields() {
  if (!state.claim) throw Error("Start a claim first.");
  state.claim = await api(`/claims/${state.claim.id}/answers`, {
    method: "POST",
    body: JSON.stringify(collectFields()),
  });
}
async function saveStory() {
  try {
    await saveFields();
    toast("Your story is saved. Add the documents you have.");
    renderCase();
    await refreshClaims();
  } catch (e) {
    toast(e.message, true);
  }
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(Error("Could not read that file."));
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.readAsDataURL(file);
  });
}
async function uploadFiles(files) {
  for (const file of files) {
    if (file.size > 20 * 1024 * 1024) {
      toast(`${file.name} is over 20 MB. Choose a smaller file.`, true);
      continue;
    }
    try {
      const data = await fileToBase64(file);
      const doc = await api(`/claims/${state.claim.id}/documents`, {
        method: "POST",
        body: JSON.stringify({
          name: file.name,
          mime_type: file.type || guessMime(file.name),
          kind: state.pendingKind,
          data_base64: data,
        }),
      });
      state.claim.documents.push(doc);
      toast(`${file.name} added.`);
    } catch (e) {
      toast(e.message, true);
    }
  }
  renderCase();
  await refreshClaims();
}
function guessMime(name) {
  const ext = name.split(".").pop().toLowerCase();
  return (
    {
      pdf: "application/pdf",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      txt: "text/plain",
      webm: "audio/webm",
      wav: "audio/wav",
      mp3: "audio/mpeg",
      m4a: "audio/mp4",
    }[ext] || "application/octet-stream"
  );
}
async function processClaim() {
  try {
    await saveFields();
    state.claim = await api(`/claims/${state.claim.id}/process`, {
      method: "POST",
      body: JSON.stringify({ processing_consent: state.sieStatus.configured && $("#sie-consent").checked }),
    });
    renderCase();
    await refreshClaims();
    $("#review-panel").scrollIntoView({ behavior: "smooth", block: "center" });
    speakSummary();
  } catch (e) {
    toast(e.message, true);
  }
}
async function speakSummary() {
  if (!("speechSynthesis" in window) || !state.claim) return;
  const c = state.claim;
  let text;
  if (c.locale === "hi")
    text =
      c.status === "READY_FOR_REVIEW"
        ? "आपके दस्तावेज़ तैयार हैं। कृपया समीक्षा करें। यह बीमा कवरेज का निर्णय नहीं है।"
        : "कुछ जानकारी या दस्तावेज़ बाकी हैं। कृपया सूची देखें।";
  else
    text =
      c.status === "READY_FOR_REVIEW"
        ? "Your documents are ready for your review. This is not a coverage decision."
        : "Some information or documents are still needed. Please check the list.";
  if (state.sieStatus.configured) {
    if (!$("#sie-consent").checked) {
      toast("Check SIE consent before requesting a guarded spoken summary.");
      return;
    }
    try {
      const guard = await api(`/claims/${c.id}/sie-guard`, {
        method: "POST",
        body: JSON.stringify({ text, processing_consent: true }),
      });
      if (!guard.allowed || !guard.message) {
        toast("The spoken summary is held for human review.", true);
        return;
      }
      text = guard.message;
    } catch (e) {
      toast(`Summary held: ${e.message}`, true);
      return;
    }
  }
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = c.locale === "hi" ? "hi-IN" : "en-IN";
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}
function startRecording() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!window.MediaRecorder) {
    toast(
      "This browser cannot record audio. You can type your story instead.",
      true,
    );
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    toast(
      "This browser cannot access a microphone. You can type your story instead.",
      true,
    );
    return;
  }
  navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      state.chunks = [];
      const mime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      state.recorder = new MediaRecorder(
        stream,
        mime ? { mimeType: mime } : {},
      );
      state.recorder.ondataavailable = (e) => {
        if (e.data.size) state.chunks.push(e.data);
      };
      state.recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(state.chunks, {
          type: state.recorder.mimeType || "audio/webm",
        });
        if (blob.size) {
          const ext = blob.type.includes("mp4")
            ? "m4a"
            : blob.type.includes("wav")
              ? "wav"
              : "webm";
          const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
            type: blob.type,
          });
          state.pendingKind = "other";
          await uploadFiles([file]);
        }
      };
      state.recorder.start();
      $("#record-btn").classList.add("recording");
      $("#record-label").textContent = "Recording…";
      $("#recording-state").classList.remove("hidden");
      state.startedAt = Date.now();
      state.timer = setInterval(() => {
        $("#record-timer").textContent = new Date(Date.now() - state.startedAt)
          .toISOString()
          .slice(14, 19);
      }, 250);
      if (Speech && $("#speech-consent").checked) {
        state.recognition = new Speech();
        state.recognition.lang = localeSpeechCode();
        state.recognition.continuous = true;
        state.recognition.interimResults = true;
        state.recognition.onresult = (e) => {
          let transcript = "";
          for (let i = e.resultIndex; i < e.results.length; i++)
            transcript += e.results[i][0].transcript;
          const field = $("#story-input");
          if (e.results[e.results.length - 1].isFinal)
            field.value = (field.value + " " + transcript).trim();
        };
        state.recognition.onerror = () =>
          toast(
            "Live transcription stopped. Your audio is still recorded; type or check the transcript.",
            true,
          );
        try {
          state.recognition.start();
        } catch {}
      } else if (Speech) {
        toast(
          "Recording saved locally. Check the consent box for live browser transcription, or type your story.",
        );
      } else {
        toast(
          "This browser cannot transcribe live. Your recording is saved; type your story instead.",
        );
      }
    })
    .catch(() =>
      toast(
        "Microphone access was unavailable. You can type your story instead.",
        true,
      ),
    );
}
function stopRecording() {
  if (state.recognition) {
    try {
      state.recognition.stop();
    } catch {}
  }
  if (state.recorder && state.recorder.state !== "inactive")
    state.recorder.stop();
  clearInterval(state.timer);
  $("#record-btn").classList.remove("recording");
  $("#record-label").textContent = "Tap to speak";
  $("#recording-state").classList.add("hidden");
}
function dataDownload(name, type, text) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function packageJSON() {
  const c = state.claim;
  return {
    schema_version: "1.0",
    claim_id: c.id,
    status: c.status,
    locale: c.locale,
    created_at: c.created_at,
    approved_at: c.approved_at,
    patient_confirmed_fields: c.confirmed,
    documents: c.documents.map(
      ({ id, name, mime_type, kind, size_bytes, sha256, created_at }) => ({
        id,
        name,
        mime_type,
        kind,
        size_bytes,
        sha256,
        created_at,
      }),
    ),
    findings: c.findings,
    policy_checks: c.policy_checks || [],
    questions: c.questions,
    disclaimer:
      "Preparation support only. No insurer decision or guarantee. External submission was not performed.",
    audit: c.audit,
  };
}
function evidenceMarkdown() {
  const c = state.claim;
  const policy = (c.policy_checks || []).map((r) => {
    const ref = r.evidence_refs?.[0];
    return `- ${r.rule_id} (${r.status}): ${r.summary}${ref?.source_url ? ` Source: ${ref.source_url} (${ref.clause}, policy PDF p. ${(ref.policy_pages || [ref.page]).join("–")}; SHA-256 ${ref.source_sha256}).` : ""}${ref?.document_id ? ` Uploaded schedule source ID: ${ref.document_id}.` : ""}`;
  }).join("\n") || "- No reviewed policy checks for this case.";
  return `# ClaimSathi supporting-document index\n\nClaim: ${c.id}\nStatus: ${c.status}\nPrepared: ${new Date().toISOString()}\n\n## Documents\n${c.documents.map((d) => `- ${d.name} — ${d.kind.replaceAll("_", " ")}; SHA-256 ${d.sha256}; source ID ${d.id}. Review page references on the original document.`).join("\n") || "- No documents attached."}\n\n## Findings\n${c.findings.map((f) => `- ${f.summary}`).join("\n") || "- No findings."}\n\n## Preliminary policy checks\n${policy}\n\nThese checks compare claimant-confirmed details against a versioned policy profile. They do not determine coverage, eligibility, or claim outcome.\n\n## Missing / clarification\n${c.questions.map((q) => `- ${q.question}`).join("\n") || "- None recorded."}\n\nThis is not an insurer-approved claim decision. Confirm all facts and policy terms before submission. No signature or professional certification was generated.`;
}
function printableHTML() {
  const c = state.claim;
  const field = (label, val) =>
    `<tr><th>${esc(label)}</th><td>${esc(val || "Not provided")}</td></tr>`;
  const policyChecks = (c.policy_checks || []).map((r) => {
    const ref = r.evidence_refs?.[0];
    const source = ref?.source_url ? ` <a href="${esc(ref.source_url)}">Official policy wording, ${esc(ref.clause)}, PDF p. ${esc((ref.policy_pages || [ref.page]).join("–"))}.</a>` : "";
    return `<li><b>${esc(r.rule_id)} (${esc(r.status)}):</b> ${esc(r.summary)}${source}</li>`;
  }).join("") || "<li>No reviewed policy checks for this case.</li>";
  return `<!doctype html><html><head><meta charset="utf-8"><title>ClaimSathi claim preparation sheet</title><style>body{font:14px Arial,sans-serif;max-width:760px;margin:35px auto;color:#17312e}h1{font-size:22px}p{line-height:1.5}table{border-collapse:collapse;width:100%;margin:20px 0}td,th{border:1px solid #ccd8d2;padding:9px;text-align:left}th{width:35%;background:#f2f6f4}.note{background:#f2f6f4;padding:12px}@media print{button{display:none}}</style></head><body><h1>Health reimbursement claim — preparation sheet</h1><p>Claim reference: ${c.id}</p><p class="note"><b>Not an insurer decision:</b> This sheet is prepared for your review. Check your insurer's current form and policy. ClaimSathi has not submitted this claim and does not guarantee reimbursement.</p><table>${field("Patient name", c.confirmed.patient_name)}${field("Insured member", c.confirmed.insured_person_name)}${field("Policy number", c.confirmed.policy_number)}${field("Policy UIN", c.confirmed.uin)}${field("Policy start", c.confirmed.policy_start_date)}${field("Policy end", c.confirmed.policy_end_date)}${field("Hospital", c.confirmed.hospital)}${field("Admission date", c.confirmed.admission_date)}${field("Discharge date", c.confirmed.discharge_date)}${field("Final bill total (₹)", c.confirmed.total_bill_rupees)}${field("Amount paid (₹)", c.confirmed.paid_rupees)}</table><h2>Preliminary policy checks</h2><p>These claimant-confirmed date and name comparisons do not decide coverage, eligibility or claim outcome.</p><ul>${policyChecks}</ul><h2>Documents attached</h2><ul>${c.documents.map((d) => `<li>${esc(d.name)} — ${esc(d.kind.replaceAll("_", " "))}</li>`).join("")}</ul><h2>Review notes</h2><ul>${c.findings.map((f) => `<li>${esc(f.summary)}</li>`).join("")}${c.questions.map((q) => `<li>Follow up: ${esc(q.question)}</li>`).join("")}</ul><p>Claimant signature: ____________________ &nbsp; Date: ______________</p><p>Hospital / medical certification fields have not been completed. This document is a preparation sheet and does not replace the insurer's official claim form.</p><button onclick="window.print()">Print / Save as PDF</button></body></html>`;
}
function submissionInstructions() {
  const c = state.claim;
  const isHdfcLegacy = c?.confirmed?.uin?.toUpperCase() === HDFC_LEGACY_FORM_UIN;
  const insurer = isHdfcLegacy ? "HDFC ERGO" : "your insurer shown on the policy schedule";
  const links = isHdfcLegacy
    ? `\n- Current reimbursement process: https://www.hdfcergo.com/claim/register-health-insurance-claim/reimbursement\n- Document checklist: https://www.hdfcergo.com/claim/register-health-insurance-claim/document-check-list\n- Version-matched legacy form: ${HDFC_FORM_URL}`
    : "\n- Use the official website or contact details printed on the latest policy schedule to find the current reimbursement process and form.";
  return `# ClaimSathi manual submission checklist\n\nClaim reference: ${c.id}\nPolicy UIN entered: ${c.confirmed?.uin || "unknown"}\n\nThis is a preparation guide only. ClaimSathi has not sent this package to an insurer, hospital, TPA or government portal. The insurer or authorized TPA decides the claim.\n\n## Before sending\n\n1. Compare every claimant-entered value with the original policy schedule, bills, receipts and discharge record. Correct errors and leave unknown facts blank until verified.\n2. Complete claimant-only fields and sign the insurer's form yourself. Ask the hospital to complete its own certification sections. ClaimSathi does not create signatures or medical certifications.\n3. Check the latest form version, filing method, document list and submission deadline with ${insurer}.${links}\n4. Include the original evidence and copies required by ${insurer}; retain a complete copy of the package.\n5. Submit only through an official channel you select, and keep the dated acknowledgement or reference number.\n\n## Review limits\n\nThe two current HDFC ERGO checks compare claimant-confirmed names and dates against a selected legacy policy profile. They do not confirm premium status, medical necessity, waiting periods, exclusions, limits, co-payment, deductibles, eligibility or reimbursement. Ask the insurer or a qualified advisor to review unresolved questions. No guarantee of payment is made.\n`;
}
function showExports() {
  const box = $("#export-links");
  const matchedSource = state.claim?.documents?.some((doc) => doc.kind === "claim_form" && doc.sha256 === HDFC_FORM_SHA256);
  const insurerForm = state.claim?.confirmed?.uin?.toUpperCase() === HDFC_LEGACY_FORM_UIN
    ? matchedSource
      ? `<a href="#" id="download-insurer-form">↓ HDFC ERGO official form draft · ${HDFC_LEGACY_FORM_UIN}</a><p class="form-draft-note">Created from the official PDF you attached. This form requires English block letters; unrepresentable values stay blank. Complete blank fields and required hospital sections and sign it yourself. Nothing is submitted by ClaimSathi.</p>`
      : `<p class="form-draft-note">The official form was not attached before approval. ClaimSathi does not bundle this insurer PDF. For a new claim, download the <a href="${HDFC_FORM_URL}" target="_blank" rel="noopener noreferrer">official HDFC ERGO form</a>, attach it as “Claim form” before approval, and use the source-matched legacy UIN ${HDFC_LEGACY_FORM_UIN}. No form was submitted.</p>`
    : '<p class="form-draft-note">No reviewed insurer form profile is available for this policy UIN. Use the generic preparation sheet and confirm the correct form with your insurer.</p>';
  box.innerHTML = `<a href="#" id="download-json">↓ Claim JSON</a><a href="#" id="download-index">↓ Evidence index</a><a href="#" id="download-form">↓ Printable preparation sheet</a><a href="#" id="download-submission-guide">↓ Manual submission checklist</a>${insurerForm}<span class="subhead">No insurer submission was made.</span>`;
  $("#download-json").onclick = (e) => {
    e.preventDefault();
    dataDownload(
      `claimsathi-${state.claim.id.slice(0, 8)}.json`,
      "application/json",
      JSON.stringify(packageJSON(), null, 2),
    );
  };
  $("#download-index").onclick = (e) => {
    e.preventDefault();
    dataDownload(
      "supporting-document-index.md",
      "text/markdown",
      evidenceMarkdown(),
    );
  };
  $("#download-submission-guide").onclick = (e) => {
    e.preventDefault();
    dataDownload("claimsathi-manual-submission-checklist.md", "text/markdown", submissionInstructions());
  };
  $("#download-form").onclick = (e) => {
    e.preventDefault();
    dataDownload("claim-preparation-sheet.html", "text/html", printableHTML());
  };
  const insurerLink = $("#download-insurer-form");
  if (insurerLink) insurerLink.onclick = downloadInsurerForm;
}
async function downloadInsurerForm(event) {
  event.preventDefault();
  const response = await fetch(`/api/claims/${state.claim.id}/insurer-form`);
  if (!response.ok) {
    let result = {};
    try { result = await response.json(); } catch {}
    toast(result?.error?.message || "The insurer form could not be prepared.", true);
    return;
  }
  const blob = await response.blob();
  const unfilledKeys = response.headers.get("x-unfilled-field-keys");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `claimsathi-hdfc-ergo-${state.claim.id.slice(0, 8)}-draft.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  state.claim = await api(`/claims/${state.claim.id}`);
  toast(unfilledKeys
    ? `Draft downloaded. Enter these values in English on the form: ${unfilledKeys.replaceAll("_", " ")}.`
    : "Draft form downloaded. Review every field and complete required signatures.");
}
async function approve() {
  if (!$("#approve-check").checked) return;
  try {
    await api(`/claims/${state.claim.id}/approval`, {
      method: "POST",
      body: JSON.stringify({ confirmed: true }),
    });
    state.claim = await api(`/claims/${state.claim.id}/package`);
    renderCase();
    await refreshClaims();
    toast("Your preparation package is ready to download.");
  } catch (e) {
    toast(e.message, true);
  }
}
function bind() {
  $("#start-claim").onclick = () => newClaim();
  $("#empty-start").onclick = () => newClaim();
  $("#sample-claim").onclick = sampleClaim;
  $("#empty-sample").onclick = sampleClaim;
  $("#back-home").onclick = () => {
    stopRecording();
    showScreen("home");
    refreshClaims();
  };
  $("#nav-home").onclick = () => {
    showScreen("home");
    refreshClaims();
  };
  $("#save-story").onclick = saveStory;
  $("#process-btn").onclick = processClaim;
  $("#settlement-check").onclick = reconcileSettlement;
  $("#sie-analyze").onclick = runSIEAnalysis;
  $("#sie-consent").onchange = renderSIEControls;
  $("#add-docs").onclick = () => {
    state.pendingKind = "other";
    $("#file-input").click();
  };
  $("#file-input").onchange = (e) => {
    if (e.target.files?.length) uploadFiles([...e.target.files]);
    e.target.value = "";
  };
  $("#record-btn").onclick = () =>
    state.recorder?.state === "recording" ? stopRecording() : startRecording();
  $("#stop-record").onclick = stopRecording;
  $("#approve-check").onchange = (e) =>
    ($("#approve-btn").disabled =
      !e.target.checked || state.claim?.status !== "READY_FOR_REVIEW");
  $("#approve-btn").onclick = approve;
  $("#claim-question-form").onsubmit = (event) => {
    event.preventDefault();
    $("#claim-answer").textContent = answerClaimQuestion($("#claim-question").value, state.claim || {});
  };
  $("#help-btn").onclick = () => $("#info-dialog").showModal();
  $("#trust-more").onclick = () => $("#info-dialog").showModal();
  $("#privacy-link").onclick = (e) => {
    e.preventDefault();
    $("#info-dialog").showModal();
  };
  $("#ask-help").onclick = () =>
    $(".documents-panel").scrollIntoView({ behavior: "smooth" });
  $("#language-select").onchange = () => {
    if (state.recognition) {
      try {
        state.recognition.stop();
      } catch {}
      state.recognition.lang = localeSpeechCode();
      try {
        state.recognition.start();
      } catch {}
    }
  };
  $("#story-input").addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") saveStory();
  });
}
async function init() {
  renderUploads();
  bind();
  await refreshClaims();
  try {
    const h = await fetch("/api/health").then((r) => r.json());
    if (h.mode !== "local-demo") toast("Unexpected runtime mode.");
  } catch {
    toast(
      "Local service is unavailable. Refresh after the server starts.",
      true,
    );
  }
  try {
    state.sieStatus = await api("/sie/status");
  } catch {
    state.sieStatus = { configured: false, ready: false };
  }
  renderSIEControls();
}
document.addEventListener("DOMContentLoaded", init);
