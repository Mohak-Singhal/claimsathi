# Phase 2 — bounded financial arithmetic sandbox and verification

**Date:** 2026-11-30. **Implementation status:** arithmetic engine / API / evidence checks implemented and tested. **Insurance rule execution:** blocked pending qualified domain review.

## What is implemented

- `financial-scenario.js` provides an **assumption-only** arithmetic pipeline. All stage amounts and ordering are supplied by the caller, not inferred from the HDFC wording, the hospital bill or semantic retrieval.
- Only contracts tied to reviewed HDFC ERGO legacy wording UIN `HDFHLIP25041V062425` can be referenced. The exact schedule UIN must match the confirmed UIN; multiple UINs, unsupported editions, endorsement ambiguity and absent schedule hold.
- The caller must explicitly set `acknowledge_hypothetical_only: true`. An input base amount references a matching SHA-256 and uploaded `hospital_bill`. Each stage references the uploaded `policy_schedule` ID/hash; the stage contract must support that operation. A source hash match **does not** verify its text, amount, coverage, exception or rule applicability.
- Operations are `CAP` (smaller of current value and caller's assumption), `DEDUCTIBLE` (subtract up to the remaining value, never below zero) and `COPAY` (fixed-point percentage of the current value, with half-up rounding to one paise). Values are exact decimal strings and internally use `BigInt`. Per-stage audit contains before, adjustment, after, reference and assumed order.
- Repeated operation kinds, malformed amounts, percentages over 100, unsupported contract/operation pairs, source mismatch, missing consent and overlength stage arrays hold without returning intermediate arithmetic.
- `POST /api/claims/:id/financial-scenario` runs these calculations locally. Held attempts return HTTP 422 with no numbers; approved claims return HTTP 409. A successful hypothetical scenario is saved to the local case with a distinct audit event.
- Stored hypothetical arithmetic is invalidated when claimant-confirmed fields change, new documents are uploaded, source extraction is rerun or the case is reprocessed. The review UI shows the scenario separately, with **NOT a claim estimate** labeling.
- `estimated_payable_paise`, `covered_amount_paise`, `verified_admissible_paise` and `insurer_approved_settlement_paise` remain `null`. There is no basis for a verified payable or insurer-approved amount.

## Arithmetic semantics and critical boundary

For a selected *hypothetical* order, define a base amount B in paise:

1. CAP: next = min(previous, caller-provided cap)
2. DEDUCTIBLE: next = max(previous − caller-provided deductible, 0)
3. COPAY: adjustment = floor((previous × percentage_bps + 5,000) / 10,000); next = previous − adjustment

This is one possible arithmetic sequence, **not a claim about the HDFC contract's correct ordering, eligibility or deductible waterfall**. The caller may choose a different order; the system preserves that assumed order and demonstrates changed numerical outcomes without approving either sequence. Prior insurer-paid history, annual deductible exhaustion, restored balances and exclusions are **not** folded into this workbook.

A single demonstrative oracle: hypothetical base INR 1,000.00, cap INR 800.00, deductible INR 100.00, copay 10.00% gives 100,000 → 80,000 → 70,000 → 63,000 paise. A deductible-first order yields a different value; both are hypothetical and require qualified review.

## Evidence and tests

- `data/evals/financial-scenario-oracles.json`: 15 human-specified synthetic decimal-string arithmetic expectations, including odd paise, percent rounding, zero, cap above base and deductible above amount. These are **arithmetic oracles**, not insurer claim labels, not supervised training, and not evidence of the 95% held-out benchmarks.
- `test-financial-scenario.js`: numerical oracles, rounding, explicit-order effects, tampering, policy identity, endorsement/multiple-UIN hold, invalid inputs and no-payable invariants.
- `test-e2e.js`: API scenario audit/persistence, held invalid sources, wrong UIN, approved-case immutability and invalidation on changed facts.
- `scripts/docker-smoke.js`: no-key actual-container API exercise for legacy source identification, ledger and three-stage arithmetic scenario.
- `npm run verify` continues to run existing M1/M2/insurance-intelligence regression and offline evaluation unchanged.

## Still blocked

- Correct insurer-specific operation sequence, deductibles, copays, sublimit interactions, admissible-expense definition, room proportionality, exclusions, waiting-period conditions, prior utilization and restoration **are not determined** by this implementation.
- No independently verified schedule terms, medical evidence or prior settlements have been incorporated into payable estimates.
- Insurance-domain expert review and independent signed-off policy-rule oracles remain mandatory before calculation stages may carry coverage meaning.
- No live SIE benchmark, clause recall@5 ≥95%, held-out expense accuracy ≥95%, production privacy/security audit, insurer integration or real-patient launch was completed.

## Reproduction

```sh
node --test test-financial-scenario.js
env -u SIE_API_KEY -u SIE_BASE_URL npm run verify
node scripts/check-compose.js
DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke
```

**Do not interpret the field `illustrative_remaining_paise` as a claim estimate, admissible total, remaining policy benefit or approved settlement.** It is a mathematical scenario based solely on unverified assumptions.

## Phase 2 claimant UI integration — 2026-12-01 (additive)

The original 2026-11-30 backend arithmetic contract and 15 independent synthetic oracles are unchanged. The main `public/app.js` insurance-intelligence panel now adds an **assumption-only, source-ID/SHA-256 bound form** for `POST /api/claims/:id/financial-scenario`, with manually entered base/cap/deductible/co-payment, two explicitly labeled stage orders and required acknowledgment. It is hidden when policy identity is held, a bill/schedule reference is missing or a claim is approved; the backend still independently rejects the same unsafe states. **No input is populated from OCR, financial ledger, policy benefits or an SIE extraction.** Displayed illustrative INR arithmetic never represents a payment estimate. `test-phase2-scenario-ui.js` invokes the actual UI function in a deterministic isolated harness, checks input provenance, omission/invalid ordering, source kinds, HTML escaping and readable outputs, and calls the existing exact-paise engine. Additional evidence and limitations: `docs/phase2-assumption-workflow-2026-12-01.md`. Real insurer-specific stage ordering, financial rule applicability and verified/approved payout remain **not implemented and not authorized**.
