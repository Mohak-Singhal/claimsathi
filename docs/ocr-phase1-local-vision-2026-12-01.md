# ClaimSathi Phase 1 — Mac Vision local OCR candidate vs Tesseract (2026-12-01)

**Status:** New local OCR model benchmark completed. **This is an exploratory candidate comparison, not production approval or a new independent holdout.** The original 22 screenshots of Indian hospital documents were read in place. Some contain identifiable patient data, therefore **no raw OCR text, patient names, patient identifiers, source screenshots, addresses or invoice line descriptions are placed into this document or the machine-generated result reports**.

## New candidate and same-source comparison

macOS 15 includes Apple's **Vision** framework, which allows local text extraction without sending source screenshots to Superlinked or another internet service. The local helper `scripts/local-vision-ocr.swift` was compiled as an explicitly opt-in native executable under ignored `work/ocr-upgrade/claimsathi-local-vision-ocr`. The companion `scripts/evaluate-private-bill-vision.js` ran the executable against each of the exact 22 user-provided PNG screenshots (verified by the original baseline SHA-256) and compared results against the **same frozen, one-reader reference labels for six screenshots** used by the earlier Tesseract evaluation.

Both OCR methods evaluated **all 22 pages** successfully, but the frozen manual reference covers only **57 selected charge lines and 25 selected named summary values** on six pages. The strict check requires the expected service description and exact INR amount on the **same returned OCR line**, not merely the correct number anywhere in the output. The test is not all-items precision, quantity/tax/discount accuracy, clinical decision validation or a proper statistically independent estimate.

| Metric | Original Tesseract PSM3 | Mac Vision accurate / en-US | Change |
|---|---:|---:|---:|
| Source screenshot pages successfully processed | 22/22 | 22/22 | Equal |
| Exact description-plus-charge-amount matches on the six labeled pages | **37/57 (64.9%)** | **46/57 (80.7%)** | **+9 rows, +15.8 percentage points** |
| Named financial summary-and-amount matches | **9/25 (36%)** | **17/25 (68%)** | **+8, +32 points** |
| App's unverified OCR text parser candidate line count | 87 | 214 | Not accuracy; may include more false positives |

### Per-page diagnostic

| Screenshot index / type | Selected charge reference count | Tesseract PSM3 | Mac Vision | Named summary match PSM3 → Vision |
|---|---:|---:|---:|---|
| 01 — provisional inpatient account | 12 | 11 | 12 | 4/4 → 3/4 |
| 04 — Indian hospital final bill | 9 | 1 | 9 | 1/7 → 6/7 |
| 07 — itemized hospital invoice | 17 | 14 | 12 | 2/3 → 3/3 |
| 09 — outpatient receipt | 1 | 1 | 1 | 1/1 → 1/1 |
| 10 — final credit hospital bill | 9 | 7 | 9 | 1/5 → 3/5 |
| 22 — final page of five-page detailed bill | 9 | 3 | 3 | 0/5 → 1/5 |

Remaining difficult layouts are multi-column and densely printed pages, especially the last page of the five-page bill and the invoice with multiple colored subtotal bands. Different OCR engines succeed on different selected labels: the **best-of-both, reference-informed** union could cover **49/57** selected lines and **18/25** selected summaries, but it would be an *oracle diagnostic*, not a deployable accuracy result. Do **not** present that union as an independently selected or automatically reconciled model.

## Privacy and release limitations

1. All OCR used macOS's local Vision framework, reading the screenshot data in place through `VNImageRequestHandler`. The helper emitted text only through its stdout pipe to an in-memory Node subprocess. The app runner **only wrote hashes, aggregate test numbers, page IDs and selected non-identifying label keys**. No raw text was saved or sent to a hosted vendor.
2. The same 22 captures include **13 bill/financial pages and 9 medical/insurance support pages**, representing about **11 provisional document groups**, not 22 unrelated patients. An individual account may appear multiple times. Source rights and patient de-identification were not independently verified.
3. The reference labels were transcribed by a single reader after seeing the images, and only cover selected rows. That means scoring on the same six pages is *retrospective exploration*, not a pre-registered independently adjudicated holdout.
4. The native Apple Vision executable is **macOS-specific**. ClaimSathi's deployable OCR implementation may run elsewhere. This benchmark does not establish integration, runtime parity, financial reconciliations, cost, failure modes or latency under production deployment.
5. The candidate count increased from 87 to 214. This is not automatically beneficial: the project's conservative parser can return incomplete line candidates from arbitrary monetary text. It must not automatically submit medical claims without source-linked human review.
6. The earlier LightOnOCR provisioning error and unknown settled credit charge are unaffected. **No new hosted inference credits were used.**

## Files and reproducibility

- `scripts/local-vision-ocr.swift`: local-only macOS Vision OCR engine. Uses `VNRecognizeTextRequest` accurate mode with English recognition and no language correction. Native bounding boxes are grouped by y-coordinate and sorted by x-coordinate before creating review-only OCR lines.
- `scripts/evaluate-private-bill-vision.js`: checks original screenshot SHA-256s against the frozen Tesseract baseline, reuses the existing private reference annotation SHA-256s, scores each screenshot locally and writes create-only, privacy-preserving output.
- `test-ocr-private-bill-vision.js`: aggregate denominator and privacy/no-cloud invariants.
- Immutable run report: ignored `work/ocr-upgrade/phase1-local-user-vision-v1.json`, accompanying `.md` and local compiled native binary.
- Baseline: ignored `work/ocr-upgrade/phase1-local-user-bills-v1.json` and single-reader reference `work/ocr-upgrade/phase1-private-screenshot-selected-reference-v1.json`.

Commands on the authorized Mac, with the exact input directory in a locally configured variable:

```bash
npm run eval:ocr-phase1:build-local-vision
npm run eval:ocr-phase1:local-vision -- "$CLAIMSATHI_BILL_SCREENSHOT_DIR" phase1-local-user-vision-v2
npm run eval:ocr-phase1:production-gate -- phase1-production-gate-v5
```

All run reports are create-only; use new version numbers. The release gate generated for this work is `work/ocr-upgrade/phase1-production-gate-v4.json`, status **PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING**. Apple Vision is worth further **local development testing**, but the app's **95% item-level and 99% financial production acceptance remain unverified** on a properly authorized, independently labeled Indian hospital invoice holdout.
