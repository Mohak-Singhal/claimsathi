# ClaimSathi Phase 1 — SIE structured hospital-bill extraction engineering closure

Date: 2026-12-01  |  Branch: `claimsathi/insurance-intelligence`

## Decision

**Engineering milestone: IMPLEMENTED (hackathon/demo-ready with mandatory claimant review).**
**Production release: BLOCKED — independent real-world accuracy, permission, vendor/privacy signoff and deployment reliability remain unverified.**

This is a source-linked bill extraction and mathematical consistency feature, **not** an approval of an insurance claim or a certificate of OCR reliability.

## What was completed

1. **Superlinked SIE remains primary OCR.** The hosted image and PDF OCR route uses `docling:ocr` via `sie-provider.js` and `document-intelligence.js`. The image route requires model/credit preflight with an estimated 200-credit request ceiling (250 hard maximum), no auto-retry or paid LightOn fallback. Apple Vision is **not** needed for application runtime.
2. **Table-specific source extraction** in `ocr-layout.js` recognizes Indian billing headers including `Billing Heads`, `Quantity/Days`, `Amount in Rs.`, `Amount`, and `Net Amount`. When `Amount` and `Net Amount` appear together, the first is treated as a source-printed rate and the second as the source-printed line total, avoiding a unit-vs-payable swap. Explicit numeric fields are never guessed.
3. **Strict financial-summary recognition** (`ocr-sie-financial.js`): identifies subtotals, section totals, deposit/advances, paid amount, discounts, interim due, rounding and balance labels. The source label, raw amount and page/line/source quote are retained. The detector refuses unrecognized labels, OCR-numeral typos and ambiguous multi-value rows rather than fabricating facts.
4. **Section-aware checks** (`ocr-sie-reconciliation.js`): preserve room/ICU/professional subtotals as distinct source-linked records, compare each to the sum of its observed charge rows, and preserve repeated service names across different bill sections. Missing or invalid rows cause review rather than default values.
5. **Charge and payment reconciliation** uses exact integer paise: compare the sum of recognized charge lines with a printed charge subtotal when both are available; independently compare the **printed** subtotal less **printed** deposit less **printed** discount with **printed** remaining balance, only when all four amounts are explicitly present. Conflicting duplicate statements, mismatches, missing taxes/discounts, and incomplete OCR remain review-required; **no values are silently corrected**.
6. **Claimant review integration** (`ocr-verification.js`, `ocr-pipeline.js`, `bill-review.js`): typed proposals now include `structured_proposal.sie_financial_summaries`, `sie_section_subtotals`, `sie_charge_reconciliation`, and `sie_settlement_reconciliation`, while original source-linked charge items stay in `structured_proposal.line_items`. `buildBillReview` exposes these for review, and no model-derived value becomes human-confirmed automatically.
7. **Runtime packaging:** the two new `ocr-sie-*` modules are explicitly copied into the Docker image. Source-derived prompt-injection instructions are not admitted as charge candidates.

## Offline test evidence

Test module `test-ocr-sie-table-phase1.js` provides **10 targeted cases** plus earlier OCR/layout/provider tests. Two *synthetic, patient-free OCR text fixtures patterned on Indian hospital billing layout* cover:

- A **9-charge final bill** with `Amount` / `Quantity/Days` / `Net Amount`, subtotal, deposit, discount and remaining balance. Expected charge subtotal matches **₹57,100.00**, and explicit settlement values reconcile **₹57,100 − ₹57,000 − ₹100 = ₹0**. Unit-price and quantity fields are preserved separately; omitted per-row taxes and discounts remain null.
- A **17-charge inpatient invoice** with three independently printed room/ICU/professional section totals. The three observed source sections reconcile **₹5,400.00**, **₹9,100.00**, **₹15,100.00**, without creating three phantom medical items or incorrectly treating two repeated section-specific service names as duplicate charges.
- Adversarial safeguards: source totals disagree; balance is wrong; a discount is missing; a source statement repeats with conflicting numbers; merged HTML cells alter column structure; OCR-injected instructions; malformed amounts; and a full stubbed SIE-to-typed-proposal-to-human-review flow.

These checks show deterministic parsing of **controlled fixtures**, **not** verified OCR recall or accuracy on unseen real patient bills. This iteration did **not** spend SIE credits or retry the 2 previously tested real-bill crops; the earlier live SIE outcome remains 16/26 selected same-line charge/amount matches and 7/10 selected financial summary matches, **not** new post-change performance.

## Production blockers

The immutable production gate remains `PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING`. The private user screenshots are about 22 pages, some repeat the same encounter, and are not an authorized 300-invoice, independently double-annotated acceptance holdout. The prior two SIE real-bill experiments used visually reviewed table-only crops, not full patient records, and their source-rights/provider-data-processing review has not been independently certified.

Phase 1 production completion still requires a representative, properly permitted and de-identified **genuine Indian hospital invoice corpus**, independent medical/accounting annotations, measured precision/recall and 95% item-field / 99% financial acceptance thresholds with proper confidence bounds, provider reliability/billing verification, independent privacy review, and final qualified signoff. Source-linked arithmetic consistency does **not** make a financial claim trustworthy without original-image verification.

## Reproducibility and paths

- Main OCR runtime: `sie-provider.js`, `document-intelligence.js`, `ocr-pipeline.js`.
- Parsing/checks: `ocr-layout.js`, `ocr-sie-financial.js`, `ocr-sie-reconciliation.js`, `ocr-verification.js`, `bill-review.js`.
- Test: `test-ocr-sie-table-phase1.js` and the existing OCR/financial/security tests.
- Host run evidence (earlier, unchanged): private `work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.{json,md,ledger.jsonl}`. No raw patient image or OCR text was copied into the code/docs.
- Release gate: fresh `work/ocr-upgrade/phase1-production-gate-v7.{json,md}` once generated.
- Full regression: `npm run verify`; security: `npm run security:verify`; unit subset: `node --test test-ocr-sie-table-phase1.js test-ocr-layout.js test-ocr-verification.js test-ocr-pipeline.js`.

**Engineering completion is a hackathon milestone. It is not a production authorization.**
