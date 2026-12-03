# Phase 4B — expense selection and frozen post-hoc error audit

Date: 2026-11-30. Status: **engineering change verified on synthetic development/invoice-format cases**; historical held-out expense accuracy **NOT independently improved or re-verified**.

## Existing hosted SIE baseline and five visible errors

The existing fixed SIE run `data/evals/insurance-intelligence/sie-expense-results.json` recorded 42/42 successful held-out queries. Dense top-1 = 36/42 (85.7%), reranker top-1 = 37/42 (88.1%), reranker recall@5 = 42/42 (100%). No new hosted SIE calls were made for this change. The five saved top-one mistakes, inspected only for *post-hoc analysis*:

| ID | Query description | Source gold category | Reranker top-1 | Gold in top-5? |
| --- | --- | --- | --- | --- |
| hold-exp-21 | Disposable gloves and syringes | consumables | medical_devices | yes |
| hold-exp-24 | Oxygen monitor device rental | medical_devices | oxygen_ventilator | yes |
| hold-exp-32 | Family caregiver food | attendant_expenses | food_and_accommodation | yes |
| hold-exp-36 | Tests prior to admission | pre_hospitalization | diagnostics | yes |
| hold-exp-38 | Post-discharge consultation and medicines | post_hospitalization | medicines | yes |

These examples mix an *item kind*, *timing relative to hospitalization*, and *responsible person*. The five disagreements between dense and reranker top-1 were not identical to the five reranker errors. Source phrase alone is insufficient to establish private-policy coverage. **These labels were inspected before the new selector was finalized; this is no longer a blind held-out set for assessing improvements.** No heuristic is selected, trained, or tuned to match these five labels.

## Safe engineering changes

- `workflow-evaluator.js`: a conservative invoice-framing normalizer recognizes only a numbered invoice row prefix and/or a terminal rupee amount, without dropping original text, expanding unsupported clinical shorthand or implying amount/benefit validity. A derived exact alias remains `invoice_framed_catalog_alias` with claimant confirmation required. Original labels, lexical hints and source citations are preserved.
- `expense-selection.js`: a catalog-exact or invoice-framed exact alias becomes a **source-language suggestion** only. Otherwise a proposed model category requires agreement of the dense and reranking top candidates. If the two rankers disagree or are missing, the module returns `NEEDS_HUMAN_TERMINOLOGY_REVIEW` with no selected category, even if top-5 contains an apparently plausible candidate. Raw SIE scores are not calibrated probabilities.
- `server.js` passes the source phrase, the local ranked-candidate mapping and both rank orders to the selector during consented SIE analysis; `workflow-evaluator.js` propagates the selector's review status and escalates unresolvable disagreements, not a definitive reimbursement decision. No SIE credentials are exposed to the UI.
- `test-expense-selection.js` tests the 10 existing development aliases and synthetic invoice-format transformations independent of the historical held-out query strings, plus holds on unsupported/OCR noise and ranker disagreement. The current normalizer may strip an unmarked trailing integer as a bill amount; this can also match a room number or device model suffix. The original line is preserved and human confirmation remains required, but this heuristic needs broader prospective testing. No gold labels are used in runtime selection.
- `scripts/audit-expense-selection.js` reproduces a **retrospective descriptive audit** of the saved SIE run without making SIE calls. The output records the historical input SHA and states unequivocally `RETROSPECTIVE_POSTHOC_DIAGNOSTIC_NOT_INDEPENDENT_HELDOUT`.

## Metrics and statistical caution

| Measurement | Observation | Meaning |
| --- | --- | --- |
| Historical hosted expense top-1 | **37/42 = 88.1%** | Baseline, 95% gate **not met** |
| New selector on frozen dev aliases | **10/10** | Existing exact-alias development set, not general accuracy |
| Invoice-framing synthetic dev tests | **10 examples** | Structural text-cleaning functionality only |
| Post-hoc selection on exposed held-out queries | **34 correct of 37 suggestions (91.9% selective precision)** | **Not** a fresh held-out evaluation; five held for review |
| All-query successful-candidate fraction in post-hoc audit | **34/42 = 81.0%** | Includes five abstentions; do not replace 88.1% with selective precision |
| Policy coverage or insurer payable | **never evaluated** | All claim adjudication fields stay null |

The retrospective result should **not** be compared as an accuracy improvement or used to select further thresholds. Verify on a **new, independently labeled, previously uninspected prospective test set** after freezing this rule implementation. The hosted SIE expense top-1 ≥95% acceptance gate remains **open**.

## Separate clause retrieval benchmark

The independent synthetic clause dataset contains 36 queries, one labeled source-linked financial rule-contract ID each, with four per rule, version and printed-page references. The saved hosted SIE report shows **36/36 recall@5 (100%)** and **32/36 top-1 (88.9%)** from an 11-item candidate pool. Source matches identify *which clause is likely relevant*, **not** whether the rule applies to a specific claimant. Gold mapping was independently recorded from the registry prior to model inference, but **has not been signed off by an insurance professional**. See `phase4b-clause-retrieval.md` for the separate scope and data sources.

## Remaining blockers

- Expense ≥95% unbiased held-out top-1 accuracy not established. Obtain a new blind prospective data split and review selected expense-category taxonomy; do not adjust rules based on exposed test cases.
- Clause ≥95% recall@5 is met only for **synthetic rule-contract retrieval**; full-text clause retrieval, independent expert annotation and clinical applicability evaluation are still pending.
- Qualified policy and claims handling signoff, reviewer identity controls, schedule/endorsement/clinical evidence verification, privacy and security, and professional monetary oracles are absent.
- No insurer payable/approved number, denial, fraud decision or external submission is produced or authorized.
