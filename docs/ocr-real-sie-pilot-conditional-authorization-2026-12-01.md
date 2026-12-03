# ClaimSathi — conditional 1,000-credit real hospital-bill SIE OCR pilot

**Date:** 2026-12-01
**Decision:** **BLOCKED_PENDING_CONDITIONAL_APPROVALS**
**New hosted uploads:** 0. **New paid extract calls:** 0. **Actual new debits:** 0 credits.
**No automatic/background execution is scheduled.**

## User authorization and non-negotiable conditions

The user explicitly authorizes **at most 1,000 SIE credits** for a **pilot of no more than two approved de-identified financial excerpts**, **only after** privacy clearance, documented source-data rights, and provider billing checks. This is a real conditional spend authorization; do not report the user budget as missing. It is **not unconditional permission to transmit private medical documents** or an assertion that the conditions have passed.

No request was dispatched because all three prerequisites lack independently verified documentary evidence, and an older LightOn OCR request has no reconciled final charge. No nonbillable image estimate was requested either, because that would still send the real cropped image to SIE.

## Source selection and frozen cap

Local create-only plan: `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`, SHA256 `8e4a63a1de40a0ae414e3d2a63b7fa30bd9d4806483d23c99f78dd3112fb63a6`.

| Case | Patient-episode grouping | Source image | Reason |
|---|---|---|---|
| `finance-excerpt-01` | episode-a (visual grouping only) | Original screenshot p01 (privacy-minimized table) | Financial categories and gross/net/advance/balance, compact genuine layout |
| `finance-excerpt-04` | episode-c (visual grouping only) | Original screenshot p08 (privacy-minimized table) | Rate, quantity and amount, many zero-value lines, distinct bill format |

These are **two excerpts from two visually distinct patient-episode groupings**; independence and usage rights require human verification. Neither is a previously paid hosted crop from original p04/p07. The staged source and output SHA256 identities, count and PNG metadata were checked before freezing the plan. The parent original patient-identifying screenshots must **never** be uploaded.

Planned models: primary `docling:ocr` plus comparison `zai-org/GLM-OCR`, one inference per model per approved excerpt at most. **Four paid dispatches maximum** across **two distinct input excerpts**. **250 credits per call**, **1,000 credits aggregate**; application code must reserve the quoted full cost before each call and stop if any quote exceeds either ceiling. No retry, replay after unknown billing, fallback or silent approval. A quote may be smaller than these caps; no current quotes were made on the real excerpts.

This is a *selection/budget plan only*, not a live execution harness or executable approval token. The existing `scripts/evaluate-ocr-phase5-hosted.js` is for frozen **synthetic-only** sources and MUST NOT be forced to accept the genuine medical images.

## Preflight evidence: what is confirmed vs missing

| Gate | Observed result |
|---|---|
| Source PNG and selected crop hashes | **PASS**, prior real-source staging-v2 integrity check and new exact-crop recheck |
| De-identification method | Local table-only crop and metadata stripping; visual inspection showed no obvious direct identifier in the two candidates, but **NOT INDEPENDENTLY CLEARED** |
| Independent signed image-level privacy clearance | **MISSING**; reviewer must inspect full exact cropped pixels for residual direct/quasi-identifiers |
| Documented data-owner rights and SIE terms | **MISSING**; user authorizes conditional processing but source consent/licensing, SIE permitted use/retention/transfer have not been evidenced |
| Hosted account billing and unsettled older LightOn request | **BLOCKED**; see details below |
| Gold labels for defensible paired accuracy | **MISSING**; separate blinded reviewers and adjudication required for independent acceptance |
| Current exact-image model quotes | **NOT REQUESTED** while processing permission is conditional |
| New actual model/latency/cost observations | **NONE** |
| Approved production real-invoice benchmark | **NOT APPROVED** |

Private, non-executable reviewer checklist:
`work/ocr-upgrade/real-sie-pilot-v1/reviewer-evidence-template.json`. All approval fields remain PENDING/null. Filling JSON is not enough: underlying signed privacy, source-rights, transfer/retention and provider billing evidence must actually exist and be checked.

## Historic credits and unresolved billing

Past completed hosted **real** table-crop pilot: original screenshots p04 and p07, **2 Docling calls, 186 credits each = 372 provider-reported credits**. See `docs/ocr-sie-real-bill-table-test-2026-12-01.md`. That is **prior experiment usage**, not charged to the current newly authorized pilot, and the inputs were intentionally excluded from this new selection.

