# ClaimSathi Phase 5 SIE OCR Hosted Benchmark — Execution Report
**Date:** 2026-12-01
**Executive result: AWAITING_PAID_INFERENCE_AUTHORIZATION**
**Baseline:** branch claimsathi/insurance-intelligence; commit bcf5936f58917def06d91e038a981901962c8878. Extensive prior uncommitted work was preserved; no commit, reset, overwrite or private patient upload.

> Model catalog and prices were queried from the real hosted Superlinked service. **No new paid hosted OCR inference was dispatched.** This report is not a completed hosted retry benchmark or a production-accuracy approval.

## A. Executive result / questions A–H

| Research question | Observed answer |
|---|---|
| A. Primary hosted accuracy on Indian-style invoices | NOT MEASURED in the new run; one synthetic primary quote only |
| B. Structured invoice extraction gain | Historical archived-text parser replay measured separately; no new hosted pair |
| C. Selective Phase 5 retry effectiveness | NOT MEASURED through actual alternative-model inference |
| D. Error/monetary mistake detection | Exact-paise, review and retry safety controls pass offline tests; actual hosted error-detection rates unknown |
| E. Latency | New inference sample count 0; no justified median/p95 |
| F. Credits | 186 primary + 25 full-alternate estimated on one fictional PNG = 211 quoted credits, 0 charged new OCR requests |
| G. Auto-accept, review, rescan | Existing routing tested locally; new population rates NOT MEASURED |
| H. Genuine Indian hospital invoice acceptance | BLOCKED_REAL_INVOICE_CORPUS_NOT_AUTHORIZED |

## B. Dataset and frozen identity

New create-only manifest: work/ocr-upgrade/phase5-synthetic-v1/manifest.json.
Manifest SHA-256: d05c07747cd0c1d180c981e8a52d0b6e08a811ed1fe0e29ab82a0787841383fc.

- 41 source-byte-and-SHA-verified **fictional-only** invoices: one original synthetic Indian invoice PNG with 8 rows; four historical Phase 5A regression cases (clean, rotated, low-resolution PNG and raster PDF; 8 total rows); 36 previously generated clean multi-section fictional invoice PNGs with 8 rows each.
- Five regression cases carry full expected row fields; 36 are **partial-label development cases** (description, quantity, unit rate, stated line amount and some financial summaries, not complete discount/tax/grand-total labels). Incomplete fields cannot be silently scored as correct. The manifest freezes original file hashes and existing OCR code fingerprints.
- These cases were already available and used by development. **Zero new independently unseen synthetic cases** and zero independent expert-adjudicated patient invoices. Generator-known labels are synthetic engineering oracles, not unbiased clinical-billing gold.
- Strata include scanned PDF, clean, rotated, degraded low-resolution and multi-section invoice images. Born-digital multi-page, heavy blur, mixed Hindi, last-page financial totals, true duplicate rows, GST intricacies and other proposed adversarial strata are not covered sufficiently for acceptance.
- Original 22 private medical screenshots and two historical cropped private examples were **excluded**. No patient-identifiable document was newly read or transmitted.

The separate real-corpus preflight at work/ocr-upgrade/phase1-real-bill-preflight-v9.json returned BLOCKED_NO_REAL_INDIAN_HOSPITAL_BILL_CORPUS: GENUINE_CONSENTED_DEIDENTIFIED_CORPUS_NOT_PROVIDED, INDEPENDENT_DUAL_ANNOTATIONS_NOT_PROVIDED, HOSTED_VENDOR_PROCESSING_PERMISSION_NOT_PROVIDED. Data processing rights and qualified expert sign-off cannot be inferred from public indexing or source filenames.

## C. Actual provider metadata and one-case nonbillable quotations

The official hosted SIE SDK/API was queried with the **same original fictional PNG** (not real patient data). This proves catalog/quote availability, NOT successful inference provisioning.

| Model | Catalog/input | Revision | Nonbillable quote | New extract requests |
|---|---|---|---:|---:|
| docling:ocr | available; document,image | 310479be56f3a99a0fea75d930e11eea38bf5ef7 | 186.000000 credits | 0 |
| zai-org/GLM-OCR | available; image | ca5d8b3e287e52589e37c28385d9655ee4372f9d | 25.000000 credits | 0 |
| lightonai/LightOnOCR-2-1B | Not newly probed; prior provisioning failure | Not newly verified | Not newly quoted | 0 |

Both current catalog entries advertise JSON output; format/language/geometry details were not established. Current quote rate book: 2026-11-29-production-bootstrap-v63. Full-page alternate quotation of 25 credits is not a crop-specific targeted-retry cost: actual region bytes must receive a new quote. Do not report 211 estimated credits as actual provider billing. Historical LightOn failed-request charge remains unsettled/unknown and requires operator reconciliation.

