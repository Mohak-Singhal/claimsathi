# ClaimSathi OCR — Phase 1 baseline and model discovery closure

**Date:** 2026-12-01. **Branch:** claimsathi/insurance-intelligence. **Status:** **PHASE 1 ENGINEERING BASELINE AND MODEL DISCOVERY COMPLETE; HOSTED ACCURACY VALIDATION PENDING.** Do not conflate catalogue availability, non-billable quotes or historical synthetic runs with production acceptance.

## Phase 1 scope, data integrity and acceptance

1. Freeze and authenticate the baseline evaluation input and aggregate; include every low-quality hold in the denominator.
2. Discover named Superlinked OCR models in the live authenticated gateway. Record exact IDs, reported model revisions, modality support and structured-grammar capabilities.
3. Obtain a provider-reported general OCR recommendation and its benchmark basis; label that evidence as **not hospital-bill-specific**.
4. Check model routability and conservative cost ceilings through the non-billable estimate API using a *public Government of India* medical pricing source, and a wholly synthetic structured-input request. Do not call paid inference without an authorized budget.
5. Record provisional model selection and unresolved source-image/Indian hospital-bill performance gates in a reproducible, create-only report.

### Completed baseline: previously hosted, entirely synthetic 4-file holdout

- Frozen fixture manifest SHA-256: f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef.
- Archived hosted report SHA-256: bd38b4727e2063cc654e5d2d84db25f9d4078b13835fb3056a948fc4e609442b.
- File-level source SHA-256 for **each of the four original fixtures** re-verified; the original manifest and report were not modified.
- 8 expected bill lines: TP 6, FP 0, FN 2. Exact-row precision **100%**, recall **75%**, F1 **85.7%**.
- 4 invoices: exact item sums **3/4**, exact printed stated totals **3/4**; **one low-resolution rescan hold stays in full-population denominator**.
- These are **previous** hosted-model measurements on engineer-generated synthetic examples, not newly run models, patient documents, independently reviewed invoices or production-real estimates.

### Live catalogue and model feature verification

| Model ID (exact) | Declared inputs | Provider model revision | Role |
|---|---|---|---|
| docling:ocr | PDF/document, image | 310479be56f3a99a0fea75d930e11eea38bf5ef7 | Scanned/partial PDF fallback |
| lightonai/LightOnOCR-2-1B | image | c97bd377f04481830395218fa8951df9deaba756 | Existing primary image OCR |
| zai-org/GLM-OCR | image | ca5d8b3e287e52589e37c28385d9655ee4372f9d | Alternative/review OCR |
| lightonai/LightOnOCR-3-4B | image | b71010f095dc3735de7ee6b9969bff8f8f50b39a | Higher-cost exploratory OCR |
| Qwen/Qwen3.5-4B | text, image; JSON-schema grammar | 851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a | Structured JSON candidate, not OCR replacement |
| fastino/gliner2-base-v1 | text | f5b2ecedebe4381b088c1cf276f5bf72a52cac54 | Legacy summary extraction, not itemized array OCR |

The above revision strings are **as reported by the live serverless model metadata**; they are not independently verified immutable weight-file hashes. Each model returned `state: available`. This validates discovery and metadata compatibility only. The provider's `recommend('ocr')` call returned `basis: ranked`, `fast: docling:ocr`, `best: lightonai/LightOnOCR-2-1B`, with shared general OlmOCR-bench evidence. That benchmark is not a representative set of Indian hospital invoices.

### Live nonbillable estimates (one public medical pricing document)

All image OCR quotes below used the **same 180-DPI raster** of original PDF page 8 of the public Indian CGHS 2025 tariff, SHA-256 `104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5`. Original public source PDF SHA-256 `85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf`. The PDF quote used a separately derived *one-page PDF* copied without edits to the source page; its SHA-256 is recorded in the create-only machine report. The chat quote used generated synthetic bill text. These input routes are **not directly interchangeable**.

| Model | What was quoted | Conservative estimated credits |
|---|---|---:|
| zai-org/GLM-OCR | Public page PNG | **25** |
| lightonai/LightOnOCR-2-1B | Same PNG | **200** |
| lightonai/LightOnOCR-3-4B | Same PNG | **1,757** |
| docling:ocr | Public single-page PDF | **18,566** |
| Qwen/Qwen3.5-4B | Structured chat request with synthetic OCR text | **406** |

