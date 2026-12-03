# Submission checklist

## M1 required
- [x] App booted without API key or `.env`; Kiri 0.3.0 beta was used on macOS 15.6.1 arm64 with temporary `DOCKER_CONTEXT=kiri`. A fresh no-key Compose start also passed on port 3001 while the existing local app retained port 3000.
- [x] Compose smoke served the actual app on host port 3000; health returned `local-demo` and `/` returned the ClaimSathi page title. Default Docker context was preserved. See G4 evidence in `GATES.md`.
- [ ] Complete live voice browser walkthrough pending user handling of the browser microphone permission prompt. Voice capture, language selection, explicit provider consent and typed fallback are present; do not claim live transcription was verified until the prompted interaction is completed.
- [x] Upload, clarification, evidence review, spoken summary, approval and export shown in local browser workflow.
- [x] More than 300 original functional lines present across server, browser app and tests; source attribution reviewed.
- [x] Synthetic-only committed demonstration fixtures reviewed; ignored runtime case files and `work/` scratch files are excluded. Repository candidate scan found no Superlinked key, private-key or AWS access-key patterns. Official insurer PDFs remain excluded by `.gitignore`.
- [x] Docker build context excludes `.env` files, runtime data, scratch files and all insurer-form PDFs; the Dockerfile copies only application runtime code and the public UI.
- [x] README, `.env.example`, Compose, test evidence, PDF pitch deck, ≤3-minute demo script present.
- [x] Local GitHub-ready candidate retains the existing `m1-2026-11-30` tag and has no configured remote. Do not publish or create a public repository without separate authorization.

## M2 checks
- [ ] Official event page verified: detailed brief and criteria are due Dec 5, 2026. Published rules do not resolve reuse of one's pre-existing project or cross-submission. Recheck the Dec 5 rules before entry and disclose M1 reuse if permitted. No organizer contacted and no submission made. Sources: https://luma.com/f7ef30j2 and https://spaces.geekroom.co.in/legal/terms-and-conditions (checked 2026-11-30).
- [x] M1 preservation tag created (`m1-2026-11-30`); disclose reused M1 work if cross-submitting.
- [x] Five synthetic cases include hosted SIE calls, model IDs, timing, source outputs, exact-field checks, matching baseline and per-locale guard records. See `data/evals/m2/results.json`.
- [x] No-key/local mode accurately described; unavailable guard/inference and unvalidated-language messages fail closed.
- [x] Form export supports only the exact legacy HDFC ERGO UIN `HDFHLIP25041V062425`, after explicit package approval and user upload of the official 11-page PDF whose SHA-256 matches the recorded source. Newer `HDFHLIP26058V082526` and conflicting schedule UINs are rejected; unknown values, signature, bank/KYC and hospital sections stay blank. The PDF is not bundled.
- [x] Repository redistribution risk reduced by removing the PDF; this does not establish permission to redistribute it.
- [ ] Written permission to bundle or redistribute the official form remains unverified; HDFC ERGO general terms prohibit redistribution and the download page grants no separate license. Link to the canonical page; do not bundle the PDF. No insurer contacted; nothing published. Sources: https://www.hdfcergo.com/terms-conditions and https://www.hdfcergo.com/download/claim-form/health (checked 2026-11-30).

## Pitch deck proof obligations
Problem and solution; target users and sourced market sizing or explicit TAM limitation; models/dependencies/costs/fallback; launch and acquisition plan. Do not invent market size or pricing. Three-minute demo script follows the primary voice flow and shows a hold/uncertainty state.

The final PDF has five text-readable pages and reflects the verified Kiri build and hosted SIE evaluation. The three-minute script is 297 spoken words. G6, G13 and G14 remain unresolved: fewer than ten comparable prices are verified; reused-work/cross-submission eligibility is unstated in current event rules; HDFC ERGO redistribution permission is not granted by the published general terms. No external contact, publication or submission occurred.
