"use strict";
const fs = require("node:fs");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

// Rebuild slide 4 from the reviewed five-page PDF while retaining slides 1–3 and 5.
(async () => {
  const source = await PDFDocument.load(fs.readFileSync("outputs/ClaimSathi-Pitch.pdf"));
  if (source.getPageCount() !== 5) throw new Error("Expected the reviewed five-page pitch PDF");
  const output = await PDFDocument.create();
  for (const page of await output.copyPages(source, [0, 1, 2])) output.addPage(page);

  const page = output.addPage([960, 540]);
  const regular = await output.embedFont(StandardFonts.Helvetica);
  const bold = await output.embedFont(StandardFonts.HelveticaBold);
  const C = {
    bg: rgb(0.965, 0.969, 0.953), ink: rgb(0.08, 0.19, 0.18),
    muted: rgb(0.36, 0.43, 0.41), teal: rgb(0.02, 0.43, 0.39),
    border: rgb(0.83, 0.88, 0.85), white: rgb(1, 1, 1), panel: rgb(0.90, 0.95, 0.93),
  };
  const text = (s, x, y, size = 10, font = regular, color = C.ink) => page.drawText(s, { x, y, size, font, color });
  const rect = (x, y, width, height, color, borderColor = color) =>
    page.drawRectangle({ x, y, width, height, color, borderColor, borderWidth: 1 });

  rect(0, 0, 960, 540, C.bg);
  text("CLAIMSATHI", 54, 520, 8, bold, C.teal);
  text("TECHNOLOGY · COST · FALLBACK", 773, 520, 8, regular, C.muted);
  text("Useful on day one without an AI key", 54, 472, 28, regular);
  text("M1 runs locally; the hosted SIE integration has now been exercised on synthetic M2 cases.", 54, 449, 11, regular, C.muted);

  rect(54, 204, 405, 218, C.white, C.border);
  rect(480, 204, 426, 218, C.white, C.border);
  text("M1 LOCAL DEMONSTRATION", 74, 393, 12, bold, C.teal);
  const local = [
    "Node.js built-in HTTP server + responsive browser UI",
    "Browser speech where supported; typed fallback",
    "Private local files; scans need claimant confirmation",
    "Checklist, source-linked review, JSON and print exports",
    "No-key local mode; external service cost: $0",
  ];
  local.forEach((line, i) => { rect(76, 363 - i * 30, 5, 5, C.teal); text(line, 90, 361 - i * 30, 9.3); });

  text("HOSTED SUPERLINKED SIE · OPTIONAL", 500, 393, 12, bold);
  const hosted = [
    "Explicit-consent OCR, transcription, extraction and retrieval",
    "39 metered requests; 2,249 credits reported ($0.02249)",
    "Five synthetic cases: 21/21 field checks; 27/27 workflow checks",
    "Alias match: deterministic 6/6; SIE ranker 5/6 (one error)",
    "Guard smoke blocked unsafe English, Hindi and Hinglish drafts",
    "Latest metered run only; account balance not checked",
  ];
  hosted.forEach((line, i) => { rect(502, 363 - i * 27, 5, 5, C.teal); text(line, 516, 361 - i * 27, 8.7); });

  rect(54, 90, 852, 83, C.panel, C.border);
  text("PRIVACY & LIMITS", 72, 150, 9, bold, C.teal);
  text("Local mode keeps files on this machine. Hosted inference is opt-in and uses a server-side key.", 190, 150, 9.5);
  text("Synthetic measurements are small and do not establish production accuracy or coverage decisions.", 190, 133, 9.5);
  text("Kiri 0.3.0 beta built and smoke-tested on host port 3000; default Docker context unchanged.", 190, 116, 9.5);
  text("Before real use: consent, encryption, access controls, retention and legal/domain review.", 190, 99, 9.5);
  page.drawLine({ start: { x: 54, y: 62 }, end: { x: 906, y: 62 }, thickness: 0.6, color: C.border });
  text("Independent policyholder-side preparation assistant · Synthetic demo only", 54, 47, 7.2, regular, C.muted);
  text("04 / 05", 883, 47, 7.2, regular, C.muted);

  const evidence = output.addPage([960, 540]);
  const et = (s, x, y, size = 10, font = regular, color = C.ink) => evidence.drawText(s, { x, y, size, font, color });
  const er = (x, y, width, height, color, borderColor = color) =>
    evidence.drawRectangle({ x, y, width, height, color, borderColor, borderWidth: 1 });
  evidence.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: C.bg });
  et("CLAIMSATHI", 54, 520, 8, bold, C.teal);
  et("LAUNCH PLAN · EVIDENCE", 803, 520, 8, regular, C.muted);
  et("Prove the workflow before scaling the promise", 54, 452, 28);
  et("A hackathon build is the first usability instrument - not evidence of reimbursement outcomes.", 54, 427, 11, regular, C.muted);

  const cards = [
    { x: 54, w: 262, title: "NOW · HACKATHON", lines: [
      "Run synthetic cases end to end. Show voice", "intake, missing-evidence questions, user approval",
      "and export. Measure task completion and", "unsupported conclusions.",
    ] },
    { x: 349, w: 262, title: "NEXT · ADVISOR PILOT", lines: [
      "Recruit a small advisor cohort for consented", "usability sessions. Validate checklist usefulness,",
      "time saved and frequent missing documents", "before choosing pricing.",
    ] },
    { x: 644, w: 262, title: "LATER · PRODUCTION", lines: [
      "Add reviewed policy versions, encrypted account", "storage, professional review pathways and",
      "authorized integrations only after domain, legal", "and security gates.",
    ] },
  ];
  cards.forEach((card) => {
    er(card.x, 264, card.w, 118, C.white, C.border);
    et(card.title, card.x + 18, 359, 12, bold, C.teal);
    card.lines.forEach((line, i) => et(line, card.x + 18, 337 - i * 15, 10.2));
  });

  et("Distribution hypothesis", 54, 225, 16);
  et("Work with insurance advisors and consumer-help groups; publish plain-language multilingual reimbursement", 54, 198, 11.8, regular, C.muted);
  et("checklists; invite families to test after discharge with their own trusted advisor present.", 54, 181, 11.8, regular, C.muted);
  et("Sources checked 30 Nov 2026", 54, 151, 12);
  const sources = [
    "Govt. of India, Rajya Sabha Starred Q. 256 (17 Mar 2026): sansad.in/getFile/annex/270/AS256_JGO5Wv.pdf?source=pqars",
    "HDFC ERGO reimbursement process: hdfcergo.com/claim/register-health-insurance-claim/reimbursement",
    "HDFC ERGO document checklist: hdfcergo.com/claim/track-health-insurance-claim/document-check-list",
    "IRDAI Health Insurance Business Master Circular (29 May 2024): irda.gov.in; confirm current amendments before production.",
    "Superlinked SIE docs: superlinked.com/docs · Hosted SIE tests ran on synthetic files; results on slide 4.",
  ];
  sources.forEach((line, i) => {
    evidence.drawCircle({ x: 58, y: 136 - i * 14, size: 1.8, color: C.teal });
    et(line, 67, 133 - i * 14, 7.5, regular, C.muted);
  });
  evidence.drawLine({ start: { x: 54, y: 62 }, end: { x: 906, y: 62 }, thickness: 0.6, color: C.border });
  et("Independent policyholder-side preparation assistant · Synthetic demo only", 54, 47, 7.2, regular, C.muted);
  et("05 / 05", 883, 47, 7.2, regular, C.muted);
  fs.writeFileSync("outputs/ClaimSathi-Pitch.pdf", Buffer.from(await output.save()));
})().catch((error) => { console.error(error); process.exitCode = 1; });