Latest create-only quote plan: work/ocr-upgrade/phase5-hosted-v3/plan.json; SHA-256 3183b15635ccf3508c8ac6c6edc163e78618dfedfd65eae5b04c6b80ae6e28fa. The plan is tied to exact frozen inputs, selected model IDs and benchmark/metrics code hashes; **permission_to_dispatch is false** and there were zero new paid OCR dispatches.

## D. Accuracy comparison

New paired hosted inference **has not occurred**, so new Arm A primary raw OCR accuracy, Arm B same-response structured extraction, Arm C selective alternative OCR, and optional Arm D whole-document alternative have **no actual accuracy or sample-size evidence**.

Existing historical *archived OCR-text parser-only* replay was regenerated create-only as work/ocr-upgrade/replay-v4.json and .md, without inference:

| Historical archived-text variant (4 synthetic cases) | TP/FP/FN rows | Precision | Recall | F1 | Exact item sums | Exact stated totals |
|---|---:|---:|---:|---:|---:|---:|
| A. Legacy text parser | 6/0/2 | 100% | 75% | 85.7% | 3/4 | 3/4 |
| B. Layout parser | 6/0/2 | 100% | 75% | 85.7% | 3/4 | 3/4 |
| C. Deterministic verifier and normalization | 6/0/2 | 100% | 75% | 85.7% | 3/4 | 3/4 |
| **NEW Arm C: hosted alternative selective retry** | NOT MEASURED | — | — | — | — | — |
| Arm D. Optional full alternate | NOT PERFORMED | — | — | — | — | — |

Historical "C" in this table is local normalization, **not the new hosted selective retry**. The historical replay includes the degraded case, recovers none of its two missing expected lines, and is below provisional 95% exact-line / 99% exact-financial gates. Its quote-link tests anchor OCR text, not independently authenticated source pixels. No independent production confidence interval can be calculated from four synthetic cases.

The new runner reuses existing parseBillText, processDocument, verifyLayoutBill, existing multiset row scorer/extractionMetrics, analyzeRetryNeed, executeRetryPlan, crop/raster provenance and compareCandidates. It compares paired arms on identical frozen bytes, retains both proposals and never silently adopts conflicting money. Partial-label fields have explicit separate denominators. New per-case aggregation includes row TP/FP/FN, six labeled fields, exact item sums and totals, by-quality strata, review holds, and sample-size-aware Wilson bounds.

## E. Retry, source geometry and error recovery

**New actual hosted alternative retry count 0**; correct missing rows recovered, new mistakes, conflicts, target crop precision, auto-safety rates and incremental gains remain **NOT MEASURED**, not experimentally zero. Existing synthetic tests verify affected PDF page selection, true image crops/rotations, bounded retry count, model pinning, no guessed geometry, human holds, and preservation of the original and both candidate values.

Actual model-specific bounding boxes, coordinate origin/units, page mapping, rotation, source dimensions, source-linked evidence, native region targeting and mixed-language behavior were not tested by this nonbillable quote. A manually defined synthetic crop is not model-derived targeting proof. When geometry cannot be validated, automatic field cropping and source highlights must not be asserted.

## F. Financial integrity

All financial comparisons use exact integer-paise values; no inferred missing digits, silent monetary correction, agreement-based auto-verification or human corrections counted as automatic OCR success. Conflicting stated totals, missing rows, duplicate line items, unsupported source regions and ungrounded candidate values require human review. New tests verify exact multiset row counts, a wrong ₹ amount failing field and sum correctness, and rescan holds remaining in denominators. Real hosted false-accept/error-detection rates are still unknown.

## G. Cost and latency

- New OCR extract calls: **0**. New charged credits: **0 requests issued by this run**. No new settled charge or latency observations.
- One same-PNG diagnostic primary + whole-page alternate quote: **186 + 25 = 211 estimated credits**. No currency conversion is valid without an applicable rate; no actual per-recovered-row cost exists.
- Per-call application cap, aggregate operator cap, exact microcredit arithmetic, source-SHA check, model capability/quote gate, operator approved manifest/model budget, create-only dispatch ledger, at-most-one dispatch per approved call, stop on billing UNKNOWN and no automatic re-dispatch are implemented in the new runner. A failed or timed-out paid call must not be assumed free.
- Provider p50/p95, end-to-end processing timing, credit-per-accepted-correct-document and retry cost effectiveness remain **NOT VERIFIED**.

## H. Failure-analysis categories

