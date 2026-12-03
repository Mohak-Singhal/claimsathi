# ClaimSathi SIE OCR goal — engineering completion record

**Date:** 2026-12-02
**Status:** The fictional, human-reviewed hackathon OCR workflow and its evidence-backed engineering deliverables are complete. This is not a production-readiness, clinical, insurance, or real-hospital accuracy certification.

## What is present in the working tree

The existing modified working tree contains the SIE-connected OCR and review pipeline, exact-paise financial checks, selective OCR retry controls, source-linked evidence, tests, a difficult synthetic benchmark, comparison reports, and a judge-facing demo. This audit preserved that dirty tree; it did not reset, clean, commit, push, publish, or submit it.

Relevant implementation modules include:

- `ocr-pipeline.js` and `sie-provider.js` for native-PDF text handling, SIE model selection, quote-before-dispatch OCR and review proposals.
- `ocr-layout.js`, `ocr-spatial-invoice.js`, and `ocr-sie-reconciliation.js` for table-row/cell reconstruction and section/total comparisons.
- `ocr-verification.js`, `ocr-indic-numerals.js`, and `ocr-sie-financial.js` for exact integer-paise parsing, explicit inconsistencies and source review holds.
- `ocr-retry.js`, `ocr-candidate-comparison.js`, and `ocr-cache.js` for bounded selective retry, independent alternate results, provenance and no silent overwrite.

The UI keeps extracted data in a review workflow. It does not treat arithmetic agreement as OCR proof, approve insurer coverage, or submit claims. The current demo is based on synthetic and clearly identified recorded SIE evidence; it does not imply that a newly uploaded bill has been processed by a live model.

## Difficult benchmark and model comparison

The frozen, generated corpus contains 40 fictional Indian-style invoices, 44 page images and ten challenge strata. Gold labels and OCR inputs are stored separately. Results below are specific to this generator and are not population estimates.

| Measure | Tesseract local | GLM-OCR through SIE | Docling through SIE |
|---|---:|---:|---:|
| Exact description/amount rows, TP/FP/FN | 253/3/3 | 256/0/0 | 240/16/16 |
| Raw exact-row F1 | 98.83% | 100% | 93.75% |
| ClaimSathi parser row F1 | 96.66% | 100% | 90.36% |
| Exact monetary fields (quantity excluded) | 483/487 | 487/487 | 471/487 |
| Explicit printed totals exact | 34/38 | 38/38 | 27/38 |
| Invoices held for human review | 40/40 | 40/40 | 40/40 |
| OCR latency p50 per invoice | 550.5 ms | 1,342.5 ms | 4,062.5 ms |

On this test set GLM-OCR improved raw row F1 by 1.17 percentage points over Tesseract and improved exact printed totals from 89.47% to 100%. Docling underperformed both on the main extraction measures, so the evidence does not support using it as the automatic second-pass model for these bills. The reports retain per-stratum outcomes and failures.

The synthetic set is authored by the same fixed-seed generator that created its labels, with four invoices per stratum. It does not test handwriting, real camera glare/folds/cropping, hospital-format distribution shift, or independently reviewed Hindi interpretation. All rows and invoices remain human-review-only. Existing limited real-table evidence is documented separately and is not mixed into these scores.

## SIE spend and dispatch controls

The completed paired run processed all 44 pages with each hosted model (88 page requests). Including three earlier partial attempts, the OCR benchmark’s recorded spend is **9,359 SIE credits = $0.09359**, using the documented 100,000-credit/USD conversion. This is below the authorized $19 cap. The run records preflight quotes, source hashes, model IDs, page receipts and actual debits. GLM-OCR debited 1,100 credits in the completed pair; Docling debited 8,184.

No additional hosted inference was made during this audit. The full test run and the five benchmark gates were executed with `SIE_API_KEY`, `SIE_API_KEY_FILE` and `SIE_BASE_URL` unset. No patient document was transmitted.

## Verification performed

- `env -u SIE_API_KEY -u SIE_API_KEY_FILE -u SIE_BASE_URL npm run verify` — **PASS**, 759 tests, 0 failures. Deliverable verification passed (16 specs); insurance-intelligence evaluation passed 229 assertions; fictional intake passed 16/16; prospective evidence verification completed.
- `.unlazy/ocr-hackathon-goal/GATES.md` — **5/5 gates reverified**, including the benchmark manifest, local OCR baseline, benchmark tests, layout/paise checks and paired SIE receipts/cumulative spend.
- The reverified local Tesseract baseline had identical extraction metrics to the preserved baseline. Its latency fields varied under current system load (p50 864 ms on rerun versus 550.5 ms in the frozen comparison), so the original output was restored byte-for-byte and the rerun was saved separately under ignored `work/ocr-upgrade/` evidence.
- Root `GATES.md` continues to record the broader project’s limits; those external and production gates were not relabeled as passed.

## Remaining limits

- Independently authored and adjudicated hospital-bill holdout data, privacy/legal rights clearance and domain review are still required before making real-world accuracy claims.
- The broader project records unresolved event reuse/eligibility and insurer-form redistribution questions. Nothing was submitted or published.
- No production release or insurer decision is authorized. The service remains a synthetic, human-reviewed demonstration.

## Evidence

- [Detailed OCR benchmark and spend report](hackathon-submission/OCR-BENCHMARK-2026-12-02.md)
- [OCR research and engineering upgrade](ocr-research-and-upgrade-2026-12-02.md)
- [Hackathon readiness recheck](hackathon-submission/READINESS-RECHECK-2026-12-02.md)
- [Current project gates](../GATES.md)
- Benchmark gate ledger (private local archive, not published): `.unlazy/ocr-hackathon-goal/GATES.md`
