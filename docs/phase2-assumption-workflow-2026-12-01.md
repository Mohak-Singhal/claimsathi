# ClaimSathi — Phase 2 assumption-only financial scenario UI

Date: 2026-12-01 | Existing project phase: `insurance-intelligence` Phase 2 | Primary OCR: Superlinked SIE `docling:ocr`.

## Scope and decision

**Phase 2 hypothetical arithmetic engineering already existed** in `financial-scenario.js`, its reviewed API route, and the existing 15 synthetic fixed-point arithmetic oracles. This iteration **connected the working Phase 2 capability to the main claimant-facing review screen**. It did not introduce a second model, create an insurer-specific financial calculation or clear the independent Phase 1 real-patient production gate.

**Status:** Phase 2 arithmetic and its claimant UI are engineering-implemented for fictional/hackathon evaluation. **Insurer rule interpretation, qualified signoff and production use are still blocked.**

## User-visible feature

In the insurance-intelligence panel, when the case has (1) a supported, unambiguous legacy HDFC ERGO source identity, (2) an uploaded `hospital_bill` and `policy_schedule`, and (3) no completed case approval, the app shows:

- **Phase 2 · Try hypothetical financial arithmetic**. Inputs for manually assumed base amount, assumed cap, assumed deductible, assumed co-payment percentage, two explicitly assumed operation orders, and a required acknowledgment that the calculation is **not** a payable or coverage estimate.
- Bill and schedule source selectors are restricted to actual uploaded documents with exact SHA-256 references. The inputs are deliberately **blank**; OCR results, policy documents, case bill totals, and saved estimates are **never** used to prefill monetary assumptions.
- A `POST /api/claims/:id/financial-scenario` call references the selected source IDs and hashes and the legacy rule contract IDs, and uses only values explicitly typed by the claimant. It never calls SIE or another hosted AI model.
- The existing API enforces source/policy identity, source hash, acknowledgment, valid fixed-point decimal inputs, supported contract/operation combinations, approved-case locking and no policy rule applicability; invalid requests fail closed with no financial amount.
- An accepted hypothetical result is displayed with readable INR amounts, the exact assumed stage order, and the existing non-coverage/not-insurer-payable disclaimer. Errors remain on the form for correction. A change to the underlying claim/evidence invalidates saved arithmetic through the existing backend logic.

## Source trust and safety boundaries

The uploaded document IDs and SHA-256 values establish only that input assumptions refer to *the files attached to that claim*. They do **not** establish that a quoted amount exists inside the bill, that the policy schedule is authentic, that a cap/deductible/copay applies, that the chosen order is contractually correct, or that a reimbursement is owed. All insurer eligibility, admissible, approved, payable and remaining benefit fields remain **null/unknown**. A single historical legacy contract is used solely as an identifier for mathematical *what-if* stages. Do not apply it to other UINs or use hypothetical amounts for payment/submission.

## Test coverage

`test-phase2-scenario-ui.js` runs the **actual `renderInsuranceIntelligence()` source** inside an isolated deterministic DOM/API harness and verifies that the form shows only with supported source states; manually entered values are sent without OCR prefilling; the correct source-hash-pinned API payload is produced; CAP → DEDUCTIBLE → COPAY and DEDUCTIBLE → CAP → COPAY are distinct options; missing acknowledgment, bogus order and wrong source kind prevent request; submitted document names are HTML-escaped; assumed numbers display in rupees and remain explicitly non-adjudicative. The test also calls the actual `financial-scenario.js` arithmetic engine for a sample scenario.

The existing Phase 2 tests additionally cover **15 independently authored synthetic arithmetic oracles**, paise rounding, wrong UIN/endorsement/source hashes, duplicate or invalid stage operations, workflow invalidation, approved-case locks, and API persistence. In this iteration, no real invoices, patient records, new hosted OCR calls or new SIE credits were used.

## References and next limits

- Existing Phase 2 contract: `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase2-arithmetic-verification.md`.
- Code: `public/app.js`, existing `financial-scenario.js`, existing API in `server.js`.
- New UI test: `test-phase2-scenario-ui.js`; registered in `package.json` check and full/portable test scripts.
- Existing Phase 1 formal release gate: `work/ocr-upgrade/phase1-production-gate-v8.json` (**not approved**), plus independent source rights/accuracy and commercial/medical sign-off blockers.

**Do not interpret an illustrative remainder as a hospital bill validation, policy coverage determination, admissible charge amount, remaining insurance balance, reimbursement quote, or insurer-approved settlement.**