All five quotes returned nonbillable reservations under SIE rate book `2026-11-29-production-bootstrap-v63`. **No OCR, PDF or chat inference was dispatched; zero inference credits were charged**. These are conservative ceiling estimates under the quoted route inputs, not normalized per-token/per-page prices, not actual settled charges, and not accuracy/latency measurements. Qwen JSON-schema capability was confirmed in model metadata and its exact request quoted; **actual strict JSON output compatibility remains untested**. Submitting real patient data was not necessary; only the public page PNG/PDF and the generated synthetic text were included in quote requests.

### Provisional model decision and risks

**PDF:** Prefer complete native digital text first (the deployed application already does this when all physical pages qualify). For scanned or partial PDFs, current fallback remains `docling:ocr` only with explicit future cost authorization and clinical/source review; the large PDF quote makes an unbounded deployment financially risky.

**Image:** Retain `lightonai/LightOnOCR-2-1B` as the default in the current pipeline, supported by provider's general benchmark recommendation. `zai-org/GLM-OCR` is a materially lower-quoted alternate candidate on this exact source, but it has **no demonstrated superior Indian hospital-bill accuracy**. Keep source-linked alternatives as review-only proposals, never select a total merely because it balances.

**Structured extraction:** `Qwen/Qwen3.5-4B` is a schema-capable candidate for a later Phase 3 trial, with explicit opt-in and request-level cap already implemented. Generic `fastino/gliner2-base-v1` is not validated for nested itemized arrays.

**Actual Phase 1 and production status:** frozen baseline verification, live discoverability, model modality/grammar metadata, provider comparative evidence and dispatch-free cost estimates: **COMPLETE**. New inference-based model comparison on representative genuine itemized Indian hospital invoices: **NOT RUN**. Independent consented real-bill labeling, reviewer adjudication, source-image validation, threshold testing (at least 95% line recall/F1 and 99% financial) and written production approval: **OPEN / NOT VERIFIED**.

## Reproducibility and files

- Script: `scripts/evaluate-ocr-phase1.js`; npm command: `npm run eval:ocr-phase1 -- phase1-live-discovery-v2` (creates **new**, non-overwriting JSON and Markdown reports). Requires locally configured hosted SIE credentials in `.env.local`, official public CGHS PDF already stored under ignored `work/ocr-upgrade`, `pdftoppm`, and Node.js.
- Previous create-only discovery: `work/ocr-upgrade/phase1-live-discovery-v1.json` and `.md`. Final corrected-render output: `work/ocr-upgrade/phase1-live-discovery-v2.json` and `.md` (once generated); these contain no API credentials or raw patient content.
- Regression: `node --test test-ocr-phase1-discovery.js` verifies original SHA-pinned fixtures, archived metric consistency, tamper and aggregation detection, capability schema, quote bounds, and the rule that engineering discovery must never mark real production validation complete.
- Original frozen synthetic reports, public CGHS image and IndicDLP reports remain unchanged. Work files are ignored; committed code changes remain uncommitted unless specifically requested.

