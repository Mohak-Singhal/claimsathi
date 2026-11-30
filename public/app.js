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
};
const kinds = [
  ["hospital_bill", "▤", "Hospital bill", "Final bill & breakdown"],
  ["payment_receipt", "₹", "Payment receipt", "Proof of payment"],
  ["discharge_summary", "＋", "Discharge summary", "Hospital discharge note"],
  ["policy_schedule", "▧", "Policy schedule", "Policy number & UIN"],
  ["claim_form", "☷", "Claim form", "Insurer form, if available"],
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
    throw Error(data?.error?.message || "Something went wrong. Try again.");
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
  renderReview();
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
  const questions = c.questions || [];
  $("#questions-box").innerHTML = questions.length
    ? `<div class="question-list"><h3>To keep this accurate, please check:</h3><ul>${questions.map((q) => `<li>${esc(q.question)}</li>`).join("")}</ul></div>`
    : "";
  $("#findings-box").innerHTML = (c.findings || [])
    .map(
      (f) =>
        `<div class="finding-card"><h3>${f.status === "hold" ? "Manual review needed" : "Document check"}</h3><p>${esc(f.summary)}<br><span>${f.evidence.length} uploaded source(s) linked · page references need claimant review</span></p></div>`,
    )
    .join("");
  $("#approve-check").checked = false;
  $("#approve-btn").disabled = c.status !== "READY_FOR_REVIEW";
  $("#export-links").classList.toggle(
    "hidden",
    !["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status),
  );
  if (["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status)) showExports();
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
      body: "{}",
    });
    renderCase();
    await refreshClaims();
    $("#review-panel").scrollIntoView({ behavior: "smooth", block: "center" });
    speakSummary();
  } catch (e) {
    toast(e.message, true);
  }
}
function speakSummary() {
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
    questions: c.questions,
    disclaimer:
      "Preparation support only. No insurer decision or guarantee. External submission was not performed.",
    audit: c.audit,
  };
}
function evidenceMarkdown() {
  const c = state.claim;
  return `# ClaimSathi supporting-document index\n\nClaim: ${c.id}\nStatus: ${c.status}\nPrepared: ${new Date().toISOString()}\n\n## Documents\n${c.documents.map((d) => `- ${d.name} — ${d.kind.replaceAll("_", " ")}; SHA-256 ${d.sha256}; source ID ${d.id}. Review page references on the original document.`).join("\n") || "- No documents attached."}\n\n## Findings\n${c.findings.map((f) => `- ${f.summary}`).join("\n") || "- No findings."}\n\n## Missing / clarification\n${c.questions.map((q) => `- ${q.question}`).join("\n") || "- None recorded."}\n\nThis is not an insurer-approved claim decision. Confirm all facts and policy terms before submission. No signature or professional certification was generated.`;
}
function printableHTML() {
  const c = state.claim;
  const field = (label, val) =>
    `<tr><th>${esc(label)}</th><td>${esc(val || "Not provided")}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>ClaimSathi claim preparation sheet</title><style>body{font:14px Arial,sans-serif;max-width:760px;margin:35px auto;color:#17312e}h1{font-size:22px}p{line-height:1.5}table{border-collapse:collapse;width:100%;margin:20px 0}td,th{border:1px solid #ccd8d2;padding:9px;text-align:left}th{width:35%;background:#f2f6f4}.note{background:#f2f6f4;padding:12px}@media print{button{display:none}}</style></head><body><h1>Health reimbursement claim — preparation sheet</h1><p>Claim reference: ${c.id}</p><p class="note"><b>Not an insurer decision:</b> This sheet is prepared for your review. Check your insurer's current form and policy. ClaimSathi has not submitted this claim and does not guarantee reimbursement.</p><table>${field("Patient name", c.confirmed.patient_name)}${field("Policy number", c.confirmed.policy_number)}${field("Policy UIN", c.confirmed.uin)}${field("Hospital", c.confirmed.hospital)}${field("Admission date", c.confirmed.admission_date)}${field("Discharge date", c.confirmed.discharge_date)}${field("Final bill total (₹)", c.confirmed.total_bill_rupees)}${field("Amount paid (₹)", c.confirmed.paid_rupees)}</table><h2>Documents attached</h2><ul>${c.documents.map((d) => `<li>${esc(d.name)} — ${esc(d.kind.replaceAll("_", " "))}</li>`).join("")}</ul><h2>Review notes</h2><ul>${c.findings.map((f) => `<li>${esc(f.summary)}</li>`).join("")}${c.questions.map((q) => `<li>Follow up: ${esc(q.question)}</li>`).join("")}</ul><p>Claimant signature: ____________________ &nbsp; Date: ______________</p><p>Hospital / medical certification fields have not been completed. This document is a preparation sheet and does not replace the insurer's official claim form.</p><button onclick="window.print()">Print / Save as PDF</button></body></html>`;
}
function showExports() {
  const box = $("#export-links");
  box.innerHTML =
    '<a href="#" id="download-json">↓ Claim JSON</a><a href="#" id="download-index">↓ Evidence index</a><a href="#" id="download-form">↓ Printable claim sheet</a><span class="subhead">No insurer submission was made.</span>';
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
  $("#download-form").onclick = (e) => {
    e.preventDefault();
    dataDownload("claim-preparation-sheet.html", "text/html", printableHTML());
  };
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
}
document.addEventListener("DOMContentLoaded", init);
