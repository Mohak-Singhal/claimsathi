# Phase 6B — Independent arithmetic review worksheet

**Status: INTERNAL RECOMPUTATION COMPLETE; QUALIFIED EXTERNAL SIGNOFF PENDING.** This worksheet checks arithmetic only. It does not review policy wording, establish coverage, or validate any insurer calculation. The preparer is not represented as a qualified external auditor.

## Scope and method

Inputs were taken from `data/evals/financial-scenario-oracles.json`, `test-financial-scenario.js`, and `test-financial-ledger.js`. Expected values were recomputed without importing or calling application arithmetic helpers. Rupees were converted directly to integer paise from decimal strings. Each scenario applies the fixture's explicit sequence: cap (`min(base, cap)`), deductible (`min(after_cap, deductible)`), then copay. Copay in paise is rounded half up using integer arithmetic: `floor((amount_paise × rate_basis_points + 5000) / 10000)`. The remaining amount is after those assumed stages only.

The model encodes `0.01%` as 1 basis point, `0.10%` as 10 basis points and `50.00%` as 5,000 basis points. A cap or deductible is never allowed to increase the running amount; deductible cannot produce a negative amount. No stage order is asserted to be an insurance rule.

## Recomputed oracle fixtures

All figures below are integer paise. `Post cap`, `deductible applied`, and `post deductible` are shown before copay. `Copay applied` uses the stated half-up convention.

| Fixture | Base | Post cap | Deductible applied | Post deductible | Rate (bp) | Copay applied | Recomputed remaining | Fixture expected | Match |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `basic` | 100000 | 80000 | 10000 | 70000 | 1000 | 7000 | 63000 | 63000 | Yes |
| `half-paise` | 101 | 100 | 1 | 99 | 5000 | 50 | 49 | 49 | Yes |
| `zero-percent` | 100000 | 80000 | 10000 | 70000 | 0 | 0 | 70000 | 70000 | Yes |
| `cap-above-base` | 100000 | 100000 | 0 | 100000 | 1000 | 10000 | 90000 | 90000 | Yes |
| `deductible-exceeds-amount` | 100000 | 50000 | 50000 | 0 | 1000 | 0 | 0 | 0 | Yes |
| `one-paisa` | 1 | 1 | 0 | 1 | 5000 | 1 | 0 | 0 | Yes |
| `full-copay` | 10000 | 9999 | 1 | 9998 | 10000 | 9998 | 0 | 0 | Yes |
| `no-copay` | 10000 | 9999 | 1 | 9998 | 0 | 0 | 9998 | 9998 | Yes |
| `zero-cap` | 10000 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | Yes |
| `large-decimal` | 999999 | 999999 | 100000 | 899999 | 500 | 45000 | 854999 | 854999 | Yes |
| `tiny-percentage-rounds-down` | 1000 | 999 | 0 | 999 | 1 | 0 | 999 | 999 | Yes |
| `tiny-percentage-rounds-up` | 1000 | 999 | 0 | 999 | 10 | 1 | 998 | 998 | Yes |
| `odd-paise-half-up` | 3 | 3 | 0 | 3 | 5000 | 2 | 1 | 1 | Yes |
| `five-paise-half-up` | 5 | 5 | 0 | 5 | 5000 | 3 | 2 | 2 | Yes |
| `half-after-adjustments` | 10000 | 8000 | 1000 | 7000 | 5000 | 3500 | 3500 | 3500 | Yes |

Result: **15/15 expected remaining-paise values independently recomputed with no mismatch.**

## Ledger arithmetic spot checks

- The positive line-item example adds ₹50,000.00 + ₹14,000.00 = ₹64,000.00 = **6,400,000 paise**, equal to the stated bill total. Prior reimbursement ₹10,000.05 = **1,000,005 paise**; stated-bill less prior reimbursement = **5,399,995 paise**. Requested ₹58,000.00 is below paid ₹64,000.00. These comparisons support the arithmetic assertions only; the test correctly leaves payment/admissibility null and the ledger incomplete for policy review.
- The prior-settlement-over-bill example has ₹64,000.01 against a ₹64,000.00 bill, a **one-paise excess**; returning no arithmetic balance and a review issue is consistent with the fixture.
- The mismatched line-item example changes ₹14,000.00 to ₹14,000.01; item sum is **6,400,001 paise**, one paise above the stated 6,400,000. Precision-invalid ₹64,000.001 cannot be represented at paise precision and is expected to become unknown with an issue.

## Review handoff (leave blank until reviewed)

- External reviewer name / organization: ______________________________
- Qualification and scope checked by: ________________________________
- Independence / conflict check reference: ____________________________
- Fixture version / SHA-256 reviewed: _________________________________
- Formula / rounding convention accepted or comments: _________________
- Exceptions / requested changes: ____________________________________
- Reviewer decision (`approve arithmetic`, `request changes`, `defer`): __
- Date and signature/reference: _______________________________________

**Application Phase 6 signoff remains `pending_external_review`.** This internal independent recomputation is not a professional audit, not an insurance interpretation, and not authorization to enable rule execution or use outputs as coverage/payable decisions.