Sources: [Superlinked SIE documentation](https://superlinked.com/docs/cloud/faq), [SIE model catalogue](https://superlinked.com/models?task=score), [Government of India CGHS tariff PDF](https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf). Public model benchmark recommendations describe general OCR quality only.

## Final automated verification

The complete `npm run verify` run after Phase 1 changes passed **329/329 tests** with the deliverable verifier passing and **229** insurance-intelligence assertions across **38** registered scenarios passing. Log: `/tmp/claimsathi-ocr-phase1-verify-final.log`. Security verification separately passed **47/47** tests, log: `/tmp/claimsathi-ocr-phase1-security-final.log`. `git diff --check` passed. The Phase 1 report has **0 inference calls and 0 debited credits**. No new hosted numerical accuracy is claimed. Branch remains `claimsathi/insurance-intelligence` with changes uncommitted, and existing dirty work preserved.

## Subsequent Phase 1 actual hosted OCR experiment (2026-12-01)

The **previous no-inference status above is historical**. A fresh, budget-limited hosted experiment was subsequently dispatched on **one authentic public Indian CGHS medical pricing page** (not a hospital invoice). The same 180-DPI PNG image went to three OCR models; the exact code-plus-three-rupee-rate scorer has 25 reference rows / 75 amount cells and does not repair numeric errors. **Docling: 25/25 exact rows, 75/75 cells, 15.0 s, 186 credits debited. GLM-OCR: 20/25 rows, 60/75 cells, 3.7 s, 25 credits debited. LightOnOCR-2-1B: ProvisioningError after 20.4 s; accuracy unmeasured and settled credit charge unavailable.** No retrial was performed. Hard limits: 250 credits per request, 420 credits reserved across experiment; quotes totaled 411 credits. Confirmed debits 211 credits; failed request's charge is **UNKNOWN**, not presumed zero. Native PDF text on this born-digital page scored 25/25; same-image Tesseract PSM3 scored 11/25. The original four-case hosted synthetic benchmark and its 75% line recall remain unchanged.

**New definitive evidence:** docs/ocr-phase1-hosted-benchmark-2026-12-01.md; ignored work/ocr-upgrade/phase1-hosted-cghs-v1.{json,md}, phase1-hosted-cghs-v1.ledger.jsonl and phase1-local-controls-v1.json. The actual publicly hosted model runs do not measure itemized patient invoice accuracy, hospital document diversity or independent annotations. A screened public Indian hospital-bill sample with exposed patient identifiers was excluded; see docs/ocr-indian-hospital-bill-corpus-readiness.md. **Phase 1 live comparison performed (two measured, one provisioning failure); production accuracy acceptance still OPEN.**

## Last remaining Phase 1 gates — actual follow-up

The subsequent 2026-12-01 work is documented in **docs/ocr-phase1-remaining-gates-2026-12-01.md**. A real Indian invoice corpus was **not** lawfully available with independent full-row labels: newly screened public repositories lacked document files or clear license, and a publicly indexed dataset exposed patient identifiers. A create-only real-corpus preflight logged **BLOCKED_NO_REAL_INDIAN_HOSPITAL_BILL_CORPUS** at work/ocr-upgrade/phase1-real-bill-preflight-v1.json. Offline-only, source-hash-pinned, blind-adjudication and quality/stratum-aware scorers now exist in ocr-real-corpus-acceptance.js and scripts/preflight-real-indian-bills.js / scripts/score-real-indian-bills.js, but **no patient documents were used**. Real-world 95%/99% acceptance remains unmeasured.

A further **read-only** LightOn metadata and nonbillable-quote check returned available, same model revision and 200-credit estimate, but did **not** prove provisioning recovery or settle the previous unknown charge; work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json. An explicit operator-pinned alternative through SIE_OCR_IMAGE_MODEL=zai-org/GLM-OCR was tested using an uncharged stub, while failures never automatically dispatch an additional paid fallback. No new paid hosted inference was executed in this follow-up.

## Phase 1 production-readiness release gate (additional source verification)

The official Figshare v3 `OOPE_OBG.xlsx` was subsequently downloaded locally, and publisher MD5 **f57ac541c70535049024ab0d7d4a4c2c** was confirmed against the 114,988,227-byte raw workbook, with an on-disk SHA-256 digest. A streaming OOXML audit found **15 worksheets and zero embedded invoice documents/images**, and confirmed inflated worksheet ranges (not new patients). See `work/ocr-upgrade/figshare-27080365-v3/source-audit-v1.json` and `docs/ocr-phase1-production-readiness-2026-12-01.md`. This is licensed Indian billing financial evidence but **not invoice OCR source/ground truth**.

The new evidence-linked release decision `work/ocr-upgrade/phase1-production-gate-v1.{json,md}` was created by `npm run eval:ocr-phase1:production-gate -- phase1-production-gate-v1`. It correctly **blocks** Phase 1 production release because independent real Indian hospital bill labels, 95%/99% real-image accuracy, privacy/processing permissions, LightOn charge resolution and independent QA sign-off are not established. No newly paid hosted calls were dispatched by this work. Engineering completion must never be represented as formal production approval.

## Public government hospital statement samples — local OCR (same date)

A redacted U.S. Riverside hospital itemization officially published by Virginia's victim-compensation program and a Georgia forensic-examination billing illustration were downloaded to ignored `work/ocr-upgrade/public-bill-documents`. Local Tesseract recovered Riverside **10/10** line-amount tokens and the charge total, and Georgia **7/8** and its total, with both PSM3 and PSM6. These documents are **samples**, not independently sourced/annotated original Indian patient invoices; they cannot satisfy the 95%/99% formal real-world acceptance test. Source details, results and permissibility: `docs/ocr-phase1-public-hospital-bills-2026-12-01.md`. `phase1-production-gate-v2.json` includes their diagnostic but still blocks production approval. Zero paid inference calls were sent.

## Direct user-provided real-looking hospital bill screenshots (after earlier public examples)

An additional **22 user-provided local screenshots** were used for exploratory bill-image OCR comparison. The files were **not copied into the app repository or sent to the OCR host**. 13 pages contain billing/financial content and 9 contain clinical/insurance supporting documents. On six manually sampled, *single-reader* pages there were 57 selected charge rows and 25 named monetary summaries: PSM3 found exact same-line label/amount matches for 37/57 and 9/25; PSM6 found 23/57 and 7/25. This is substantially below the proposed production targets but is not the full standardized held-out evaluation. See `docs/ocr-phase1-user-screenshots-2026-12-01.md`. The explicit private-screenshot-aware release report is `work/ocr-upgrade/phase1-production-gate-v3.json`: **PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING**. Rights, privacy and dual annotations are still not independently verified.

## Local macOS Vision candidate measured (2026-12-01 addendum)

Native Apple Vision OCR on the same 22 existing user screenshots improved the six-page, selected single-reader same-line item+amount comparisons from **37/57 (Tesseract PSM3)** to **46/57 (Vision)**, and summary amount comparison from **9/25** to **17/25**. This is *retrospective local diagnostic evidence*, not independently adjudicated actual patient bill F1 or financial performance. Vision produced **214 unverified parser candidates**, compared with 87 under Tesseract PSM3, so deployment cannot be approved from increased candidate count. See `docs/ocr-phase1-local-vision-2026-12-01.md`. The immutable release-gate report `work/ocr-upgrade/phase1-production-gate-v4.json` remains **BLOCKED**.

## SIE-first live hackathon OCR — completed engineering integration

The hosted image OCR application default was switched from failed LightOn provisioning to **Superlinked SIE `docling:ocr`**. A nonbillable live model/credit quote now gates hosted image extraction, with default 200-credit ceiling and 250-credit hard maximum, no automatic fallback/retry, and source review required. A **single live Docling test on a new original fictional INR hospital-bill PNG** succeeded: 8/8 same-line service/amount rows, 6/6 financial summary amounts, 6,921 ms, provider-reported debit 186 credits. No Apple Vision dependency and no private user screenshots uploaded. See `docs/ocr-sie-first-hackathon-2026-12-01.md`. Production acceptance **still blocked**, since this is only synthetic evidence (the v5 release gate records this explicitly).

## Live SIE OCR of two actual Indian hospital-bill tables

User-supplied original screenshots p04 and p07 were processed after **strict table-only cropping, removal/masking of personal identification areas, image metadata stripping, SHA-256 provenance checks and explicit visual review**. Only these two crops were sent to Superlinked SIE Docling, which successfully responded to both paid requests. From previously selected single-reader manual labels, exact service+amount same-line matches: **16/26**; named monetary summary+amount matches: **7/10**. Provider-reported charges **372 SIE credits** total, zero fallback requests. Source rights and full benchmark accuracy remain unverified, and the original full patient pages were not sent. Evidence `work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.json`; methodology `docs/ocr-sie-real-bill-table-test-2026-12-01.md`. Updated release gate `work/ocr-upgrade/phase1-production-gate-v6.json` is **BLOCKED**.

## Phase 1 SIE source-to-JSON engineering closure

The previously missing **SIE table-to-JSON and financial-reconciliation engineering** is now implemented in `ocr-layout.js`, `ocr-sie-financial.js`, `ocr-sie-reconciliation.js`, `ocr-verification.js`, `ocr-pipeline.js`, and `bill-review.js`. India-specific headers, explicit rate/quantity/net totals, three section subtotal types, source-linked paise arithmetic, deposit/discount/balance checks and fail-closed missing/conflicting values now produce human-reviewable structured candidates. The new modules were also included in the Docker image packaging list. A controlled text fixture covers 9 final-bill charge rows and an independent 17-row, 3-section bill; these fixtures are **synthetic and not an actual SIE model extraction**. Test and release evidence: `docs/ocr-phase1-sie-structured-parser-closure-2026-12-01.md`. The SIE model's prior measured real-crop score is unchanged, and **formal production validation remains blocked**.