Actual new blockers are: **BUDGET_OR_PERMISSION_HOLD** (no documented authorization to purchase inference), **HOSTED_MODEL_RUNTIME_UNVERIFIED** (catalog is not serving proof), **MISSING_ALTERNATIVE_CONFIGURATION** (retry model and retry estimated credit cap not pinned locally), **INCOMPLETE_DEVELOPMENT_GOLD_LABELS**, **GENUINE_REAL_CORPUS_NOT_AUTHORIZED**, **INDEPENDENT_REVIEW_UNAVAILABLE**, and **INITIAL_DOCKER_DAEMON_UNAVAILABLE (RESOLVED: RECHECK PASS)**. Historical LightOn provisioning/billing uncertainty remains. There are no new hosted candidate OCR character, row merge/split, missing source page, monetary digit or column-order errors to diagnose without model results.

## I. Engineering files and preserved evidence

New code, all separate from the pre-existing uncommitted OCR implementation:

- scripts/prepare-ocr-phase5-manifest.js — frozen synthetic source/label/code hashes, create-only.
- scripts/evaluate-ocr-phase5-hosted.js — dry-run, quote-only and explicitly approved execute, exact model/input pins, no billed fallback, single-dispatch ledger, paired arms, scoring and conservative retry.
- ocr-phase5-benchmark-metrics.js — reusable field/line/financial/stratum/interval aggregation; protects small-sample p95.
- test-ocr-phase5-benchmark.js — focused authorization, manifest, arithmetic, no-spend, duplication and scoring tests.
- docs/ocr-phase5-hosted-benchmark-report-2026-12-01.md — this versioned report.

Ignored local create-only artifacts: work/ocr-upgrade/phase5-synthetic-v1/manifest.json; phase5-hosted-v1/plan.json (41-source dry run); phase5-hosted-v2/plan.json (initial single-case nonbillable quote); phase5-hosted-v3/plan.json (fingerprinted single-case quote); replay-v4.json and replay-v4.md; phase1-real-bill-preflight-v9.json. No historic fixture/report was deleted, reset or overwritten. No API keys were printed or committed.

## J. Observed automated checks

| Execution | Result |
|---|---|
| git status and HEAD baseline before modifications | PASS; branch/commit/untouched prior changes recorded |
| Prepare 41-source frozen synthetic manifest | PASS, exact SHA verified |
| Phase5-hosted-v1 41-case dry-run | PASS, 0 inference |
| Attempt --execute without authorization | Correctly refused EXPLICIT_OPERATOR_AUTHORIZATION_FILE_REQUIRED, 0 paid dispatch |
| Phase5-hosted-v3 quote-only on one original fictional PNG | PASS, real nonbillable 186+25-credit quotes, 0 extract |
| node --test test-ocr-phase5-benchmark.js | **8/8 PASS** |
| Existing retry + completion + seven initial benchmark tests | **34/34 PASS** |
| Historical archived-text replay-v4 | PASS, 6/8 line items and 3/4 totals, 0 new inference |
| npm run check | PASS (exit 0) |
| npm run lint | PASS (exit 0) |
| npm test | **564/564 PASS** (exit 0); before final standalone eighth aggregate test |
| npm run security:verify | **47/47 PASS** (exit 0) |
| npm run browser:source-highlights | PASS in local browser; PNG/PDF.js rotation/zoom/missing-bbox fallback |
| npm run docker:smoke | **PASS on recheck (exit 0)** after starting OrbStack; real container Sharp PNG crop, Poppler selected PDF page-3 rasterization, hash verification and HTTP smoke. Initial attempt failed before OrbStack started. |
| node scripts/preflight-ocr-retry.js in process env without local secrets loaded | NOT_READY; missing process endpoint/model/credit cap, no network |
| Real-corpus preflight v9 | BLOCKED; missing genuine consented dual-adjudicated authorized corpus |
| npm run verify | See final addendum below; dispatched as a separate full verification |

The first Docker smoke failed because the daemon was stopped, but this was resolved in the current run: OrbStack was started and the **same smoke test passed in a real Docker container**. Automated mock tests and Docker health checks are never presented as real hosted SIE model measurements.

## K. Outstanding approval gates and executable handoff

**Required before any paid OCR:** separately documented operator-approved overall credit budget, per-call cap, maximum call count, exact pinned models, exact frozen source manifest and case IDs, synthetic-vendor processing permission, no unresolved earlier provider billing, independently approved relay processing policy, explicit --execute, and existing application retry cap. The presence of an SDK key or successful quote does **not** approve spending. Do not make up approvals or overwrite policy limits.

