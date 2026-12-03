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
  authMode: "local-demo",
  csrfToken: null,
  consentCopyVersion: null,
  authRole: null,
  phase6LoadSeq: 0,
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
  const method=String(options.method||"GET").toUpperCase();
  const headers={ "content-type": "application/json", ...(options.headers || {}) };
  if(state.authMode==="oidc"&&!(["GET","HEAD","OPTIONS"].includes(method))) headers["x-csrf-token"]=state.csrfToken||"";
  const r = await fetch(`/api${path}`, { credentials:"same-origin", ...options, method, headers });
  let data;
  try {
    data = await r.json();
  } catch {
    throw Error("The local app returned an unreadable response.");
  }
  if (r.status===401&&state.authMode==="oidc") { window.location.assign("/auth/login"); throw Error("Sign-in required."); }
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
  resetVoiceConversation();
  state.claim = await api("/claims", {
    method: "POST",
    body: JSON.stringify({ locale, intake_text: intake }),
  });
  $("#story-input").value = intake;
  showScreen("case");
  renderCase();
  if (!intake) startVoiceConversation();
}
async function sampleClaim() {
  try {
    state.claim = await api("/demo", { method: "POST", body: "{}" });
    resetVoiceConversation();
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
    await syncPurposeConsent();
    resetVoiceConversation();
    $("#story-input").value = state.claim.intake_text || "";
    showScreen("case");
    renderCase();
  } catch (e) {
    toast(e.message, true);
  }
}
async function syncPurposeConsent() {
  if(state.authMode!=="oidc"||!state.claim)return;
  try {
    const value=await api(`/privacy/consent?claim_id=${encodeURIComponent(state.claim.id)}`);
    const latestFor=purpose=>(value.consents||[]).filter(x=>x.purpose===purpose).at(-1);
    const sie=latestFor("third_party_document_processing"),prep=latestFor("claim_preparation");
    $("#sie-consent").checked=Boolean(sie?.consented&&sie.copy_version===state.consentCopyVersion);
    $("#claim-prep-consent").checked=Boolean(prep?.consented&&prep.copy_version===state.consentCopyVersion);
    renderSIEControls();
  } catch { $("#sie-consent").checked=false; }
}
function renderUploads() {
  const grid = $("#upload-grid");
  grid.innerHTML = kinds
    .map(
      ([kind, icon, title, sub]) =>
        `<button class="upload-tile" type="button" data-kind="${kind}" aria-label="${title}: ${sub}"><span class="upload-icon" aria-hidden="true">${icon}</span><span><strong>${title}</strong><span>${sub}</span></span></button>`,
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
  box.innerHTML += docs.filter((d) => d.bill_review).map((d) => renderBillReview(d)).join("");
  $("#upload-grid").after(box);
}
function renderSieEvidence(doc) {
  const evidence = doc?.sie_evidence?.evidence;
  const isImage = /^image\/(?:png|jpeg)$/.test(doc?.mime_type || "");
  const counts = evidence?.redaction
    ? Object.entries(evidence.redaction.counts || {}).map(([k, v]) => k + "×" + v).join(", ")
    : "";
  const detail = evidence ? `
      ${evidence.classification ? `<p class="bill-review-meta">Kind check: model suggests <strong>${esc(evidence.classification.suggested_kind || "unknown")}</strong> (${esc(evidence.classification.confidence ?? "?")})${evidence.classification.declared_matches_suggestion === false ? " — differs from the declared kind; the declared kind is still what the review uses." : ""}</p>` : ""}
      ${evidence.privacy_screen ? `<p class="bill-review-meta">Local privacy screening: ${esc(evidence.privacy_screen.span_count)} potential identifier span(s). Downstream classification, translation and duplicate checks use a redacted working copy; model-based redaction still requires explicitly consented processing and may miss sensitive text.</p>` : ""}
      ${evidence.redaction ? `<p class="bill-review-meta">PII redaction: ${esc(evidence.redaction.span_count)} span(s) redacted for downstream use${counts ? ` (${esc(counts)})` : ""}. The stored bill text is unchanged.</p>` : ""}
      ${evidence.grounding ? `<p class="bill-review-meta">Field areas: ${esc(evidence.grounding.boxes.length)} candidate area(s)${isImage && evidence.grounding.boxes.length ? " — open the original image to see them outlined" : ""}. ${esc(evidence.grounding.note)}</p>` : ""}
      ${evidence.translation ? `<p class="bill-review-meta">Translation: ${esc(evidence.translation.status || "not requested")} · ${esc(evidence.translation.translated_count ?? 0)} line(s) translated. ${esc(evidence.translation.note)}</p>${(evidence.translation.lines || []).slice(0, 20).map((line) => `<p class="bill-review-meta"><q>${esc(line.original)}</q> → ${line.english ? esc(line.english) : esc(line.status)}</p>`).join("")}` : ""}
      ${evidence.duplicates?.pairs?.length ? `<p class="bill-review-meta" role="alert">Possible repeated charges (${esc(evidence.duplicates.pairs.length)}): ${esc(evidence.duplicates.pairs.map((pair) => pair.first_item_id + " ↔ " + pair.second_item_id + " (" + pair.similarity + ")").join("; "))}. ${esc(evidence.duplicates.note)}</p>` : ""}
  ` : "";
  return `<div class="sie-evidence" data-sie-evidence data-document-id="${esc(doc.id)}">
      <h4>SIE evidence pass</h4>
      <p class="bill-review-meta">Runs SIE redaction, document classification${isImage ? ", visual field detection" : ""}, optional translation and semantic duplicate checks. Every result is evidence for you; nothing is adopted, merged or confirmed.</p>
      <label class="bill-review-meta"><input type="checkbox" data-sie-enrich-translate> Also translate non-English lines (first call can take ~100 s)</label>
      <button class="secondary-btn small" type="button" data-privacy-screen-document="${esc(doc.id)}">Check identifiers locally (no credits)</button>
      <p data-privacy-screen-result class="bill-review-meta" role="status"></p>
      <button class="secondary-btn small" type="button" data-sie-enrich-document="${esc(doc.id)}">Run SIE evidence pass</button>
      ${evidence ? `<p class="bill-review-meta">Models: ${esc(Object.values(evidence.models || {}).filter(Boolean).join(", ") || "none")}${evidence.notes?.length ? " · " + esc(evidence.notes.join("; ")) : ""}</p>` : ""}
      ${detail}
    </div>`;
}
function drawGroundingBoxes(frame, doc) {
  const boxes = doc?.sie_evidence?.evidence?.grounding?.boxes;
  if (!Array.isArray(boxes) || !boxes.length) return 0;
  const stage = frame?.querySelector(".source-page-stage");
  if (!stage) return 0;
  const layer = document.createElement("div");
  layer.className = "source-candidate-layer";
  for (const box of boxes.slice(0, 12)) {
    const [left, top, right, bottom] = box.bbox_fraction || [];
    if (![left, top, right, bottom].every((n) => typeof n === "number")) continue;
    const el = document.createElement("div");
    el.className = "source-candidate-box";
    el.style.left = left * 100 + "%";
    el.style.top = top * 100 + "%";
    el.style.width = (right - left) * 100 + "%";
    el.style.height = (bottom - top) * 100 + "%";
    el.title = box.label + " — candidate area, score " + box.score;
    const tag = document.createElement("span");
    tag.className = "source-candidate-label";
    tag.textContent = box.label;
    el.append(tag);
    layer.append(el);
  }
  if (!layer.childElementCount) return 0;
  stage.append(layer);
  return layer.childElementCount;
}
function billReviewPrecondition(doc) {
  const review = doc?.bill_review;
  return {
    expected_review_revision: Number.isSafeInteger(review?.review_revision) ? review.review_revision : 0,
    expected_source_sha256: doc?.sha256 || null,
    expected_extraction_revision: review?.source_text_sha256 || null,
  };
}
async function openBillSource(viewer, doc, { page = 1, geometry = null, quote = "" } = {}) {
  const frame = $("[data-source-frame]", viewer);
  const note = $("[data-source-note]", viewer);
  if (!viewer || !frame || !state.claim || !window.claimsathiSource)
    return toast("Original source viewer is unavailable.", true);
  const pageInput = $("[data-source-page]", viewer);
  viewer._sourceSelection = { page, geometry, quote };
  if (pageInput) pageInput.value = String(page);
  const zoom = Number($("[data-source-zoom]", viewer)?.value || 100);
  if (note && quote) note.textContent = "Original extraction: " + quote.slice(0, 300);
  try {
    const outcome = await window.claimsathiSource.showSource({
      frame, note, doc, claimId: state.claim.id, page, zoom, geometry
    });
    if (note && quote) note.textContent += " Source quotation: " + quote.slice(0, 300);
    const drawn = drawGroundingBoxes(frame, doc);
    if (drawn && note) note.textContent += " " + drawn + " candidate field area(s) outlined (low-confidence, not verified).";
    if (!outcome.highlighted && geometry) toast("Coordinate mapping is not verified; check the original page manually.");
  } catch (e) {
    if (note) note.textContent = "Original source unavailable. Review is still required.";
    toast(e.message, true);
  }
}

function paiseText(paise) {
  if (paise == null || !/^-?\d+$/.test(String(paise))) return "not available";
  const n = BigInt(paise), sign = n < 0n ? "-" : "", abs = n < 0n ? -n : n;
  return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}
function billReviewStatus(review) {
  return ({
    CLAIMANT_REVIEW_REQUIRED: "Claimant review required",
    NO_STRUCTURED_ITEMS_REVIEW_REQUIRED: "No structured items found; review required",
    CLAIMANT_REVIEW_PENDING: "Some lines still need review",
    STATED_TOTAL_REVIEW_REQUIRED: "Bill total not found; review required",
    DISCREPANCY_HOLD: "Discrepancy hold — amounts do not reconcile",
    LINE_FIELDS_REVIEW_REQUIRED: "Line arithmetic or missing fields require review",
    SOURCE_REVIEW_REQUIRED: "Unresolved OCR source evidence requires review",
    RECONCILED_AFTER_CLAIMANT_REVIEW: "Lines and stated total reconcile after claimant review",
  })[review.status] || review.status;
}
function renderVisualBillCheck(doc,review) {
  if(!["image/png","image/jpeg"].includes(doc.mime_type))return "";
  const v=doc.visual_verification;
  const current=v&&v.source_sha256===doc.sha256&&v.ocr_text_sha256===review.source_text_sha256;
  let findings="<p>No visual check has been run. You may continue reviewing OCR without it.</p>";
  if(v&&!current)findings='<p role="alert">The previous visual check is stale because the source or OCR changed. Run a fresh check.</p>';
  if(current){
    const warnings=(v.warnings||[]);
    findings='<p><strong>Visual review: '+esc(v.status)+'</strong> · '+esc(v.model||"model unavailable")+' · '+esc(v.at||"")+'</p>'+
      '<p>OCR total ₹'+esc(paiseText(v.comparison?.ocr_total_paise))+
      ' · visually suggested total ₹'+esc(paiseText(v.comparison?.visual_suggested_total_paise))+
      ' · '+esc(v.comparison?.status||"unavailable")+'</p>'+
      (warnings.length?'<p role="alert">Review warnings: '+esc(warnings.join(", "))+
        '. Check the original image and rescan if cropped or unreadable.</p>':
        '<p>No visual warning detected. This is not proof the bill is correct.</p>')+
      '<p>Visual observations (unverified): '+esc(v.observations?.notes||"No usable structured observations")+'</p>'+
      '<p>Source SHA-256: '+esc(v.source_sha256)+'</p>'+
      (v.human_review?'<p>Claimant acknowledged checking the original at '+esc(v.human_review.at)+
         '. Values remain unverified.</p>':
       '<label><input type="checkbox" data-visual-original-checked> I inspected the original bill image and will correct/rescan any questionable fields.</label>'+
       '<button type="button" class="secondary-btn small" data-visual-bill-ack="'+esc(doc.id)+
         '">I checked the original image and noted these warnings</button>');
  }
  return '<section class="ocr-retry" aria-label="Visual bill verification" data-visual-bill-document="'+esc(doc.id)+'">'+
    '<h4>Visual bill verification · compare image with OCR</h4>'+
    '<p>Optional SIE visual check of image edges, legibility and visible final total. Confirm processing consent in Optional SIE Inference first. Model output is never applied to bill fields.</p>'+
    '<button type="button" class="secondary-btn small" data-visual-bill-run="'+esc(doc.id)+'">'+
      (current?'Run a new visual check (may use credits)':'Check image visually with SIE')+'</button>'+findings+'</section>';
}
function renderExpenseClassificationCheck(doc,item){
  const record=doc.expense_classifications?.[item.id];
  const current=record&&record.source_sha256===doc.sha256&&
    record.ocr_text_sha256===doc.bill_review?.source_text_sha256;
  const baseline=current?record.baseline:null;
  const outcome=current?
    '<p class="bill-review-meta"><strong>'+esc(record.status.replaceAll("_"," "))+'</strong> · '+
      esc(record.model||"unknown model")+'</p>'+
    '<p class="bill-review-meta">Existing alias baseline: '+esc(baseline?.category_id||"no exact alias")+
      ' · SIE top category: '+esc(record.model_candidate_category_id||"abstained")+
      (record.disagreement?' · <strong>Disagreement: manually inspect this row</strong>':'')+'</p>'+
    '<p class="bill-review-meta">Other candidate categories: '+esc(
      (record.model_candidates||[]).map(x=>x.label).join("; ")||"none")+
      '. Raw model scores are not calibrated probabilities.</p>'+
    '<p class="bill-review-meta">OCR/source bound: '+esc(record.source_sha256)+
      ' · '+esc(record.estimated_credits||"unknown")+
      ' estimated credits. No benefit, coverage or payable inference.</p>':
    record?'<p role="alert">Previous classification is stale after OCR or source changes. Run only against the current row.</p>':
    '<p>Classification not run. The existing terminology matcher and bill review remain available.</p>';
  return '<div class="ocr-retry" data-expense-classifier-row="'+esc(item.id)+'">'+
    '<h4>Smart expense classification · review-only</h4>'+
    '<p>Optional SIE second opinion on this extracted row description. Confirm processing consent in Optional SIE Inference. One hosted request may consume credits; classification never changes the item amount or confirms insurance coverage.</p>'+
    '<button type="button" class="secondary-btn small" data-sie-expense-classify="'+esc(doc.id)+
    '" data-sie-expense-item="'+esc(item.id)+'">'+
      (current?'Reuse classification / refresh review':'Classify this OCR row with SIE')+'</button>'+
      outcome+'</div>';
}
function renderBillReview(doc) {
  const review = doc.bill_review;
  const rec = review.reviewed_reconciliation || review.extraction_reconciliation || {};
  const itemizedSuggestions = doc.extraction?.ocr_json?.structured_proposal?.fields
    ?.line_items?.model_suggested_value;
  const spatialCandidates = doc.extraction?.ocr_json?.structured_proposal
    ?.spatial_word_candidates;
  const rows = review.items.map((item) => {
    const values = item.claimant_review?.values || item.extracted;
    return `<article class="bill-review-item" data-bill-item="${esc(item.id)}">
      <p class="bill-source">${item.source.source_reference_mode ? `<strong>Claimant-referenced original image page ${esc(item.source.page)}</strong> · ${esc(doc.name)} · page reference not independently verified` : `<strong>Source excerpt</strong> · OCR page ${esc(item.source.page)}${item.source.physical_page == null ? " (physical page unverified)" : ` · physical PDF page ${esc(item.source.physical_page)}`} · line ${esc(item.source.line)} · ${esc(doc.name)}`}<br><q>${esc(item.source.quote)}</q><small>SHA-256 ${esc(item.source.document_sha256)}${item.source.bbox ? ` · OCR bbox ${esc(item.source.bbox.join(", "))}` : ""}</small></p>
      <label>Line item description<input data-bill-description value="${esc(values.description)}" maxlength="300" ></label>
      <label>Quantity<input data-bill-quantity inputmode="decimal" value="${esc(values.quantity ?? "")}" ></label>
      <label>Unit price (₹)<input data-bill-unit-price inputmode="decimal" value="${esc(values.unit_price_paise == null ? "" : paiseText(values.unit_price_paise))}" ></label>
      <label>Discount (₹)<input data-bill-discount inputmode="decimal" value="${esc(values.discount_paise == null ? "" : paiseText(values.discount_paise))}" ></label>
      <label>Tax (₹)<input data-bill-tax inputmode="decimal" value="${esc(values.tax_paise == null ? "" : paiseText(values.tax_paise))}" ></label>
      <label>Line amount (₹)<input data-bill-total inputmode="decimal" value="${esc(values.reported_total_paise == null ? "" : paiseText(values.reported_total_paise))}" ></label>
      <p class="bill-review-meta">Extraction confidence: not calibrated · ${esc(item.review_status.replaceAll("_", " ").toLowerCase())}${item.extracted.calculated_total_paise != null ? ` · parsed arithmetic ₹${esc(paiseText(item.extracted.calculated_total_paise))}` : ""}</p>
      ${item.field_verification ? `<p class="bill-review-meta">Line arithmetic: ${esc(item.field_verification.arithmetic || "INSUFFICIENT_INFORMATION")} · description: ${esc(item.field_verification.description)} · amount: ${esc(item.field_verification.reported_total_paise)}. A matching calculation does not authenticate the bill.</p>` : ""}
      ${item.verification_errors?.length ? `<p class="bill-review-meta" role="alert">Checks needing review: ${esc(item.verification_errors.join(", "))}</p>` : ""}
      ${item.reviewed_line_verification ? `<p class="bill-review-meta">Claimant-reviewed arithmetic: ${esc(item.reviewed_line_verification.status)}${item.reviewed_line_verification.difference_paise != null ? ` · line difference ₹${esc(paiseText(item.reviewed_line_verification.difference_paise))}` : ""}</p>` : ""}
      ${item.claimant_review ? `<p class="bill-review-meta">Claimant ${esc(item.claimant_review.action === "add" ? "added from original image (unverified)" : item.claimant_review.action === "correct" ? "corrected" : "confirmed")} this line at ${esc(item.claimant_review.reviewed_at)}. Original OCR values remain preserved.</p>` : ""}
      ${item.field_status ? `<p class="bill-review-meta">Field status: amount ${esc(item.field_status.reported_total_paise)} · arithmetic ${esc(item.field_status.arithmetic)}. Only an explicit action below makes a field human-confirmed.</p>` : ""}
      ${item.claimant_review?.action === "reject" ? `<p class="bill-review-meta" role="alert">Marked as not present on the original bill. It is excluded from the reviewed sum; the extracted row is preserved.</p>` : ""}
      ${renderExpenseClassificationCheck(doc,item)}
      <button class="secondary-btn small bill-source-navigate" type="button" data-bill-source-item="${esc(item.id)}" data-bill-source-document="${esc(doc.id)}" aria-label="View original source for ${esc(item.extracted.description || "this bill line")}">Locate on original document</button>
      <button class="secondary-btn small" type="button" data-bill-review-document="${esc(doc.id)}" data-bill-item-id="${esc(item.id)}">${item.claimant_review ? "Revise claimant review" : "Confirm or save correction"}</button>
      <button class="secondary-btn small" type="button" data-bill-reject-document="${esc(doc.id)}" data-bill-item-id="${esc(item.id)}">This row is not on the bill</button>
    </article>`;
  }).join("");
  return `<section class="bill-review" aria-label="Bill line item review">
    <h3>Bill line review · claimant confirmation required</h3>
    <p class="bill-review-meta" aria-live="polite">${review.items.filter(item => !item.claimant_review).length} unreviewed line${review.items.filter(item => !item.claimant_review).length === 1 ? "" : "s"} · ${review.unresolved_rows?.length || 0} unresolved OCR row${review.unresolved_rows?.length === 1 ? "" : "s"} · review revision ${esc(review.review_revision ?? 0)}.</p>
    <button class="secondary-btn small" type="button" data-bill-reload>Reload the latest review from the server (discards local unsaved edits)</button>
    <p>These are untrusted extracted suggestions linked to the uploaded source. Check each quote against the original bill. Corrections are stored separately; original text and extracted values are not overwritten. This is not a coverage or payable decision.</p>
    <div class="source-viewer" data-source-viewer data-document-id="${esc(doc.id)}">
      <div class="source-viewer-head">
        <strong>Original document</strong> · ${esc(doc.name)}
        <label>Page<input data-source-page type="number" min="1" max="${esc(review.source_page_count || 1)}" value="1"></label>
        <label>Zoom %<input data-source-zoom type="range" min="50" max="250" step="25" value="100"></label>
        <button class="secondary-btn small" type="button" data-source-open>Show original document</button>
      </div>
      <p class="bill-review-meta" data-source-note>Opens the uploaded file itself in this page. Nothing here reconstructs or enhances the source.</p>
      <div class="source-viewer-frame hidden" data-source-frame></div>
    </div>
    ${renderVisualBillCheck(doc,review)}
    <div class="ocr-retry" data-ocr-retry data-document-id="${esc(doc.id)}">
      <h4>Uncertain or missing values?</h4>
      ${review.ocr_retry ? `<p class="bill-review-meta">Last selective retry: ${esc(review.ocr_retry.strategy || "none")} · ${esc((review.ocr_retry.statuses || []).join(", ") || "no comparison")}${review.ocr_retry.grand_total ? ` · primary ${esc(review.ocr_retry.grand_total.primary?.raw_amount || "absent")} vs second reading ${esc(review.ocr_retry.grand_total.secondary?.raw_amount || "absent")}` : ""}</p>${review.ocr_retry.grand_total?.status === "CANDIDATES_CONFLICT" ? `<p class="bill-review-meta" role="alert">The two OCR readings disagree on the stated total. Neither is selected automatically; confirm the amount printed on the original bill.</p>` : ""}` : `<p class="bill-review-meta">No selective retry has been run for this document. A retry is only sent when a specific uncertainty justifies it.</p>`}
      <button class="secondary-btn small" type="button" data-ocr-retry-document="${esc(doc.id)}">Retry OCR for uncertain fields</button>
      ${Array.isArray(doc.retry_candidates) && doc.retry_candidates.length ? `<details class="bill-review-meta" data-retry-candidates><summary>Second OCR reading — compare primary vs secondary (${esc(doc.retry_candidates.length)} alternative reading${doc.retry_candidates.length === 1 ? "" : "s"}) — neither is automatically confirmed</summary>
        ${doc.retry_candidates.map((candidate) => `<div class="ocr-compare-columns" aria-label="Source-linked OCR comparison">
          <section><h5>Primary · ${esc(doc.extraction?.model || "original extraction")}</h5><pre class="retry-candidate-text">${esc(String(doc.extraction?.text || doc.text_content || "Primary text unavailable").slice(0,4000))}</pre></section>
          <section><h5>Alternative · ${esc(candidate.model || "unknown model")} · page ${esc(candidate.page ?? "unverified")}</h5><pre class="retry-candidate-text">${esc(String(candidate.text || "").slice(0, 4000))}</pre></section>
        </div>`).join("")}
        <p role="status">Agreement is corroboration, not source verification. Any conflicting values must be checked against the original.</p>
      </details>` : ""}
      <p class="bill-review-meta">A retry sends the source to the configured SIE service again. It is skipped when a damaged label can be resolved locally, and it never overwrites the first reading.</p>
    </div>
    ${renderSieEvidence(doc)}
    ${doc.extraction?.quality_hold?.status === "RESCAN_REQUIRED"
      ? `<p class="bill-review-status" role="alert">The uploaded image is too small for trustworthy OCR (${esc(doc.extraction.quality_hold.width)} × ${esc(doc.extraction.quality_hold.height)} pixels). Please upload a clearer full-resolution scan or enter and verify the original bill details manually. No extracted amounts were inferred.</p>`
      : ""}
    <p class="bill-review-status" role="status" aria-live="polite"><strong>${esc(billReviewStatus(review))}</strong>${rec.item_sum_paise != null ? ` · item sum ₹${esc(paiseText(rec.item_sum_paise))}` : ""}${rec.stated_total_paise != null ? ` · stated total ₹${esc(paiseText(rec.stated_total_paise))}` : ""}${rec.discrepancy_paise != null ? ` · difference ₹${esc(paiseText(rec.discrepancy_paise))}` : ""}</p>
    ${review.verification ? `<p class="bill-review-meta">OCR checks: ${esc(review.verification.arithmetic_status)} · source: ${esc(review.verification.source_status)}. Source verification and claimant confirmation remain separate.</p>` : ""}
    ${doc.extraction?.page_count_check?.status === "PAGE_COUNT_REVIEW_REQUIRED" ? `<p class="bill-review-meta" role="alert">OCR page count differs from PDF page count; check every page against the original document.</p>` : ""}
    ${(review.normalization_candidates || []).map((total, index) => `<div class="bill-review-item" data-bill-total-candidate-row>
      <p class="bill-review-meta">Unverified total label: <q>${esc(total.raw_label)}</q> → ${esc(total.normalized_label || "unresolved")} · original amount ${esc(total.raw_amount)} · ${esc(total.normalization_method)} · OCR page ${esc(total.source?.page || "?")}. Source text and amounts are never overwritten.</p>
      <label>Claimant-reviewed stated total (₹)<input data-bill-total-candidate inputmode="decimal" value="${esc(review.total_claimant_review?.candidate_index === index ? paiseText(review.total_claimant_review.amount_paise) : total.amount_paise == null ? "" : paiseText(total.amount_paise))}" ></label>
      ${review.total_claimant_review?.candidate_index === index ? `<p class="bill-review-meta">Claimant ${esc(review.total_claimant_review.action)} at ${esc(review.total_claimant_review.reviewed_at)}. Original OCR retained.</p>` : ""}
      <button type="button" class="secondary-btn small" data-bill-total-source="${index}" data-bill-total-source-document="${esc(doc.id)}">Locate total on original document</button>
      ${["GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL", "NET AMOUNT", "AMOUNT PAYABLE"].includes(total.normalized_label) ? `<button class="secondary-btn small" type="button" data-bill-total-review-document="${esc(doc.id)}" data-bill-total-review-index="${index}">Confirm or revise stated total</button>` : `<p class="bill-review-meta">Subtotal or intermediate amount; cannot substitute for the final bill total.</p>`}
    </div>`).join("")}
    ${Array.isArray(itemizedSuggestions) && itemizedSuggestions.length ? `<details class="bill-review-meta"><summary>Additional unverified model item suggestions (${itemizedSuggestions.length})</summary><ul>${itemizedSuggestions.slice(0, 20).map(item => `<li>${esc(item?.description || "Unresolved item")} · suggested amount ${esc(item?.reported_total || "unknown")} · ${esc(item?.verification_status || "UNVERIFIED")} · source quote ${esc(item?.source_quote || "missing")}. Suggestions are never automatically applied.</li>`).join("")}</ul></details>` : ""}
    ${Array.isArray(spatialCandidates) && spatialCandidates.length ? `<details class="bill-review-meta"><summary>OCR geometry-only candidates (${spatialCandidates.length}) — not accepted as bill lines</summary><p>Positions of individual OCR words suggest additional table rows. These are not original contiguous source quotes, are not automatically included in financial totals, and must be checked against the original image.</p><ul>${spatialCandidates.slice(0, 40).map(candidate => `<li>OCR page ${esc(candidate.ocr_page)}: ${esc(candidate.raw_values?.description || "Unknown item")} · raw amount ${esc(candidate.raw_values?.total || "unreadable")} · ${esc(candidate.status)} · source hash ${esc(candidate.source_document_sha256)}</li>`).join("")}</ul></details>` : ""}
    ${review.items.length ? rows : `<p>No structured bill rows were found. Original extracted text remains available above in the model suggestion panel; a human must review it manually.</p>`}
    <details class="bill-review-item" data-bill-manual-form>
      <summary>Missing a bill line? Enter it manually from the original document</summary>
      <p>This is claimant-attested input, not recovered OCR. It stays source-review-required even if the amounts reconcile. Check every field against the original page.</p>
      <label>Original bill page number<input data-manual-page type="number" min="1" max="${esc(review.source_page_count || 1)}" value="1"></label>
      <label>Line description<input data-manual-description maxlength="300" placeholder="Description exactly as printed"></label>
      <label>Quantity<input data-manual-quantity inputmode="decimal" placeholder="1"></label>
      <label>Unit price (₹)<input data-manual-unit-price inputmode="decimal" placeholder="0.00"></label>
      <label>Discount (₹)<input data-manual-discount inputmode="decimal" value="0.00"></label>
      <label>Tax (₹)<input data-manual-tax inputmode="decimal" value="0.00"></label>
      <label>Reported line amount (₹)<input data-manual-total inputmode="decimal" placeholder="0.00"></label>
      <label><input type="checkbox" data-manual-source-checked> I checked this line directly against the original bill image or PDF.</label>
      <button type="button" class="secondary-btn small" data-bill-add-item-document="${esc(doc.id)}">Save manual line for further review</button>
    </details>
  </section>`;
}
function rupeesToPaiseForCompare(value) {
  const text = String(value || "").trim().replace(/[₹,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  try { return (BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2))).toString(); } catch { return null; }
}
async function loadClaimReadiness(){
  if(!state.claim)return;
  const claimId=state.claim.id,locale=$("#claim-readiness-locale").value;
  const result=$("#claim-readiness-result"),panel=$("#claim-readiness-panel");
  result.textContent="Checking local evidence; no SIE credits are used…";
  try{
    const data=await api("/claims/"+claimId+"/readiness?locale="+encodeURIComponent(locale));
    if(state.claim?.id!==claimId)return;
    panel.dataset.sourceHash=data.readiness.source_state_sha256;
    panel.dataset.claimId=claimId;
    result.innerHTML="<p><strong>"+esc(data.readiness.status.replaceAll("_"," "))+
      "</strong> · "+esc(data.readiness.action_required)+" action(s) required</p>"+
      "<ol>"+data.localization.items.map(item=>"<li><strong>"+esc(item.translated)+
        "</strong>"+(locale==="en"?"":" · "+esc(item.original))+
        " · "+esc(item.severity.replaceAll("_"," "))+ "</li>").join("")+"</ol>"+
      "<p>Document preparation only. No coverage, eligible amount or insurer approval is calculated.</p>";
    $("#claim-readiness-model-result").textContent="";
  }catch(e){panel.dataset.sourceHash="";result.textContent="Readiness unavailable: "+e.message;}
}
async function askReadinessSIE(action){
  if(!state.claim)return;
  if(!$("#sie-consent")?.checked)return toast("Confirm Optional SIE Inference processing consent first.",true);
  const panel=$("#claim-readiness-panel"),claimId=state.claim.id;
  if(panel.dataset.claimId!==claimId||!panel.dataset.sourceHash)
    return toast("Run the local readiness checklist before requesting model advice.",true);
  const result=$("#claim-readiness-model-result");
  const locale=$("#claim-readiness-locale").value;
  if(action==="readiness-translate"&&locale==="en")
    return toast("Choose Hindi or Hinglish for SIE translation.",true);
  result.textContent="Checking model availability and estimated credits; no original document text is sent…";
  try{
    const response=await api("/claims/"+claimId+"/"+action,{method:"POST",body:JSON.stringify({
      processing_consent:true,expected_source_state_sha256:panel.dataset.sourceHash,locale
    })});
    if(state.claim?.id!==claimId)return;
    const model=response.suggestion;
    if(action==="readiness-decide"){
      result.textContent="Advisory-only SIE Decide: "+model.suggestion+
        ". Readiness remains "+response.readiness_status+
        ". No document blocker was removed. Model: "+model.model+
        "; estimated credits: "+model.estimated_credits+".";
    }else{
      result.innerHTML="<p><strong>Unverified SIE translation · original English preserved</strong></p><ol>"+
        model.items.map(item=>"<li>"+esc(item.translated)+" · "+esc(item.original)+"</li>").join("")+
        "</ol><p>Model: "+esc(model.model)+"; estimated credits: "+esc(model.estimated_credits)+
        ". This does not replace policy wording or source documents.</p>";
    }
  }catch(e){result.textContent="SIE optional advisory unavailable: "+e.message;}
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
  const languageHint={
    hi:"हिन्दी में बताइए — आप बोल सकते हैं या लिख सकते हैं। माइक्रोफ़ोन की अनुमति आपकी पसंद है।",
    hinglish:"Hinglish mein batayein — bol sakte hain ya type kar sakte hain. Mic permission optional hai.",
    en:"Tell us in English. Speak or type; microphone permission is optional."
  };
  $("#case-language-hint").textContent=languageHint[c.locale]||languageHint.en;
  const pill = $("#status-pill");
  pill.textContent = statusText[c.status] || c.status;
  pill.className = `status-pill ${c.status === "READY_FOR_REVIEW" ? "ready" : c.status.includes("HOLD") || c.status.includes("CLARIFICATION") ? "hold" : ""}`;
  for (const [field, value] of Object.entries(c.confirmed || {})) {
    const input = $(`[data-field="${field}"]`);
    if (input && document.activeElement !== input) input.value = value || "";
  }
  const readinessPanel=$("#claim-readiness-panel");
  readinessPanel.dataset.sourceHash="";
  readinessPanel.dataset.claimId=c.id;
  $("#claim-readiness-result").textContent="Run local readiness to see the latest document checklist.";
  $("#claim-readiness-model-result").textContent="";
  $("#claim-readiness-locale").value=["en","hi","hinglish"].includes(c.locale)?c.locale:"en";
  renderDocuments();
  renderSIEControls();
  renderReview();
  if(state.authMode==="oidc")$("#review-panel").classList.remove("hidden");
  window.ClaimSathiJourney?.render(c);
  void loadPhase6Review();
}
const PHASE6_TARGET_CALC="CALCULATION_ORACLE";
async function loadPhase6Review(){
  const seq=++state.phase6LoadSeq;
  const panel=$("#phase6-review-panel");
  if(state.authMode!=="oidc"||!state.claim){panel.classList.add("hidden");return;}
  panel.classList.remove("hidden");
  const claimId=state.claim.id;
  const schedules=(state.claim.documents||[]).filter(doc=>doc.kind==="policy_schedule");
  $("#phase6-schedule").innerHTML=schedules.map(doc=>'<option value="'+esc(doc.id)+'">'+esc(doc.name||doc.id)+' · '+esc(doc.id.slice(0,8))+'</option>').join("");
  const base="/claims/"+encodeURIComponent(state.claim.id)+"/expert-review";
  try{
    if(state.authRole==="reviewer"){
      $("#phase6-profile-panel").classList.remove("hidden");
      const profileResult=await api("/expert-review/profile");
      if(seq!==state.phase6LoadSeq||state.claim?.id!==claimId)return;
      const profile=profileResult.profile;
      $("#phase6-profile-status").textContent=profile?"Account-bound profile · identity, qualification and independence: pending verification. Claimed role: "+(profile.claimed_professional_role||"not provided")+" · scopes: "+(profile.scope||[]).join(", "):"No self-reported profile is registered.";
      $("#phase6-profile-form").classList.toggle("hidden",Boolean(profile));
    }else $("#phase6-profile-panel").classList.add("hidden");
    const data=await api(base);
    if(seq!==state.phase6LoadSeq||state.claim?.id!==claimId)return;
    const admin=state.authRole==="administrator",reviewer=state.authRole==="reviewer";
    $("#phase6-status").textContent=data.status==="pending_external_review"?"Pending external review":"Review status unavailable";
    const ownAssignments=data.my_assignments||[];
    const verification=ownAssignments.length?ownAssignments.map(a=>"credential="+(a.credential_status||"pending_verification")+", independence="+(a.independence_status||"pending_verification")).join("; "):"pending external verification";
    $("#phase6-identity-state").textContent="Identity, qualifications and independence: "+verification+". Typed account subjects are not credential verification; no trusted verifier is configured.";
    const sourceIntegrity=data.source_integrity||{};
    const policy=data.policy||{},schedule=data.schedule||{};
    const sources=data.source_inventory||[];
    $("#phase6-artifact-meta").innerHTML="<strong>Artifact revision "+esc(data.revision??"not prepared")+"</strong><p>Artifact SHA-256: "+esc(data.artifact_sha256||"not prepared")+"</p><p>Claim evidence SHA-256: "+esc(data.claim_evidence_sha256||"not available")+"</p><p>Policy UIN/version: "+esc(policy.uin||"not provided")+" · "+esc(policy.version||"not provided")+" · wording SHA-256 "+esc(policy.source_sha256||"not provided")+"</p><p>Schedule source: "+esc(schedule.document_id||"not provided")+" · UIN "+esc(schedule.uin||"not provided")+" · SHA-256 "+esc(schedule.sha256||"not provided")+" · byte integrity "+esc(schedule.byte_integrity||"not available")+"</p><p>Uploaded-document bytes verified: "+(sourceIntegrity.uploaded_documents_verified===true?"yes":"no")+". Official wording bytes verified: "+(sourceIntegrity.official_wording_bytes_verified===true?"yes":"no")+".</p><p>Bound source inventory: "+esc(sources.map(s=>s.kind+" "+s.document_id+" SHA-256 "+s.sha256+" · byte integrity "+(s.byte_integrity||"not verified")).join("; ")||"No source inventory returned.")+"</p>";
    $("#phase6-contracts").innerHTML=(data.review_contracts||[]).map(row=>{
      const id=row.id||row.rule_id||"";
      const facts=(row.required_facts||[]).map(f=>typeof f==="string"?f:f.key).filter(Boolean);
      const pages=row.printed_pages||row.pages||[];
      return "<details><summary>"+esc(id)+" · "+esc(row.title||"Review contract")+"</summary><p>"+esc(row.clause||"Clause reference unavailable")+" · printed pages "+esc(pages.join(", ")||"not provided")+"</p><p>Source SHA-256: "+esc(row.source_sha256||row.sha256||"not provided")+"</p><p>Required facts: "+esc(facts.join(", ")||"No fact list returned")+"</p><p>Present source facts: "+esc(row.present_source_fact_count??"not reported")+" · missing facts: "+esc((row.missing_facts||[]).join(", ")||"none reported")+"</p><p>Calculation status: "+esc(row.calculation_status||"review only; no execution")+". This is an evidence-bound assertion only; no rule execution.</p></details>";
    }).join("");
    const oracle=data.arithmetic_oracle;
    $("#phase6-arithmetic-oracle").classList.toggle("hidden",!oracle);
    if(oracle)$("#phase6-arithmetic-oracle").innerHTML="<strong>Separate arithmetic-only review</strong><p>"+esc(oracle.id||"Oracle")+" · "+esc(oracle.version||"version not provided")+" · "+esc(oracle.case_count??"unknown")+" fixtures</p><p>Source hash: "+esc(oracle.source_sha256||"not provided")+"</p><p>Fixture hash: "+esc(oracle.fixtures_sha256||"not provided")+"</p><p>Expected-output hash: "+esc(oracle.expected_outputs_sha256||"not provided")+"</p><p>Status: pending independent review. Arithmetic review does not interpret policy terms.</p>";
    $("#phase6-owner-summary").classList.toggle("hidden",admin||reviewer);
    $("#phase6-admin-controls").classList.toggle("hidden",!admin);
    $("#phase6-reviewer-controls").classList.toggle("hidden",!reviewer);
    $("#phase6-assign-form").classList.toggle("hidden",!admin||!data.artifact_sha256);
    $("#phase6-owner-summary").textContent="Review is "+(data.status||"not prepared")+". Insurance review: "+(data.review_status?.insurance_domain||"pending")+"; independent arithmetic review: "+(data.review_status?.calculation_independent||"pending")+". This summary does not include reviewer identities or rationales.";
    $("#phase6-prepare-form").classList.toggle("hidden",!admin||Boolean(data.artifact_sha256));
    const assignments=data.assignments||[];
    const scope=reviewer?(data.my_assignments||[]).find(a=>a.active)?.scope:null;
    $("#phase6-assigned-scope").textContent=scope==="calculation_independent"?"Assigned scope: independent arithmetic oracle only.":scope==="insurance_domain"?"Assigned scope: policy/source review contracts only.":"No active review assignment is available for this account.";
    const contracts=data.review_contracts||[];
    const options=contracts.map(row=>({id:row.id||row.rule_id,title:row.title||row.id||row.rule_id})).filter(row=>row.id);
    if(scope==="calculation_independent"&&!options.some(row=>row.id===PHASE6_TARGET_CALC))options.push({id:PHASE6_TARGET_CALC,title:"Independent arithmetic oracle"});
    $("#phase6-target").innerHTML=options.map(row=>'<option value="'+esc(row.id)+'">'+esc(row.title)+'</option>').join("");
    const assigned=Boolean(scope&&data.artifact_sha256);
    $("#phase6-submit-form").classList.toggle("hidden",!reviewer||!assigned);
    $("#phase6-reviewer-controls").classList.toggle("hidden",!reviewer||!assigned);
    $("#phase6-submit-form button").disabled=!assigned||!data.revision||!data.artifact_sha256;
    $("#phase6-assign-form").dataset.revision=String(data.revision||"");
    $("#phase6-submit-form").dataset.revision=String(data.revision||"");
    $("#phase6-submit-form").dataset.hash=data.artifact_sha256||"";
    $("#phase6-assign-form").dataset.hash=data.artifact_sha256||"";
    $("#phase6-history").innerHTML=(data.submissions||[]).map(item=>'<li>'+esc(item.target_id)+': '+esc(item.decision)+' · '+esc(item.submitted_at||"time unavailable")+' · effective: '+(item.effective===false?"no":"unknown")+'</li>').join("")||"<li>No visible submissions.</li>";
    const audit=await api(base+"/audit");
    if(seq!==state.phase6LoadSeq||state.claim?.id!==claimId)return;
    const integrity=audit.integrity;
    if(!integrity||integrity.valid!==true){
      $("#phase6-history").innerHTML="<li>Audit integrity could not be verified. Review actions are disabled.</li>";
      $("#phase6-submit-form button").disabled=true;
      $("#phase6-assign-form button").disabled=true;
      $("#phase6-status").textContent="Audit integrity hold";
      return;
    }
    $("#phase6-history").innerHTML=(integrity.events||[]).map(event=>'<li>'+esc(event.at||"time unavailable")+' · '+esc(event.action||"event")+' · '+esc(event.actor_role||"role withheld")+' · revision '+esc(event.artifact_revision??"unknown")+' · '+esc(String(event.event_hash||event.hash||"").slice(0,12))+'</li>').join("")||"<li>No audit events recorded.</li>";
    $("#phase6-history").dataset.integrity=integrity.algorithm||"verified";
    if(admin)renderPhase6Assignments(assignments);
  }catch(error){
    if(seq!==state.phase6LoadSeq||state.claim?.id!==claimId)return;
    $("#phase6-status").textContent=error.message.includes("NOT_FOUND")?"No review artifact":"Review service unavailable";
    $("#phase6-reviewer-controls").classList.add("hidden");
    $("#phase6-admin-controls").classList.toggle("hidden",state.authRole!=="administrator");
    $("#phase6-prepare-form").classList.toggle("hidden",state.authRole!=="administrator");
    $("#phase6-owner-summary").textContent="Review data could not be loaded. No review state has been inferred.";
    $("#phase6-owner-summary").classList.toggle("hidden",state.authRole==="administrator"||state.authRole==="reviewer");
  }
}
function renderPhase6Assignments(assignments){
  const existing=$("#phase6-assignment-list");if(existing)existing.remove();
  const list=document.createElement("ul");list.id="phase6-assignment-list";
  list.innerHTML=assignments.map(a=>"<li>"+esc(a.reviewer_subject)+" · "+esc(a.scope)+" · active: "+(a.active?"yes":"no")+" · identity/qualification/independence: pending verification</li>").join("")||"<li>No reviewers assigned.</li>";
  $("#phase6-admin-controls").appendChild(list);
}
function renderSIEControls() {
  $("#runtime-badge").innerHTML = state.authMode==="oidc"?"<i></i> Secure account":`<i></i> ${state.sieStatus.configured ? (state.sieStatus.ready ? "SIE connected" : "SIE unavailable") : "Local demo"}`;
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
  const visionImages=(state.claim?.documents||[]).filter(d=>["image/png","image/jpeg"].includes(d.mime_type));
  const visionPanel=$("#sie-image-qa-controls");
  visionPanel.classList.toggle("hidden",!state.sieStatus.ready||!visionImages.length);
  const visionSelect=$("#sie-image-qa-document");
  const selected=visionSelect.value;
  visionSelect.innerHTML=visionImages.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.name||d.kind)+" · "+esc(d.id.slice(0,8))+"</option>").join("");
  if(visionImages.some(d=>d.id===selected))visionSelect.value=selected;
  $("#sie-image-qa-run").disabled=!state.sieStatus.ready||!$("#sie-consent").checked||!visionImages.length||Boolean(state.claim?.approved_at);

  const extracted = (state.claim?.documents || []).filter((d) => d.extraction);
  const results = $("#sie-results");
  if (extracted.length) {
    const workflow = state.claim.workflow_preview;
    const preview = workflow ? `<section class="workflow-preview"><strong>Evidence review preview · ${esc(workflow.status)}</strong><p>${esc(workflow.outgoing_message || "Message held for safety review.")}</p>${(workflow.rule_results || []).map((r) => `<article><strong>${esc(r.rule_id)} · ${esc(r.status)}</strong><p>${esc(r.explanation)}</p><small>${(r.evidence || []).map((e) => `${esc(e.source_ref.slice(0, 8))} · page ${esc(e.page)}`).join("; ")}</small></article>`).join("")}${(workflow.expense_mappings || []).map((m) => `<article><strong>${esc(m.source_phrase)} → ${esc(m.normalized_category || "needs confirmation")}</strong><p>Semantic candidate: ${esc(m.sie_candidate || "unavailable")} · raw score ${esc(m.sie_score ?? "not available")}</p></article>`).join("")}<small>Not a coverage decision. Confirm every value and category against the original source.</small></section>` : "";
    results.innerHTML = `<p><strong>Model suggestions — verify against the original files.</strong></p>${preview}${extracted.map((d) => `<article><strong>${esc(d.kind.replaceAll("_", " "))} · source ${esc(d.id.slice(0, 8))}</strong><p>${esc(d.extraction.text || "No readable text returned; check the original document.")}</p><p>${esc(JSON.stringify(d.extraction.structured || {}))}</p><small>${esc(d.extraction.model)} + ${esc(d.extraction.extraction_model)} · ${d.extraction.latency_ms + d.extraction.extraction_latency_ms} ms</small></article>`).join("")}`;
    results.classList.remove("hidden");
  } else results.classList.add("hidden");
}
async function runSIEImageQA(){
  if(!state.claim||!$("#sie-consent").checked)return toast("Confirm SIE processing consent before sending an image.",true);
  const button=$("#sie-image-qa-run"),result=$("#sie-image-qa-result");
  button.disabled=true;
  result.textContent="Checking vision model availability and credit estimate…";
  try{
    const response=await api("/claims/"+state.claim.id+"/sie-image-qa",{
      method:"POST",body:JSON.stringify({document_id:$("#sie-image-qa-document").value,
        question_key:$("#sie-image-qa-question").value,processing_consent:true})
    });
    result.innerHTML="<p><strong>Unverified visual suggestion</strong></p><p>"+esc(response.answer)+
      "</p><small>Image SHA-256: "+esc(response.source_sha256)+
      " · Model: "+esc(response.model)+" · Estimated credits: "+esc(response.estimated_credits)+
      ". No insurance or medical decision; check the original image.</small>";
    $("#sie-consent").checked=false;
  }catch(e){result.textContent="Visual question unavailable: "+e.message;}
  finally{renderSIEControls();}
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
    ? `<details><summary>Assumption-only arithmetic · NOT a claim estimate</summary><p>${esc(scenario.explanation)}</p><ul>${(scenario.steps || []).map((step) => `<li>${esc(step.operation)} (assumed order ${esc(step.assumed_order)}): before ₹${esc(paiseText(step.before_paise))}, adjustment ₹${esc(paiseText(step.adjustment_paise))}, after ₹${esc(paiseText(step.after_paise))}. Contract applicability has NOT been verified.</li>`).join("")}</ul><p>Illustrative remainder ₹${esc(paiseText(scenario.illustrative_remaining_paise))}; NOT a coverage amount or payable estimate. Official reimbursement remains unknown.</p></details>`
    : "";
  // Phase 2 is an explicitly user-authored counterfactual workbook.
  // Never prefill amounts from OCR text, insurer wording, or saved estimates.
  const scenarioBills = (c.documents || []).filter((doc) => doc.kind === "hospital_bill" && /^[a-f0-9]{64}$/.test(doc.sha256 || ""));
  const scenarioSchedules = (c.documents || []).filter((doc) => doc.kind === "policy_schedule" && /^[a-f0-9]{64}$/.test(doc.sha256 || ""));
  const scenarioAvailable = finance?.status === "REVIEW_CONTRACTS_AVAILABLE_NOT_ADJUDICATED" &&
    !c.approved_at && scenarioBills.length > 0 && scenarioSchedules.length > 0;
  const scenarioDocumentOptions = (items) => items.map((doc) =>
    `<option value="${esc(doc.id)}">${esc(doc.name || doc.id)} · ${esc(doc.id.slice(0,8))}</option>`).join("");
  const scenarioForm = scenarioAvailable ? `
  <details class="phase2-scenario-panel">
    <summary>Phase 2 · Try hypothetical financial arithmetic (NOT a claim estimate)</summary>
    <p>Enter your own fictional or assumed figures. These amounts are not read from OCR or interpreted from your policy. The order, limits and applicability are unverified; the insurer alone decides any payable claim.</p>
    <form id="phase2-scenario-form">
      <p><label>Uploaded hospital bill (source identity only)
        <select name="bill_id" required>${scenarioDocumentOptions(scenarioBills)}</select>
      </label></p>
      <p><label>Uploaded policy schedule (source identity only)
        <select name="schedule_id" required>${scenarioDocumentOptions(scenarioSchedules)}</select>
      </label></p>
      <p><label>Assumed starting amount (INR)
        <input name="base_rupees" type="text" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" placeholder="e.g. 1000.00" maxlength="20" autocomplete="off" required>
      </label></p>
      <p><label>Assumed cap (INR)
        <input name="cap_rupees" type="text" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" placeholder="e.g. 800.00" maxlength="20" autocomplete="off" required>
      </label></p>
      <p><label>Assumed deductible (INR)
        <input name="deductible_rupees" type="text" inputmode="decimal" pattern="[0-9]+(\\.[0-9]{1,2})?" placeholder="e.g. 100.00" maxlength="20" autocomplete="off" required>
      </label></p>
      <p><label>Assumed co-payment percentage
        <input name="copay_percent" type="text" inputmode="decimal" pattern="(?:100(?:\\.0{1,2})?|[0-9]{1,2}(?:\\.[0-9]{1,2})?)" placeholder="e.g. 10.00" maxlength="6" autocomplete="off" required>
      </label></p>
      <p><label>Arithmetic order (assumption only)
        <select name="order" required>
          <option value="cap-deductible-copay">Cap → Deductible → Co-payment</option>
          <option value="deductible-cap-copay">Deductible → Cap → Co-payment</option>
        </select>
      </label></p>
      <p><label><input type="checkbox" name="acknowledge" required>
        I understand this is unverified arithmetic, not insurance coverage, an eligible amount or a reimbursement prediction.</label></p>
      <button type="submit">Calculate assumed numbers only</button>
      <p id="phase2-scenario-status" role="status" aria-live="polite"></p>
    </form>
  </details>`
    : `<p class="phase2-scenario-hold">Phase 2 assumption-only calculator unavailable until a supported policy schedule and uploaded bill are selected, or while the claim is locked. No payable amount is calculated.</p>`;
  const evidence = c.source_evidence_review || null;
  const sourceFacts = [...new Map((finance?.rules || []).flatMap((rule) => rule.required_facts || [])
    .filter((item) => !item.key.startsWith("review.") && !((item.source_kinds || [item.source_kind]).includes("qualified_review")))
    .map((item) => [item.key, item])).values()];
  const evidenceItems = evidence?.items || [];
  const evidenceHtml = evidence ? `<details><summary>Source-evidence review · ${esc(evidenceItems.length)} recorded facts · ${esc(evidence.remaining_contract_count ?? 0)} source facts missing or unverified</summary>
  <p>${esc(evidence.explanation || "No source-evidence review has been run.")}</p>
  <ul>${evidenceItems.map((item) => { const source = (c.documents || []).find((doc) => doc.id === item.source_document_id); return `<li><strong>${esc(item.fact_key)}</strong> = ${esc(item.value)} · ${esc(item.status)} · ${esc(item.source_anchor_state || "SOURCE_ANCHOR_NEEDS_REVIEW")} · ${esc(item.source_text_origin)} · ${esc(source?.kind || item.source_kind || "source")} ${esc(source?.name || item.source_document_id)}${item.source_sha256 ? ` · SHA-256 ${esc(item.source_sha256)}` : ""}${item.source_quote ? `<blockquote>${esc(item.source_quote)}</blockquote>` : ""}${item.reviewer?.note ? `<p>Crosscheck note (${esc(item.reviewer.claimed_role || "self-declared role")}): ${esc(item.reviewer.note)}</p>` : ""}<small>Exact text matching does not authenticate the file or prove insurance applicability.</small></li>`; }).join("")}</ul>
  ${!c.approved_at && evidence.status !== "POLICY_IDENTITY_HOLD" && sourceFacts.length ? `
  <form id="evidence-entry-form"><strong>Record a claimant-checked excerpt</strong>
  <p><label>Input contract <select name="fact_key" required>${sourceFacts.map((item) => `<option value="${esc(item.key)}">${esc(item.key)}</option>`).join("")}</select></label></p>
  <p><label>Uploaded source <select name="source_document_id" required>${(c.documents || []).map((doc) => `<option value="${esc(doc.id)}">${esc(doc.kind)} · ${esc(doc.name || doc.id)}</option>`).join("")}</select></label></p>
  <p><label>Value exactly appearing in source <input name="value" maxlength="160" required></label></p>
  <p><label>Exact supporting quotation <textarea name="source_quote" maxlength="600" required></textarea></label></p>
  <p><label><input type="checkbox" name="claimant_acknowledged" required> I checked this text against the uploaded document. This is not insurer validation.</label></p>
  <button type="submit">Record for human crosscheck</button></form>
  ${evidenceItems.some((item) => item.status === "AWAITING_HUMAN_CROSSCHECK" && item.source_anchor_state !== "SOURCE_RECORD_STALE_REVIEW_REQUIRED") ? `
  <form id="evidence-crosscheck-form"><strong>Human source crosscheck — self-declared only</strong>
  <p><label>Pending record <select name="record_id">${evidenceItems.filter((item) => item.status === "AWAITING_HUMAN_CROSSCHECK" && item.source_anchor_state !== "SOURCE_RECORD_STALE_REVIEW_REQUIRED").map((item) => `<option value="${esc(item.record_id)}">${esc(item.fact_key)} · ${esc(item.value)}</option>`).join("")}</select></label></p>
  <p><label>Your role <select name="reviewer_role"><option value="claimant">Claimant</option><option value="advisor">Advisor</option><option value="other">Other</option></select></label></p>
  <p><label>Source check <select name="decision"><option value="matches_source">Quote matches uploaded text</option><option value="disputed">Disputed — needs correction</option></select></label></p>
  <p><label>Crosscheck note <textarea name="reviewer_note" minlength="8" maxlength="500" required></textarea></label></p>
  <button type="submit">Record source crosscheck</button><p>Role and credentials are not independently verified. Qualified insurance review is still required.</p></form>` : ""}` : "<p>Evidence entry is unavailable until the exact eligible policy schedule is resolved, or the case is unlocked.</p>"}
  <p>Qualified insurance sign-off: not established. Payable amount: not calculated.</p></details>` : "";
  // Phase 4 retrieval is a source-bound suggestion, never a fallback policy
  // authority. A previously saved ranking is suppressed on UIN/source drift.
  const historicalClauseCandidates = c.workflow_preview?.policy_clause_candidates || [];
  const clauseCandidates = identity === "verified_exact_uin" && profile && hash && reference
    ? historicalClauseCandidates.filter((item) => item.policy_uin === profile.uin &&
        item.policy_version === version && item.evidence_refs?.some((ref) =>
          ref.source_sha256 === hash && ref.source_url === reference))
    : [];
  const clauseDetails = clauseCandidates.map((item) => {
    const ref = item.evidence_refs?.find((ref) =>
      ref.source_sha256 === hash && ref.source_url === reference);
    const clauseUrl = ref?.source_url?.startsWith("https://") ?
      `<a href="${esc(ref.source_url)}" target="_blank" rel="noopener noreferrer">${esc(item.rule_id)} · pages ${esc((ref.policy_pages || [ref.page]).join("–"))}</a>`
      : esc(item.rule_id);
    return `<li>${clauseUrl} · candidate only · raw model score (not probability) ${esc(item.score ?? "unavailable")}</li>`;
  }).join("");
  const staleClauseNotice = historicalClauseCandidates.length > clauseCandidates.length
    ? `<p>Some earlier policy-clause suggestions are hidden because the policy version or source identity is no longer verified. Reprocess source evidence after review.</p>` : "";
  const fulltextIdentity = profile && profile.insurer && (profile.policy_name || profile.product) && profile.uin && profile.version && profile.source_url && (profile.document_hash || profile.source_sha256)
    ? { insurer: profile.insurer, policy_name: profile.policy_name || profile.product, uin: profile.uin, version: profile.version, source_url: profile.source_url, document_hash: profile.document_hash || profile.source_sha256 }
    : null;
  const fulltextHtml = fulltextIdentity
    ? `<details class="policy-fulltext"><summary>Search exact-version policy text · candidates only</summary><p>Search is pinned to this policy version, source URL and SHA-256. No licensed full-text corpus is connected yet, so a search may return an evidence gap. Passages are research candidates; they do not establish applicability, coverage, eligibility or a payable amount.</p><form class="policy-fulltext-form" data-claim-id="${esc(c.id)}" data-policy-identity="${esc(JSON.stringify(fulltextIdentity))}"><label>Question or clause phrase<input name="query" maxlength="1000" required placeholder="e.g., room rent limit wording"></label><button type="submit">Search policy wording</button></form><div class="policy-fulltext-results" role="status" aria-live="polite"></div></details>`
    : `<p class="policy-fulltext-gap">Exact-version full-text search is unavailable until policy identity, source URL and document hash are confirmed.</p>`;
  root.innerHTML = `<h3>Insurance intelligence · human review required</h3><p>Policy version: <strong>${esc(version)}</strong>${esc(effectiveDates)} · UIN: <strong>${esc(profile?.uin || confirmedUin)}</strong> · identity: ${esc(identity)}</p><div class="intel-metrics"><div class="intel-metric"><strong>${esc(displayAmount)}</strong><span>claimant-confirmed bill total</span></div><div class="intel-metric"><strong>${supported}/${ruleChecks.length}</strong><span>supported policy checks</span></div><div class="intel-metric"><strong>${workflows.length}</strong><span>expense suggestions</span></div></div><p>${expenseSummary}</p><p>${link}${hash ? ` · source SHA-256 ${esc(hash)}` : ""}</p>${expenseDetails ? `<details open><summary>Expense line suggestions</summary><ul>${expenseDetails}</ul></details>` : ""}${ledgerText}${waitingHtml}${financeHtml}${evidenceHtml}${scenarioForm}${scenarioHtml}${staleClauseNotice}${clauseDetails ? `<details><summary>Policy clause candidates (SIE)</summary><ul>${clauseDetails}</ul><p>Identity-filtered retrieval is for discovery only; applicability is not inferred.</p></details>` : ""}<details><summary>What remains unknown</summary><ul>${unknownList.map((x) => `<li>${esc(typeof x === "string" ? x : x.label || x.condition || JSON.stringify(x))}</li>`).join("")}</ul><p>A wording-level rule or category match does not establish coverage. No payable amount is calculated from unverified limits or balances.</p></details>`;
  root.insertAdjacentHTML("beforeend", fulltextHtml);
  const fulltextForm = $(".policy-fulltext-form", root);
  fulltextForm?.addEventListener("submit", async (evt) => {
    evt.preventDefault();
    const form = evt.currentTarget;
    const button = $("button[type=submit]", form);
    const output = $(".policy-fulltext-results", root);
    button.disabled = true;
    output.textContent = "Searching exact-version source records…";
    try {
      const result = await api("/policy/retrieve", { method: "POST", body: JSON.stringify({
        claim_id: form.dataset.claimId,
        selected_policy: JSON.parse(form.dataset.policyIdentity),
        query: new FormData(form).get("query"),
      }) });
      const passages = (result.candidates || []).map((candidate) => `<article><strong>${esc(candidate.source.clause_id)} · page ${esc(candidate.source.page_number)}</strong><p>${esc(candidate.passage)}</p><small>${esc(candidate.source.insurer)} · ${esc(candidate.source.policy_name)} · UIN ${esc(candidate.source.uin)} · ${esc(candidate.source.version)} · SHA-256 ${esc(candidate.source.document_hash)}</small><p><a href="${esc(candidate.source.source_url)}" target="_blank" rel="noopener noreferrer">Open cited source</a> · candidate only; applicability needs qualified human review.</p></article>`).join("");
      output.innerHTML = `<p><strong>${esc(result.status.replaceAll("_", " "))}</strong> · ${esc(result.message || "Review each cited passage against the full policy and endorsements.")}</p>${passages || "<p>No exact-version source passage is available. Record this as an evidence gap.</p>"}`;
    } catch (error) { output.textContent = error.message; }
    finally { button.disabled = false; }
  });
  const assumptionForm = $("#phase2-scenario-form", root);
  assumptionForm?.addEventListener("submit", async (evt) => {
    evt.preventDefault();
    if (!state.claim || state.claim.id !== c.id || state.claim.approved_at) return;
    const fd = new FormData(assumptionForm);
    if (fd.get("acknowledge") !== "on") return;
    const bill = scenarioBills.find((doc) => doc.id === fd.get("bill_id"));
    const schedule = scenarioSchedules.find((doc) => doc.id === fd.get("schedule_id"));
    if (!bill || !schedule) {
      toast("Select an uploaded hospital bill and policy schedule.", true);
      return;
    }
    // User-entered arithmetic assumptions only. Never copy unverified OCR
    // values into this request or automatically infer an insurer benefit.
    const source = { document_id: schedule.id, source_sha256: schedule.sha256 };
    const cap = { operation: "CAP", rule_id: "HDFC-OS-FIN-ROOM-01",
      amount_rupees: String(fd.get("cap_rupees")), source };
    const deductible = { operation: "DEDUCTIBLE", rule_id: "HDFC-OS-FIN-AGG-DED-01",
      amount_rupees: String(fd.get("deductible_rupees")), source };
    const copay = { operation: "COPAY", rule_id: "HDFC-OS-FIN-COPAY-01",
      rate_percent: String(fd.get("copay_percent")), source };
    const selectedOrder = fd.get("order");
    if (!["cap-deductible-copay","deductible-cap-copay"].includes(selectedOrder)) {
      toast("Select a supported hypothetical arithmetic order.", true);
      return;
    }
    const stages = selectedOrder === "deductible-cap-copay"
      ? [deductible, cap, copay] : [cap, deductible, copay];
    const status = $("#phase2-scenario-status", root);
    const submit = $('button[type="submit"]', assumptionForm);
    submit.disabled = true;
    status.textContent = "Checking assumption-only arithmetic…";
    try {
      await api(`/claims/${c.id}/financial-scenario`, {
        method: "POST",
        body: JSON.stringify({
          acknowledge_hypothetical_only: true,
          base_rupees: String(fd.get("base_rupees")),
          base_source: { document_id: bill.id, source_sha256: bill.sha256 },
          stages
        })
      });
      state.claim = await api(`/claims/${c.id}`);
      renderCase();
      toast("Hypothetical arithmetic saved. It is NOT a claim estimate.");
    } catch (error) {
      status.textContent = error.message || "Scenario held for review.";
      submit.disabled = false;
    }
  });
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
  const status = $("#upload-status");
  const progress = $("#upload-progress");
  for (const [index, file] of files.entries()) {
    if (status) status.textContent = `Preparing ${file.name} (${index + 1} of ${files.length}).`;
    if (file.size > 20 * 1024 * 1024) {
      toast(`${file.name} is over 20 MB. Choose a smaller file.`, true);
      if (status) status.textContent = `${file.name} was not added because it is over 20 MB. Choose a smaller file.`;
      continue;
    }
    try {
      const data = await fileToBase64(file);
      if (status) status.textContent = `Uploading ${file.name} (${index + 1} of ${files.length}).`;
      if (progress) { progress.value = 0; progress.hidden = false; }
      let lastMilestone = -1;
      const doc = await window.ClaimSathiUpload.postJsonWithProgress({
        url: `/api/claims/${state.claim.id}/documents`,
        headers: state.authMode==="oidc"?{"x-csrf-token":state.csrfToken}: {},
        body: {
          name: file.name,
          mime_type: file.type || guessMime(file.name),
          kind: state.pendingKind,
          data_base64: data,
        },
        onProgress: ({ loaded, total, percent }) => {
          const milestone = Math.floor(percent / 10) * 10;
          if (status && (milestone > lastMilestone || percent === 100)) {
            const mb = (n) => `${(n / (1024 * 1024)).toFixed(1)} MB`;
            status.textContent = percent === 100
              ? `Sent ${file.name} upload data. Waiting for the app to confirm it.`
              : `Uploading ${file.name}: ${percent}% (${mb(loaded)} of ${mb(total)} request data).`;
            lastMilestone = milestone;
          }
          if (progress) progress.value = percent;
        },
      });
      if (progress) progress.hidden = true;
      state.claim.documents.push(doc);
      toast(`${file.name} added.`);
      if (status) status.textContent = `${file.name} added (${index + 1} of ${files.length}).`;
    } catch (e) {
      if (progress) progress.hidden = true;
      toast(e.message, true);
      if (status) status.textContent = `${file.name} could not be added. ${e.message}`;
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
  if(state.authMode==="oidc"&&!$("#claim-prep-consent").checked)return toast("Review and record claim-preparation consent first.",true);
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
  // Never speak a personalized response without server-side authorization.
  if (!$("#sie-consent").checked) {
    toast("Confirm processing consent before requesting a guarded spoken summary.");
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
/* ------------------------------------------------------------------ *
 * Voice-first conversation (public/voice-engine.js)
 *
 * The engine owns the questions, parsers and speech. This section only
 * connects its answers to the form fields and the existing API routes, so
 * consent gates, the SIE message guard and the approval rules are unchanged.
 * ------------------------------------------------------------------ */

let voiceFlow = null;
let voiceSaveTimer = null;
let voiceDocAsks = 0;

function syncVoiceConsent() {
  const enable = $("#voice-enable");
  if (!enable) return;
  enable.classList.toggle("hidden", Boolean($("#speech-consent")?.checked));
}

function resetVoiceConversation() {
  if (voiceFlow) {
    voiceFlow.stop();
    voiceFlow = null;
  }
  clearTimeout(voiceSaveTimer);
  voiceDocAsks = 0;
  const feed = $("#conversation-feed");
  if (feed) feed.innerHTML = "";
  const step = $("#voice-step");
  if (step) step.textContent = "Step 1 of 10 · Language";
  const hint = $("#voice-hint");
  if (hint) hint.textContent = "Tap to start the conversation";
  const transcript = $("#live-transcript");
  if (transcript) transcript.textContent = "";
  const mic = $("#voice-mic");
  if (mic) {
    mic.classList.remove("listening");
    mic.setAttribute("aria-pressed", "false");
  }
  const typed = $("#voice-typed-form");
  if (typed) typed.classList.add("hidden");
  const typedInput = $("#voice-typed");
  if (typedInput) typedInput.value = "";
  syncVoiceConsent();
}

function voiceBubble(role, text) {
  const feed = $("#conversation-feed");
  if (!feed || !text) return;
  const bubble = document.createElement("div");
  bubble.className = `bubble ${role === "user" ? "bubble-user" : "bubble-app"}`;
  bubble.innerHTML = `<span class="bubble-label">${role === "user" ? "You" : "ClaimSathi"}</span><p>${esc(text)}</p>`;
  feed.append(bubble);
  feed.scrollTop = feed.scrollHeight;
}

function flashVoiceField(input) {
  const label = input.closest("label");
  if (!label) return;
  label.classList.remove("voice-filled");
  void label.offsetWidth;
  label.classList.add("voice-filled");
  setTimeout(() => label.classList.remove("voice-filled"), 1900);
}

function applyVoiceField(field, value) {
  if (!state.claim || value == null) return;
  if (field === "intake_text") {
    const story = $("#story-input");
    if (story) story.value = value;
  } else {
    const input = $(`[data-field="${field}"]`);
    if (input) {
      input.value = value;
      flashVoiceField(input);
    }
  }
  clearTimeout(voiceSaveTimer);
  voiceSaveTimer = setTimeout(async () => {
    try {
      await saveFields();
    } catch (e) {
      toast(`The spoken answer was not saved: ${e.message}`, true);
    }
  }, 350);
}

async function guardedVoiceSpeech(text) {
  if (!state.sieStatus.configured || !state.claim) return text;
  if (!$("#sie-consent").checked) return null;
  try {
    const guard = await api(`/claims/${state.claim.id}/sie-guard`, {
      method: "POST",
      body: JSON.stringify({ text, processing_consent: true }),
    });
    return guard.allowed && guard.message ? guard.message : null;
  } catch {
    return null;
  }
}

function startVoiceConversation() {
  if (!state.claim) return toast("Start a claim first.", true);
  if (voiceFlow) return voiceFlow;
  if (!window.ClaimSathiVoice) {
    toast("The voice conversation could not load. Refresh the page and try again.", true);
    return null;
  }
  voiceFlow = new window.ClaimSathiVoice.Flow({
    onMessage: ({ role, text }) => voiceBubble(role, text),
    onStep: (label) => {
      $("#voice-step").textContent = label;
    },
    onLanguage: (lang) => {
      $("#language-select").value = lang;
    },
    onListening: (listening) => {
      const mic = $("#voice-mic");
      mic.classList.toggle("listening", listening);
      mic.setAttribute("aria-pressed", String(listening));
      $("#voice-hint").textContent = listening
        ? "Listening… speak naturally"
        : "Tap the microphone to answer";
    },
    onTranscript: (text) => {
      $("#live-transcript").textContent = text || "";
    },
    onField: (field, value) => applyVoiceField(field, value),
    onAction: (name) => runVoiceAction(name),
    canListen: () => Boolean($("#speech-consent")?.checked),
    onNeedsConsent: () => {
      const hint = $("#voice-hint");
      if (hint) hint.textContent = "Turn on voice input to answer by speaking, or use “Type instead”";
      const enable = $("#voice-enable");
      if (enable) enable.classList.remove("hidden");
      toast("Turn on voice input to speak, or use “Type instead”.", true);
    },
    onUnsupported: () => {
      $("#voice-hint").textContent = "This browser can’t listen. Use “Type instead”.";
    },
    onError: (message) => toast(message, true),
    guardSpeech: (text) => guardedVoiceSpeech(text),
  });
  const initial = {};
  for (const [field, value] of Object.entries(state.claim.confirmed || {})) {
    if (value) initial[field] = value;
  }
  if (state.claim.intake_text) initial.intake_text = state.claim.intake_text;
  voiceFlow.start(initial);
  const hint = $("#voice-hint");
  if (hint) hint.textContent = "Conversation started · tap the mic to speak, or use “Type instead”";
  syncVoiceConsent();
  return voiceFlow;
}

async function voiceProcess() {
  if (!state.claim) return;
  if (state.authMode === "oidc" && !$("#claim-prep-consent").checked) {
    toast("Review and record claim-preparation consent first.", true);
    voiceFlow?.processFailed("क्लेम तैयारी की सहमति पहले दर्ज करें।");
    return;
  }
  try {
    await saveFields();
    state.claim = await api(`/claims/${state.claim.id}/process`, {
      method: "POST",
      body: JSON.stringify({
        processing_consent: state.sieStatus.configured && $("#sie-consent").checked,
      }),
    });
    renderCase();
    await refreshClaims();
    await voiceFlow?.reviewResult(state.claim);
  } catch (e) {
    toast(e.message, true);
    voiceFlow?.processFailed(e.message);
  }
}

async function voiceApprove() {
  if (!state.claim) return;
  if (state.claim.status !== "READY_FOR_REVIEW") {
    toast("Check what’s ready before approving.", true);
    voiceFlow?.processFailed("पहले “Check what’s ready” दबाइए।");
    return;
  }
  try {
    await api(`/claims/${state.claim.id}/approval`,
      {
        method: "POST",
        body: JSON.stringify({ confirmed: true }),
      });
    state.claim = await api(`/claims/${state.claim.id}/package`);
    renderCase();
    await refreshClaims();
    toast("Your preparation package is ready to download.");
    await voiceFlow?.approvalComplete(state.claim);
  } catch (e) {
    toast(e.message, true);
    voiceFlow?.processFailed(e.message);
  }
}

async function runVoiceAction(name) {
  if (!state.claim) return;
  if (name === "OPEN_FILE_PICKER") {
    state.pendingKind = voiceDocAsks === 0 ? "hospital_bill" : "other";
    voiceDocAsks += 1;
    // A file dialog needs a live user gesture. The spoken prompt finishes
    // after that gesture expires, so open it only when activation remains and
    // otherwise point at the button the claimant can tap.
    const active = navigator.userActivation ? navigator.userActivation.isActive : false;
    if (active) $("#file-input").click();
    // Even with activation, some browsers ignore a scripted click. Always
    // point at the button so the claimant is never stuck without an upload.
    const button = $("#add-docs");
    if (button) {
      button.classList.add("voice-attention");
      setTimeout(() => button.classList.remove("voice-attention"), 6000);
    }
    if (!active) {
      if (button) button.scrollIntoView({ behavior: "smooth", block: "center" });
      toast("Tap “Add documents” to attach the bill, or say “bas” if you have nothing to add.");
    }
    return;
  }
  if (name === "PROCESS") return voiceProcess();
  if (name === "APPROVE") return voiceApprove();
  if (name === "NEW_CLAIM") {
    resetVoiceConversation();
    return newClaim();
  }
}

function bind() {
  // Re-render the same source selection when zoom changes; percentages keep
  // the highlight correctly aligned with responsive canvas/image dimensions.
  document.addEventListener("change", async evt => {
    if (!evt.target.matches("[data-source-zoom], [data-source-page]")) return;
    const viewer = evt.target.closest("[data-source-viewer]");
    if (!viewer || !state.claim || $("[data-source-frame]", viewer)?.classList.contains("hidden")) return;
    const doc = state.claim.documents.find(d => d.id === viewer.dataset.documentId);
    if (!doc) return;
    const page = Number($("[data-source-page]", viewer)?.value || 1);
    const previous = viewer._sourceSelection || {};
    await openBillSource(viewer, doc, {
      page, geometry: previous.page === page ? previous.geometry : null,
      quote: previous.page === page ? previous.quote : "" });
  });
  document.addEventListener("click", async (evt) => {
    const privacyButton=evt.target.closest("[data-privacy-screen-document]");
    if(privacyButton&&state.claim){
      const id=privacyButton.dataset.privacyScreenDocument;
      const result=privacyButton.closest("[data-sie-evidence]")?.querySelector("[data-privacy-screen-result]");
      if(!result)return;
      result.textContent="Scanning extracted text locally without SIE…";
      try{
        const report=await api("/claims/"+state.claim.id+"/privacy-screen?document_id="+encodeURIComponent(id));
        result.textContent="Local potential identifiers: "+report.span_count+
          " ("+(report.categories.join(", ")||"none found")+"). No external inference. "+
          "Not a guarantee of anonymization; seek authorization before sharing clinical text.";
      }catch(e){result.textContent="Privacy preview unavailable: "+e.message;}
      return;
    }
    const classifyButton=evt.target.closest("[data-sie-expense-classify]");
    if(classifyButton&&state.claim){
      if(!state.sieStatus.ready||!$("#sie-consent")?.checked)
        return toast("Connect SIE and confirm Optional SIE Inference processing consent first.",true);
      const doc=state.claim.documents.find(d=>d.id===classifyButton.dataset.sieExpenseClassify);
      const item=doc?.bill_review?.items?.find(r=>r.id===classifyButton.dataset.sieExpenseItem);
      if(!doc||!item)return toast("An extracted OCR bill line is required.",true);
      classifyButton.disabled=true;
      try{
        const result=await api("/claims/"+state.claim.id+"/sie-expense-classify",{
          method:"POST",body:JSON.stringify({document_id:doc.id,item_id:item.id,processing_consent:true})
        });
        state.claim=await api("/claims/"+state.claim.id);
        renderCase();
        toast(result.disagreement?"SIE category disagrees with the baseline; verify against the original bill.":
          result.model_candidate_category_id?
            "Unverified SIE category suggestion saved. Please confirm the original row.":
            "Classifier abstained; manual terminology review remains required.");
      }catch(e){classifyButton.disabled=false;toast(e.message,true);}
      return;
    }
    const visualRun=evt.target.closest("[data-visual-bill-run]");
    if(visualRun&&state.claim){
      if(!state.sieStatus.ready||!$("#sie-consent")?.checked)
        return toast("Connect SIE and confirm the Optional SIE Inference processing consent first.",true);
      const doc=state.claim.documents.find(d=>d.id===visualRun.dataset.visualBillRun);
      if(!doc||doc.kind!=="hospital_bill")return toast("Hospital bill image not available.",true);
      visualRun.disabled=true;
      try{
        await api("/claims/"+state.claim.id+"/sie-visual-bill",{method:"POST",body:JSON.stringify({
          document_id:doc.id,processing_consent:true,force_reprocess:Boolean(doc.visual_verification)})});
        state.claim=await api("/claims/"+state.claim.id);
        renderCase();
        const result=state.claim.documents.find(d=>d.id===doc.id)?.visual_verification;
        toast(result?.warnings?.length?
          "Visual review flagged possible OCR/image issues; check the original and correct or rescan.":
          "Visual comparison saved as unverified evidence. Review the original bill.");
      }catch(e){visualRun.disabled=false;toast(e.message,true);}
      return;
    }
    const visualAck=evt.target.closest("[data-visual-bill-ack]");
    if(visualAck&&state.claim){
      const panel=visualAck.closest("[data-visual-bill-document]");
      if(!panel?.querySelector("[data-visual-original-checked]")?.checked)
        return toast("Open the original bill and confirm your inspection before acknowledging.",true);
      const doc=state.claim.documents.find(d=>d.id===visualAck.dataset.visualBillAck);
      if(!doc?.visual_verification)return toast("Visual findings not available.",true);
      visualAck.disabled=true;
      try{
        await api("/claims/"+state.claim.id+"/visual-bill-ack",{method:"POST",body:JSON.stringify({
          document_id:doc.id,acknowledged:true,source_sha256:doc.visual_verification.source_sha256,
          ocr_text_sha256:doc.visual_verification.ocr_text_sha256})});
        state.claim=await api("/claims/"+state.claim.id);
        renderCase();
        toast("Original-image inspection acknowledged. OCR values remain unchanged and still require verification.");
      }catch(e){visualAck.disabled=false;toast(e.message,true);}
      return;
    }
    const manualButton = evt.target.closest("[data-bill-add-item-document]");
    if (manualButton && state.claim) {
      const doc = state.claim.documents.find(d => d.id === manualButton.dataset.billAddItemDocument);
      const entry = manualButton.closest("[data-bill-manual-form]");
      if (!doc || !entry) return toast("Bill source unavailable for manual review.", true);
      if (!$("[data-manual-source-checked]", entry)?.checked)
        return toast("Confirm you checked the line against the original document.", true);
      const field = name => $(name, entry)?.value.trim() || "";
      const page = Number(field("[data-manual-page]"));
      if (!Number.isInteger(page) || page < 1 || page > (doc.bill_review?.source_page_count || 1))
        return toast("Enter a valid original document page number.", true);
      manualButton.disabled = true;
      try {
        await api("/claims/" + state.claim.id + "/bill-review", {
          method: "POST", body: JSON.stringify({
            document_id: doc.id, ...billReviewPrecondition(doc), decisions: [],
            new_items: [{
              source_page: page, source_image_checked: true,
              description: field("[data-manual-description]"),
              quantity: field("[data-manual-quantity]"),
              unit_price_rupees: field("[data-manual-unit-price]"),
              discount_rupees: field("[data-manual-discount]"),
              tax_rupees: field("[data-manual-tax]"),
              total_rupees: field("[data-manual-total]")
            }]
          })
        });
        state.claim = await api("/claims/" + state.claim.id);
        renderCase();
        toast("Claimant-entered line saved; independent source review is still required.");
      } catch (e) {
        manualButton.disabled = false;
        toast(e.message, true);
      }
      return;
    }
    const reloadReview = evt.target.closest("[data-bill-reload]");
    if (reloadReview && state.claim) {
      state.claim = await api("/claims/" + state.claim.id);
      renderCase();
      toast("Latest bill review loaded; unsaved form edits were not submitted.");
      return;
    }
    const fieldSource = evt.target.closest("[data-bill-source-item], [data-bill-total-source]");
    if (fieldSource && state.claim) {
      const docId = fieldSource.dataset.billSourceDocument ||
        fieldSource.dataset.billTotalSourceDocument;
      const doc = state.claim.documents.find(d => d.id === docId);
      const viewer = fieldSource.closest(".bill-review")?.querySelector("[data-source-viewer]");
      if (!doc || !viewer) return toast("Original bill unavailable.", true);
      const source = fieldSource.dataset.billSourceItem ?
        doc.bill_review?.items.find(i => i.id === fieldSource.dataset.billSourceItem)?.source :
        doc.bill_review?.normalization_candidates?.[Number(fieldSource.dataset.billTotalSource)]?.source;
      if (!source) return toast("This field has no original source reference.", true);
      const singlePage = (doc.bill_review?.source_page_count || 1) === 1;
      const physical = Number.isInteger(source.physical_page) ? source.physical_page :
        singlePage ? 1 : null;
      if (!physical) {
        toast("Physical PDF page is unverified. Select a page manually in the original viewer.", true);
        return;
      }
      await openBillSource(viewer, doc, { page: physical,
        geometry: source.geometry || null, quote: source.quote || "" });
      return;
    }
    const sourceButton = evt.target.closest("[data-source-open]");
    if (sourceButton && state.claim) {
      const viewer = sourceButton.closest("[data-source-viewer]");
      const doc = state.claim.documents.find(d => d.id === viewer?.dataset.documentId);
      if (!doc || !viewer) return toast("The original document is unavailable.", true);
      await openBillSource(viewer, doc, {
        page: Number($("[data-source-page]", viewer)?.value || 1) });
      return;
    }
    const enrichButton = evt.target.closest("[data-sie-enrich-document]");
    if (enrichButton && state.claim) {
      if (!$("#sie-consent")?.checked)
        return toast("Confirm that these files may be processed by the configured SIE service before the evidence pass.", true);
      const includeTranslation = Boolean(enrichButton.closest("[data-sie-evidence]")
        ?.querySelector("[data-sie-enrich-translate]")?.checked);
      enrichButton.disabled = true;
      try {
        const result = await api("/claims/" + state.claim.id + "/sie-enrich", {
          method: "POST", body: JSON.stringify({ document_id: enrichButton.dataset.sieEnrichDocument,
            processing_consent: true, include_translation: includeTranslation })
        });
        state.claim = await api("/claims/" + state.claim.id);
        renderCase();
        const models = Object.keys(result.sie_evidence?.evidence?.models || {});
        toast("SIE evidence saved: " + (models.join(", ") || "no model result") +
          ". Nothing was adopted; verify the original bill.");
      } catch (e) {
        enrichButton.disabled = false;
        toast(e.message, true);
      }
      return;
    }
    const retryButton = evt.target.closest("[data-ocr-retry-document]");
    if (retryButton && state.claim) {
      if (!$("#sie-consent")?.checked)
        return toast("Confirm that these files may be processed by the configured SIE service before retrying OCR.", true);
      retryButton.disabled = true;
      try {
        const result = await api("/claims/" + state.claim.id + "/retry-ocr", {
          method: "POST", body: JSON.stringify({ document_id: retryButton.dataset.ocrRetryDocument, processing_consent: true })
        });
        state.claim = await api("/claims/" + state.claim.id);
        renderCase();
        const statuses = result.comparison?.statuses || [];
        const recorded = (result.candidates || []).filter((c) => c.inference_used);
        if (!result.retry?.attempted || !recorded.length) {
          toast("No retry was justified: " + (result.retry?.blocked_reason || (result.retry?.triggers || []).join(", ") || "no uncertainty trigger") + ".");
        } else if (statuses.includes("CANDIDATES_CONFLICT")) {
          toast("A second reading was recorded and disagrees with the first. Check the original and confirm the amount.");
        } else {
          toast("A second reading was recorded. It is evidence only — confirm the amount on the original bill.");
        }
      } catch (e) {
        retryButton.disabled = false;
        toast(e.message, true);
      }
      return;
    }
    const rejectButton = evt.target.closest("[data-bill-reject-document]");
    if (rejectButton && state.claim) {
      const doc = state.claim.documents.find(d => d.id === rejectButton.dataset.billRejectDocument);
      if (!doc) return toast("Original bill no longer exists.", true);
      rejectButton.disabled = true;
      try {
        await api("/claims/" + state.claim.id + "/bill-review", {
          method: "POST", body: JSON.stringify({ document_id: rejectButton.dataset.billRejectDocument,
            ...billReviewPrecondition(doc), decisions: [{ item_id: rejectButton.dataset.billItemId, action: "reject" }] })
        });
        state.claim = await api("/claims/" + state.claim.id);
        renderCase();
        toast("Row marked as not on the bill. The extracted row and its source are preserved.");
      } catch (e) {
        rejectButton.disabled = false;
        toast(e.message, true);
      }
      return;
    }
    const totalButton = evt.target.closest("[data-bill-total-review-document]");
    if (totalButton && state.claim) {
      const doc = state.claim.documents.find((d) => d.id === totalButton.dataset.billTotalReviewDocument);
      const index = Number(totalButton.dataset.billTotalReviewIndex);
      const candidate = doc?.bill_review?.normalization_candidates?.[index];
      const entry = totalButton.closest("[data-bill-total-candidate-row]");
      const text = $("[data-bill-total-candidate]", entry)?.value.trim() || "";
      const actual = rupeesToPaiseForCompare(text);
      if (!candidate || actual == null) return toast("Enter and verify a valid total amount.", true);
      const action = actual === candidate.amount_paise ? "confirm" : "correct";
      totalButton.disabled = true;
      try {
        await api("/claims/" + state.claim.id + "/bill-review", {
          method: "POST", body: JSON.stringify({
            document_id: doc.id, ...billReviewPrecondition(doc), decisions: [],
            total_decision: { candidate_index: index, action, total_rupees: text }
          })
        });
        state.claim = await api("/claims/" + state.claim.id);
        renderCase();
        toast("Total review recorded separately from the unmodified OCR source.");
      } catch (e) {
        totalButton.disabled = false;
        toast(e.message, true);
      }
      return;
    }
    const button = evt.target.closest("[data-bill-review-document]");
    if (!button || !state.claim) return;
    const doc = state.claim.documents.find((item) => item.id === button.dataset.billReviewDocument);
    const item = doc?.bill_review?.items.find((entry) => entry.id === button.dataset.billItemId);
    const row = button.closest("[data-bill-item]");
    if (!doc || !item || !row) return toast("Bill source is unavailable. Review remains held.", true);
    const description = $("[data-bill-description]", row)?.value.trim() || "";
    const total = $("[data-bill-total]", row)?.value.trim() || "";
    let unchanged = description === item.extracted.description &&
      rupeesToPaiseForCompare(total) === item.extracted.reported_total_paise;
    const corrections = {};
    const quantity = $("[data-bill-quantity]", row)?.value.trim() || "";
    if (quantity !== (item.extracted.quantity ?? "")) {
      unchanged = false;
      corrections.quantity = quantity;
    }
    for (const [selector, target, field] of [
      ["[data-bill-unit-price]", "unit_price_paise", "unit_price_rupees"],
      ["[data-bill-discount]", "discount_paise", "discount_rupees"],
      ["[data-bill-tax]", "tax_paise", "tax_rupees"]
    ]) {
      const value = $(selector, row)?.value.trim() || "";
      if (rupeesToPaiseForCompare(value) !== (item.extracted[target] ?? null)) {
        unchanged = false;
        corrections[field] = value;
      }
    }
    button.disabled = true;
    try {
      await api(`/claims/${state.claim.id}/bill-review`, {
        method: "POST",
        body: JSON.stringify({ document_id: doc.id, ...billReviewPrecondition(doc), decisions: [{
          item_id: item.id,
          action: unchanged ? "confirm" : "correct",
          description,
          total_rupees: total,
          ...corrections,
        }] }),
      });
      state.claim = await api(`/claims/${state.claim.id}`);
      renderCase();
      const updated = state.claim.documents.find((entry) => entry.id === doc.id)?.bill_review;
      toast(updated?.status === "DISCREPANCY_HOLD" ? "Bill discrepancy remains on hold for review." : "Bill line review saved. Original extraction is unchanged.");
    } catch (e) {
      button.disabled = false;
      toast(e.message, true);
    }
  });
  $("#start-claim").onclick = () => newClaim();
  $("#empty-start").onclick = () => newClaim();
  $("#sample-claim").onclick = sampleClaim;
  $("#empty-sample").onclick = sampleClaim;
  $("#back-home").onclick = () => {
    stopRecording();
    resetVoiceConversation();
    showScreen("home");
    refreshClaims();
  };
  $("#voice-mic").onclick = () => {
    if (!state.claim) return toast("Start a claim first.", true);
    if (!voiceFlow) return startVoiceConversation();
    voiceFlow.toggleListening();
  };
  $("#chip-skip").onclick = () => voiceFlow?.skip();
  $("#chip-repeat").onclick = () => voiceFlow?.repeat();
  $("#chip-type").onclick = () => {
    const form = $("#voice-typed-form");
    if (!form) return;
    form.classList.toggle("hidden");
    if (!form.classList.contains("hidden")) $("#voice-typed").focus();
  };
  $("#voice-enable").onclick = () => {
    const box = $("#speech-consent");
    if (box) {
      box.checked = true;
      box.dispatchEvent(new Event("change", { bubbles: true }));
    }
    syncVoiceConsent();
    if (!state.claim) return toast("Start a claim first.", true);
    if (!voiceFlow) startVoiceConversation();
    else voiceFlow.toggleListening();
  };
  $("#chip-doc").onclick = () => {
    if (!state.claim) return toast("Start a claim first.", true);
    // A real tap keeps the file dialog allowed, unlike a scripted click later.
    state.pendingKind = voiceDocAsks === 0 ? "hospital_bill" : "other";
    voiceDocAsks += 1;
    $("#file-input").click();
  };
  $("#speech-consent")?.addEventListener("change", syncVoiceConsent);
  $("#voice-typed-form").onsubmit = (event) => {
    event.preventDefault();
    const input = $("#voice-typed");
    const value = input.value.trim();
    if (!value) return;
    input.value = "";
    if (!state.claim) return toast("Start a claim first.", true);
    if (!voiceFlow) startVoiceConversation();
    voiceFlow?.submitTyped(value);
  };
  $("#nav-home").onclick = () => {
    showScreen("home");
    refreshClaims();
  };
  $("#save-story").onclick = saveStory;
  $("#process-btn").onclick = processClaim;
  $("#settlement-check").onclick = reconcileSettlement;
  $("#sie-analyze").onclick = runSIEAnalysis;
  $("#sie-image-qa-run").onclick = runSIEImageQA;
  $("#claim-readiness-refresh").onclick = loadClaimReadiness;
  $("#claim-readiness-locale").onchange = loadClaimReadiness;
  $("#claim-readiness-decide").onclick = ()=>askReadinessSIE("readiness-decide");
  $("#claim-readiness-translate").onclick = ()=>askReadinessSIE("readiness-translate");
  $("#phase6-prepare-form").onsubmit=async(event)=>{
    event.preventDefault();if(state.authRole!=="administrator"||!state.claim)return;
    const schedule=$("#phase6-schedule").value;if(!schedule)return toast("Attach/select the exact policy schedule before preparing review.",true);
    try{await api("/claims/"+encodeURIComponent(state.claim.id)+"/expert-review/prepare",{method:"POST",body:JSON.stringify({schedule_document_id:schedule})});await loadPhase6Review();toast("Evidence-bound review artifact prepared. External verification remains pending.");}
    catch(e){toast(e.message,true);}
  };
  $("#phase6-assign-form").onsubmit=async(event)=>{
    event.preventDefault();if(state.authRole!=="administrator"||!state.claim)return;
    const form=$("#phase6-assign-form");
    try{await api("/claims/"+encodeURIComponent(state.claim.id)+"/expert-review/assign",{method:"POST",body:JSON.stringify({base_revision:Number(form.dataset.revision),reviewer_subject:$("#phase6-reviewer-subject").value.trim(),reviewer_scope:$("#phase6-reviewer-scope").value})});$("#phase6-reviewer-subject").value="";await loadPhase6Review();toast("Assignment recorded. Identity and professional qualifications remain pending verification.");}
    catch(e){toast(e.message,true);}
  };
  $("#phase6-submit-form").onsubmit=async(event)=>{
    event.preventDefault();if(state.authRole!=="reviewer"||!state.claim)return;
    const form=$("#phase6-submit-form");
    try{const result=await api("/claims/"+encodeURIComponent(state.claim.id)+"/expert-review/submit",{method:"POST",body:JSON.stringify({base_revision:Number(form.dataset.revision),artifact_sha256:form.dataset.hash,target_id:$("#phase6-target").value,decision:$("#phase6-decision").value,rationale:$("#phase6-rationale").value.trim()})});$("#phase6-rationale").value="";await loadPhase6Review();toast(result.effective===false?"Assertion recorded; it is not effective approval.":"Assertion recorded; review status remains externally verified.");}
    catch(e){toast(e.message,true);}
  };
  $("#phase6-profile-form").onsubmit=async(event)=>{
    event.preventDefault();if(state.authRole!=="reviewer")return;
    const scope=$$('input[name="phase6-scope"]:checked').map(input=>input.value);
    if(!scope.length)return toast("Choose at least one requested review scope.",true);
    try{await api("/expert-review/profile",{method:"POST",body:JSON.stringify({claimed_professional_role:$("#phase6-claimed-role").value.trim(),credential_summary:$("#phase6-credential-summary").value.trim(),scope,independence_declaration:$("#phase6-independence").checked?"Declared; pending independent verification.":"",conflict_declaration:$("#phase6-conflicts").value.trim()})});await loadPhase6Review();toast("Self-reported profile saved; all verification remains pending.");}
    catch(e){toast(e.message,true);}
  };
  $("#phase6-verification-form").onsubmit=async(event)=>{
    event.preventDefault();if(state.authRole!=="administrator")return;
    const subject=encodeURIComponent($("#phase6-verify-subject").value.trim());
    try{await api("/expert-review/profiles/"+subject+"/verification-evidence",{method:"POST",body:JSON.stringify({verification_type:$("#phase6-verification-type").value,evidence_reference:$("#phase6-verification-reference").value.trim()})});$("#phase6-verification-reference").value="";await loadPhase6Review();toast("Reference recorded. Verification remains pending without a trusted verifier.");}
    catch(e){toast(e.message,true);}
  };
  $$(".purpose-consent").forEach((checkbox)=>checkbox.onchange = async () => {
    if(state.authMode==="oidc") {
      if(!state.claim){checkbox.checked=false;return toast("Open or create your claim before recording processing consent.",true);}
      try { await api("/privacy/consent",{method:"POST",body:JSON.stringify({claim_id:state.claim.id,purpose:checkbox.dataset.purpose,consented:checkbox.checked,copy_version:state.consentCopyVersion})}); }
      catch(e){checkbox.checked=false;return toast(e.message,true);}
    }
    renderSIEControls();
  });
  $("#privacy-export").onclick=async()=>{
    if(!state.claim)return toast("Open a claim first.",true);
    try{const value=await api("/privacy/export?claim_id="+encodeURIComponent(state.claim.id));const blob=new Blob([JSON.stringify(value,null,2)],{type:"application/json"});const link=document.createElement("a");link.href=URL.createObjectURL(blob);link.download="claimsathi-"+state.claim.id+"-export.json";link.click();URL.revokeObjectURL(link.href);}
    catch(e){toast(e.message,true);}
  };
  $("#privacy-delete").onclick=async()=>{
    if(!state.claim)return toast("Open a claim first.",true);
    if(!window.confirm("Delete this claim and its uploaded files from this app? Backups are not managed here."))return;
    try{await api("/privacy/data",{method:"DELETE",body:JSON.stringify({claim_id:state.claim.id})});state.claim=null;showScreen("home");await refreshClaims();toast("Claim data deleted from this app. Backup expiry is not managed here.");}
    catch(e){toast(e.message,true);}
  };
  $("#add-docs").onclick = () => {
    state.pendingKind = "other";
    $("#file-input").click();
  };
  $("#file-input").onchange = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length) return;
    const before = state.claim?.documents?.length || 0;
    await uploadFiles(files);
    if (voiceFlow && (state.claim?.documents?.length || 0) > before) {
      voiceFlow.documentsUploaded();
    }
  };
  $("#record-btn").onclick = () =>
    state.recorder?.state === "recording" ? stopRecording() : startRecording();
  $("#stop-record").onclick = stopRecording;
  $("#approve-check").onchange = (e) =>
    ($("#approve-btn").disabled =
      !e.target.checked || state.claim?.status !== "READY_FOR_REVIEW");
  $("#approve-btn").onclick = approve;
  $("#claim-question-form").onsubmit = async (event) => {
    event.preventDefault();
    const output = $("#claim-answer");
    if (!state.claim) { output.textContent = "Open a claim first."; return; }
    try {
      const result = await api(`/claims/${state.claim.id}/qa`, {
        method: "POST",
        body: JSON.stringify({ question: $("#claim-question").value,
          processing_consent: $("#sie-consent").checked }),
      });
      output.textContent = result.answer;
      output.dataset.guardVerdict = result.guard?.verdict || "unavailable";
    } catch (error) {
      output.textContent = "This response needs review before it can be displayed.";
      output.dataset.guardVerdict = "unavailable";
    }
  };
  $("#help-btn").onclick = () => $("#info-dialog").showModal();
  $("#trust-more").onclick = () => $("#info-dialog").showModal();
  $("#privacy-link").onclick = (e) => {
    e.preventDefault();
    $("#info-dialog").showModal();
  };
  $("#ask-help").onclick = () =>
    $(".documents-panel").scrollIntoView({ behavior: "smooth" });
  // Language choices apply before a claim is created; once created, its
  // stored locale remains authoritative until the server explicitly supports
  // locale changes. We never silently relabel a previous claim's language.
  $$("[data-start-locale]").forEach(button=>{
    button.onclick=()=>{
      const locale=button.dataset.startLocale;
      if(!["en","hi","hinglish"].includes(locale))return;
      $("#language-select").value=locale;
      const hints={
        hi:"हिन्दी में शुरू करें · Speak or type. Microphone permission is optional.",
        hinglish:"Hinglish mein shuru karein · Bolna ya type karna, dono theek hain.",
        en:"Start in English · Speak or type. Microphone permission is optional."
      };
      $("#home-language-help").textContent=hints[locale];
      $$("[data-start-locale]").forEach(b=>
        b.setAttribute("aria-pressed",String(b.dataset.startLocale===locale)));
    };
  });
  $("#journey-next").onclick=()=>{
    const selector=$("#journey-next").dataset.target;
    const target=selector?$(selector):null;
    if(!target||target.closest(".hidden"))return;
    target.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?
      "auto":"smooth",block:"center"});
    if(target.matches("input,textarea,button,select"))target.focus({preventScroll:true});
  };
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
  try {
    const h=await fetch("/api/health",{credentials:"same-origin"}).then(r=>r.json());
    state.authMode=h.mode||"local-demo";
    $("#runtime-badge").innerHTML=state.authMode==="oidc"?"<i></i> Secure account":"<i></i> Local demo";
    if(state.authMode==="oidc") {
      const session=await fetch("/auth/csrf",{credentials:"same-origin"});
      if(session.status===401){window.location.assign("/auth/login");return;}
      if(!session.ok)throw Error("Secure session could not be initialized.");
      const data=await session.json();state.csrfToken=data.csrf_token;state.consentCopyVersion=data.consent_copy_version;state.authRole=data.role;
      $("#account-label").textContent="Signed-in account";
      $("#account-detail").textContent=({claimant:"Claimant workspace",reviewer:"Assigned reviewer",administrator:"Tenant administrator"})[data.role]||"Secure workspace";
      $("#sample-claim").classList.add("hidden");
      $("#empty-sample").classList.add("hidden");
      $("#claim-prep-consent-row").classList.remove("hidden");
      const action=$("#auth-action");action.textContent="Sign out";action.classList.remove("hidden");
      action.onclick=async()=>{
        action.disabled=true;
        try {
          const response=await fetch("/auth/logout",{method:"POST",credentials:"same-origin",headers:{"x-csrf-token":state.csrfToken}});
          if(!response.ok)throw Error(response.status===401?"Session expired. Sign in again.":"Could not sign out.");
          state.csrfToken=null;
          window.location.assign("/auth/login");
        }catch(e){action.disabled=false;toast(e.message,true);}
      };
      $("#privacy-actions").classList.remove("hidden");
    }
  } catch { toast("Authentication service is unavailable.",true);return; }
  renderUploads();
  bind();
  await refreshClaims();
  try {
    const h = await fetch("/api/health").then((r) => r.json());
    if (h.mode !== state.authMode) toast("Unexpected runtime mode.");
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
