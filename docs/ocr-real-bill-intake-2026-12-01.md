# ClaimSathi — real-bill corpus intake from the user-supplied local data directory

**As-of:** 2026-12-01. **Status:** LOCAL SOURCE INTEGRITY PASS; REAL-WORLD ACCEPTANCE BLOCKED.
**Scope:** Privacy-minimized image excerpts only; **no new hosted SIE requests** were issued.

## 1. Source and user's processing instruction

The user explicitly designated `/Users/mohaksinghal/Documents/GitHub/claimsathi/data` as real bills and permits sending **appropriately de-identified** medical documents to the specific hosted SIE OCR provider. This resolves the operator-instruction aspect of hosted processing permission; it does **not** itself establish ownership, each patient's consent, a rights/license trail, independent privacy-review sign-off, or a paid-credit budget. Raw screenshots have direct personal identifiers and MUST NOT be transmitted.

The source folder was inspected in place and remains unchanged. No raw source copy was placed into tracked repository paths; no key values or patient-identifying strings were recorded in this report.

## 2. Observed inventory (do not treat image pages as independent bills)

- **22** local source PNG screenshots; some are multiple pages or supplementary records of a common billing episode, not 22 separate invoice holdouts.
- **12** screenshots contain candidate finance/billing tables or financial settlement details; these yielded **13** deliberately narrow table-only excerpt PNGs (one image yielded separate row/summary excerpts).
- **10** pages were excluded from the itemized-invoice excerpt set: discharge summaries, administrative continuation, and medical authorization/pre-authorization forms.
- **Four apparent grouped patient episodes**, based solely on visual grouping; **NOT** independently verified as four distinct persons or independent claims. One episode has both inpatient and outpatient bill images. A multi-page bill-breakup is one episode, not five independent bills.
- The financial excerpts are **not full invoices**. They cannot alone establish full-document OCR accuracy, date/identity extraction or linked-source bounding-box quality.

## 3. Privacy-minimized local staging

New script: `scripts/stage-ocr-real-financial-excerpts.py`.
Create-only accepted staging: `work/ocr-upgrade/real-corpus-staging-v2/` (ignored and local, private modes).
Manifest: `work/ocr-upgrade/real-corpus-staging-v2/intake-v1.json`, SHA256 `e561cf43e547a4207b6a510a1d839ddbc181b986d63e78eb174e232e53c54ad3`.

The script takes narrowly cropped financial table segments, omitting repeated patient-identifying headers, names, record numbers, addresses, barcodes, bill-reference columns, service dates, doctor-name columns and signatures where applicable. New RGB pixel canvases strip original image metadata. Source and excerpt PNGs are SHA256 fingerprinted with exact recorded source coordinates, and outputs are create-only.

A first **v1 rejected local staging** carried a source ICC color-profile field. We did **not** upload it. It is superseded by v2, which passed the metadata-stripping check. Do not use v1 for any processing.

Visual inspection of staged table excerpts is preliminary and **not an independent per-image privacy adjudication**. Free-form clinical line descriptions and billing amounts remain in excerpts, as intended for a table OCR pilot. Further qualified privacy review may require removing quasi-identifiers; no blanket assurance of anonymity is claimed.

## 4. Actual independent preflight

`python3 scripts/preflight-ocr-real-excerpts.py` completed:
- Original 22 source SHA digests, output 13 excerpt SHA digests, PNG/RGB/dimensions, source counts and metadata: **PASS**.
- Technical issues: **none**.
- Preflight artifact: `work/ocr-upgrade/real-corpus-staging-v2/preflight-v11.json`, create-only.
- Vendor uploads, hosted estimate requests and paid `extract()` calls in this intake: **0**.

**Acceptance gate remains BLOCKED**, for:
1. Independent per-document privacy review and written de-identification clearance.
2. Independently documented data rights/consent or license and SIE/vendor handling terms, including applicable transfers/retention.
3. Two independent, blinded gold transcriptions and separate adjudication per full invoice, including line item quantities, prices, discounts, taxes, stated totals and page references.
4. A genuinely held-out, diverse real-invoice population at the benchmark-required scale (this local set does not satisfy the 300-bill statistical target).
5. A separate explicit spend cap for paid OCR, resolved historical provider-billing uncertainty and the associated frozen model/case plan.

The user's de-identified SIE processing permission **is recorded** and should not be incorrectly reported as wholly absent. But in the existing stricter real-world acceptance validator, the independently documented hosted processing agreement remains unverified.

## 5. Safe pilot and interpretation

The local redacted excerpts can be used for **human visual privacy review and draft annotation** now. An independently approved excerpt can then be used for an SIE **nonbillable** exact-image estimate under the user's instruction. New paid primary/alternate inference requires a separate exact case/model/credit-cap approval (and no uncertain prior charges). Keep genuine-bill runs isolated from the 41-synthetic-source benchmark: never recast them as generator-known labels or falsely claim a real-world production pass.

A table-only pilot may help test line recognition, quantity/price arithmetic and candidate-review behavior; it cannot verify full-invoice acceptance. Distinct, independently adjudicated real full invoices are still required for that gate.

## 6. Integrity and change control

Nothing in this intake modifies the 22 original screenshots or the prior Phase 5 synthetic frozen manifest/quote plans. The new Python scripts are deterministic, local, create-only and have no network operations. No source image or medical text is intended for Git, public documentation, logs, or provider execution without review. Any newly improved crop or metadata stripping method must receive a new immutable version rather than silently overwrite a frozen source.

**Decision:** PREPARED_LOCAL_DEIDENTIFICATION_CANDIDATES; USER_HOSTED_PERMISSION_RECORDED; INDEPENDENT_PRIVACY_REVIEW_MISSING; DUAL_GOLD_MISSING; HOSTED_OCR_NOT_EXECUTED; PRODUCTION_ACCEPTANCE_NOT_VERIFIED.

## Later conditional paid-pilot authorization (2026-12-01)

The user subsequently authorized a **maximum of 1,000 SIE credits** for **at most two appropriately de-identified real-bill excerpts**, conditional on independent privacy clearance, documented source-data rights and provider billing checks. This **closes the missing-budget authorization item** of the earlier intake, but does not close the other gates or permit immediate transmission. See `docs/ocr-real-sie-pilot-conditional-authorization-2026-12-01.md` and ignored `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`. The new plan is source-hash-pinned and blocked; **new paid calls 0 and new hosted uploads 0**. The older LightOn failed charge remains unverified.