A separate earlier three-model **public CGHS rate-page** experiment returned successful 186-credit Docling and 25-credit GLM results (211 provider-reported credits combined), but `lightonai/LightOnOCR-2-1B` failed with a **ProvisioningError** and no final debit. `work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json` still has `prior_charge_unknown: true`. The SIEClient SDK used here does not expose a documented direct billing/charge-reconciliation method; do not assume the prior failed request was free. The user or provider account/billing owner must reconcile it with SIE before this conditional pilot can proceed.

**1000 credits is a maximum authorized new expenditure, not a verified balance, estimate, cost already incurred, or an invitation to use residual credits elsewhere.** Current pilot credit usage is exactly **0 newly dispatched paid requests**, not a proven zero account statement.

## Evidence needed to advance

1. **Privacy:** independent qualified reviewer signs off each of the two exact crop SHA256 images; confirm absence of patient direct/quasi-identifiers, EXIF/profiles and unneeded clinical details.
2. **Data rights:** provide source owner/consent or permitted-data-use documentation that expressly covers the named hosted SIE provider and these excerpts; independently check retention and transfer/security terms.
3. **Billing:** SIE billing owner confirms prior LightOn charge settlement and available account credits, with a provider statement/reference. No assumption of prior-request nonbilling.
4. **Accuracy:** independent human transcription of complete visible charge tables and amounts (two reviewers plus adjudication) to make a meaningful paired comparison. This is a quality-evidence gate, not proof of production acceptance.
5. **Exact-image quote and gated execution:** only after 1–3 are evidenced, use nonbillable SIE estimates for the two selected crop SHA256/model pairs; pin model revisions and quote/rate-book IDs, verify `<=250` each and `<=1000` aggregate. A separately implemented and tested genuine-data-specific paid runner must enforce single-dispatch, create-only ledger, actual reported debits, no charge-unknown retries and immediate stop on any ambiguous result; the existing synthetic runner is not approved for these real files.

At most two excerpts and at most four model calls. Report actual debit/latency/accuracy **only if actually observed**, and preserve production status as blocked. A two-excerpt pilot cannot satisfy a population-level real-invoice confidence bound.

## Code and checks

- `scripts/prepare-ocr-real-sie-pilot.js`: local-only, no SDK, create-only hard cap and two-image SHA-pinned planning.
- `test-ocr-real-sie-pilot.js`: tests cap arithmetic, episode/source identity, fail-closed privacy/rights/billing, hash pins and create-only non-overwrite.
- `node --test test-ocr-real-sie-pilot.js test-ocr-real-corpus-acceptance.js`: **10/10 PASS**.
- `npx eslint scripts/prepare-ocr-real-sie-pilot.js test-ocr-real-sie-pilot.js`: **PASS**.
- `git diff --check`: **PASS**.
- The original source folder, prior hosted run artifacts, old frozen synthetic benchmark and prior working tree edits were not overwritten.

**Handoff:** CONDITIONAL_BUDGET_RECORDED; TWO_EXCERPTS_SHA_PINNED; PRIVACY_CLEARANCE_OPEN; SOURCE_RIGHTS_OPEN; BILLING_RECONCILIATION_OPEN; NO_NEW_SIE_INFERENCE; NEW_CREDITS_SPENT_ZERO.

## Fast-track local technical screen (2026-12-01)

Executed `python3 scripts/preflight-ocr-real-sie-fast.py` against the **exact two SHA-256-pinned images** in the conditional plan. Both are valid PNGs, and **both have empty decoded image metadata**; their original SHA-256 digests match the frozen plan. Local Tesseract PSM6 generated **two private, create-only, machine-generated OCR drafts** in ignored `work/ocr-upgrade/real-sie-pilot-v1/`, solely for reviewer convenience; machine drafts are **not independent gold annotations**. A narrow automated pattern screen of local OCR text found **zero flagged direct-identifier patterns in each excerpt**, which does not prove pixels free of personal data or replace qualified independent privacy review. No hosted image was transmitted, no quote was requested and no paid inference ran. Full technical-screen report `work/ocr-upgrade/real-sie-pilot-v1/technical-screen-v1.json`, SHA-256 `4ec47e0066e02a1c5d3481a8d04f8c6d12e99c7c09b0b9d00a546692d53758f9`.

**Next person-dependent handoff:** data owner must supply (a) rights/consent evidence permitting SIE hosted processing of the two exact excerpts, (b) independent privacy reviewer signed clearance of the exact hash-pinned crop pixels, and (c) SIE account/provider billing proof reconciling the old LightOn failed call and confirming the account balance. Those external facts cannot be generated by code or assumed from this task. The user's conditional budget remains active as a maximum, not yet executable permission.