The operator-controlled approval file belongs in ignored private work/ and must accurately specify intent AUTHORIZE_HOSTED_SIE_PAID_OCR, processing_permitted true, synthetic_only true, no_unsettled_prior_billing_confirmed true, relay_processing_permitted false, experiment_version 1.0, run phase5-hosted-v3, the exact plan/manifest SHA above, approved_case_ids, approved_models, max_calls, total_credit_cap, per_call_credit_cap, and actual authorization/spending/processing reference strings. Set SIE_OCR_RETRY_MODEL and SIE_OCR_RETRY_MAX_ESTIMATED_CREDITS under existing application policy before execution. A historical unresolved LightOn charge needs operator/provider billing reconciliation before attesting it is settled.

**Only when all approvals truly exist**, an operator can run:

    node scripts/evaluate-ocr-phase5-hosted.js --execute --run phase5-hosted-v3 --authorization work/<approved-private-authorization>.json

This **has not been run**. Code drift requires a new versioned quote plan, not bypassing SHA checks. The first authorized one-pair inference must be assessed for genuine success and provider reported usage before any new broader approval. A fuller 41-case benchmark, full alternate Arm D and real invoice track require their own appropriate plan, frozen labels and approvals.

**Real-life acceptance remains separately blocked:** authorized diverse genuine hospital-issued bills, documented source rights/consent, vetted de-identification and cross-border/vendor processing, two blinded reviewers plus distinct adjudicator with page-linked labels, frozen holdout, privacy/security assessment, qualified professional review and accountable sign-off. The existing corpus protocol specifies at least 300 individually distinct real bills for a stringent financial lower-bound criterion under ideal successes, not a guarantee that 300 will always suffice.

## L. Independent final statuses

| Gate | Final status |
|---|---|
| New primary hosted OCR invoice benchmark | **NOT VERIFIED** |
| New selective hosted retry recovery | **NOT VERIFIED** |
| Synthetic OCR engineering accuracy | **PARTIAL** (historical replay only) |
| Genuine Indian hospital invoice accuracy | **NOT VERIFIED** |
| Hosted model runtime reliability | **NOT VERIFIED** (catalog/quote only) |
| Production acceptance | **NOT VERIFIED / NOT APPROVED** |

**Conclusion:** Reproducible synthetic sources, immutable authorization and budget controls, official SIE nonbillable quotes, measured historical replay and local test evidence now exist. The main scientific question—whether a real alternative SIE selective retry adds more correctly recovered invoice data than primary OCR at acceptable latency/credits—is still **unanswered**, and cannot be claimed complete without separately authorized paired hosted calls.

## Final full-verification addendum

Reserved for the observed full npm run verify result, which must not be predicted.

The separate full verification command **npm run verify** finished with **exit code 0**: syntax checks, eslint, 564/564 tests, deliverable verification (16 spec files, 8 P0 mappings, 5 readable PDF pages), and 229 insurance-intelligence assertions across 38 scenarios. These are local integration observations, **not** hosted OCR accuracy or production acceptance.

## Subsequent real-source intake update (2026-12-01)

A later user message identified 22 real medical-document screenshots in a separate local directory and explicitly permitted hosted SIE handling of **appropriately de-identified** medical documents. This supersedes the previous finding that no candidate real-source documents were supplied, but **does not retroactively change the synthetic benchmark, authorize paid inference, or satisfy independent privacy/data-rights and dual-gold gates**. A new 12-source-page/13-cropped-excerpt local-only staging and successful source/metadata integrity check are documented in `docs/ocr-real-bill-intake-2026-12-01.md`; final real-corpus acceptance remains BLOCKED. No new hosted SIE calls were made in this intake.

## Later conditional paid-pilot authorization (2026-12-01)

The user subsequently authorized a **maximum of 1,000 SIE credits** for **at most two appropriately de-identified real-bill excerpts**, conditional on independent privacy clearance, documented source-data rights and provider billing checks. This **closes the missing-budget authorization item** of the earlier intake, but does not close the other gates or permit immediate transmission. See `docs/ocr-real-sie-pilot-conditional-authorization-2026-12-01.md` and ignored `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`. The new plan is source-hash-pinned and blocked; **new paid calls 0 and new hosted uploads 0**. The older LightOn failed charge remains unverified.

## Later conditional paid-pilot authorization (2026-12-01)

The user subsequently authorized a **maximum of 1,000 SIE credits** for **at most two appropriately de-identified real-bill excerpts**, conditional on independent privacy clearance, documented source-data rights and provider billing checks. This **closes the missing-budget authorization item** of the earlier intake, but does not close the other gates or permit immediate transmission. See `docs/ocr-real-sie-pilot-conditional-authorization-2026-12-01.md` and ignored `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`. The new plan is source-hash-pinned and blocked; **new paid calls 0 and new hosted uploads 0**. The older LightOn failed charge remains unverified.
