# ClaimSathi — Reviewer Corrections & New Fictional OCR-Text Stress Lab

**December 2, 2026 · Infer-a-Thon Track 1 · synthetic-only**

This iteration improves the actual preparation agent rather than only its video. It adds correction → policy re-evaluation → new digest-based local approval, an independent fictional invoice-text parsing stress suite, safe shared-cap allocation, and a real Chrome browser acceptance run.

## A. Human-in-the-loop corrections

At `http://localhost:3000/hackathon-demo.html`, the **Reviewer Workbench** appears below the historical-SIE-to-policy evidence panel.

An unrecognized `OR / PROC` expense remains unknown without the exact policy-defined abbreviation. The reviewer can inspect the original fictional bill and attest that this particular term maps to fictional clause `FS2-PROC-02`. The current policy engine then recalculates the **fictional** ₹19,710 illustration, preserving immutable hashes of the previously hosted SIE OCR and original image. The human-attested mapping is explicitly labeled `REVIEWER_CONFIRMED_FICTIONAL_ALIAS`, **not a new SIE prediction, source fact, calibrated confidence or proof of actual insurance eligibility**.

The resulting review revision receives its **own SHA-256 digest** over the original source hashes, original model-review digest, full correction, reviewer evidence note, fictional policy revision and calculation result. A separate explicit confirmation recomputes that digest server-side before permitting a **local-only synthetic JSON download**. Changing any source note, locale, correction or source digest makes an old approval invalid.

A reviewer may also propose an OCR amount correction, but because a second independent source is unavailable in this demo, the result is **held** with `REVIEWED_AMOUNT_REQUIRES_INDEPENDENT_SOURCE_EVIDENCE`. The system does not silently change the original bill total or produce a payable recommendation.

Nothing in this workflow sends patient text, messages or financial commitments externally. Original SIE OCR evidence is immutable. No new SIE Guard was run for a revised draft; outward messages remain `null`.

## B. New synthetic OCR text stress lab

The second new panel uses **16 newly authored fictional OCR transcripts**, not the historical five hosted SIE outputs or any real patient files. Each test contains a source SHA-256, explicit fictional intent, expected outcome and an auditable hold when required. Formats are HTML-like rows, pipe-separated Markdown tables and tab-separated rows. Test variations include Indian comma formatting, INR/₹, Devanagari numerals, unknown Hindi expense names, unrecognized oxygen charges, duplicate caps, inconsistent totals, missing totals and references, malformed numbers, duplicate totals, trailing entries and hostile HTML markup.

**Results:** 16/16 expected outcomes (4 fictional rule illustrations and 12 deliberate clarification or extraction holds). The three language modes can re-evaluate every challenge without releasing any messages.

This proves **local structured OCR-text parsing and downstream policy-rule handling only**. It does NOT prove that hosted SIE or Apple Vision would extract those words correctly from an independently acquired photo. The test fixtures were authored for this code exercise and are not independently blinded real hospital records. No claim is made about independent OCR accuracy or clinical/financial reimbursement rates.

## C. Safer fictional policy clause execution

- Exact invented source-linked clauses, exclusions, category caps, fictional deductibles and copay remain auditable.
- **Per-unit cap:** if OCR has no verified service-unit count, the rule refuses to treat one OCR row as one room night.
- **Repeated category cap:** by default, the agent holds rather than resetting a per-admission cap on each line.
- **Explicit allocation rule:** when a fictional policy states `grouping_mode: "source_order"`, multiple items in that category share one cap. Deterministic first-source-order allocation preserves integer-paise precision and exposes the allocation method per line.
- Unknown grouping modes, duplicated invoice line IDs, mismatched subtotals and unsupported clauses are rejected.

This is a fictional rules engine, not an adjudicator for real insurer policies. Room-rent caps, exclusions and waiting periods in actual plans still require insurer-specific expert validation.

## D. Independent checks and browser acceptance

```sh
npm run hackathon:intake:verify
node --test test-hackathon-review-workflow.js test-hackathon-synthetic-intake.js test-hackathon-policy-aggregation.js
npm run hackathon:browser:review
npm run verify
```

- Source hashes and exact expected outcomes: [unseen-synthetic-ocr-stress.json](unseen-synthetic-ocr-stress.json).
- Two new publicly accessible local-only endpoints: `POST /api/demo/reviewer/preview` and `POST /api/demo/reviewer/approve`.
- New read-only synthetic challenges: `GET /api/demo/intake/challenges` and `GET /api/demo/intake/challenge?name=tab-devanagari`.
- All new endpoints are disabled in production secure/OIDC mode.
- Mac Chrome acceptance confirms seven interactions including a saved local corrected JSON file, amount/duplicate holds, Indic number parsing and hostile text rejection. Zero observed off-site page requests, zero SIE calls, no real claim action.

## E. Remaining work that cannot be claimed complete

A **fresh hosted SIE OCR → real guard receipts → policy execution** has not been performed on the newest code. That requires separate explicit authorization and a budget cap, plus fresh guard for each outward recipient. The existing optional paid-run CLI is dry-run only by default. An arbitrary private patient record must never be uploaded to satisfy a hackathon demonstration.

An actual insurer eligibility decision, clinical accuracy evaluation, WhatsApp Business integration, customer deployment, and formal hackathon registration/submission are also **not** completed.

Our earlier [continuous v3 Chrome demo](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v3) remains a reliable checkpoint; it predates this reviewer-correction and unseen-input enhancement.
