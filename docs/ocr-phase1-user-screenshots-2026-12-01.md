# ClaimSathi Phase 1 — User-provided Indian hospital bill screenshots (2026-12-01)

**Run classification:** Local-only exploratory OCR diagnostic. **Formal production validation: not accepted.** This is based exclusively on the 22 PNG screenshots placed by the user under the separately connected local `claimsathi/data/` folder (outside this app's working repository). Images are left in their original location, and no original image, OCR text, patient identity, address, bill number, or phone number is embedded in this report.

## Source and privacy handling

- The user supplied three web page URLs (SlideShare `bills-1pdf/262275444`, Scribd `890878617`, Scribd `696340981`) and then identified the local screenshot directory. The exact per-screenshot correspondence to those webpages is **not cryptographically verified**; do not invent URL-per-page attribution.
- Local input inventory: **22 PNG screenshots**, sorted by capture time. Visual inspection categorized **13 billing/financial pages** and **9 clinical or insurance support pages**. They span **11 document/page groups**, which are **not** 11 verified independent patients or original bill instances. The same SevenHills account appears in both a final-bill page and later bill-breakup pages; no double counting as separate real cases.
- Several screenshots visibly include real-person identifiers and medical history. **No provider SIE/hosted OCR requests were made**; Tesseract OCR was executed locally and the raw OCR text existed only in process memory. Input screenshots, image crops, raw OCR text, names, phone numbers, private address fields, and patient IDs were not written into generated reports.
- In the screenshot-only GitHub repository, the original `data/` path was previously untracked and not ignored. A root `.gitignore` was added with `/data/` and `.DS_Store` to prevent accidental future Git commits of patient images. All 22 original screenshots remain untouched. The separate app repository's private reference and report files live under ignored `work/`.
- These images were supplied by the user for private local review. This does **not** establish copyright authorization, permitted redistribution, appropriate patient consent, or permission to upload them to a third-party hosted model. They are not a licensed public production benchmark.

## Document grouping used in the local evaluation

| Screenshot indices | Group | Treatment |
|---|---|---|
| 01–02 | Inamdar provisional inpatient bill | Bill pages, aggregated charge categories and advances |
| 03 | Apollo discharge summary | Clinical support, not bill charges |
| 04 | New Tejmati hospital final bill | Bill page, itemized charges and settlement |
| 05–06 | Sangeetha discharge summary | Clinical support, not bill charges |
| 07–08 | Sangeetha invoice | Bill pages, multiple charge sections |
| 09 | Sangeetha outpatient receipt | One-service cash bill |
| 10 | SevenHills credit final bill | Bill page and account-head summary |
| 11–14 | SevenHills clinical documents | Clinical support, not bill charges |
| 15 | SevenHills settlement statement | Financial/bill support |
| 16–17 | Medical-insurance supporting forms | Insurance support, not bill charges |
| 18–22 | SevenHills inpatient bill breakup | Five-page detailed itemized bill |

Grouping is manual and provisional; it must not be used to infer a verified unique patient count or signed document authenticity.

## Local test protocol

The source PNG bytes were verified at intake with SHA-256 and PNG signatures. Every image received ClaimSathi's conservative pixel-dimension screen; all passed **dimensions only**, which does not certify text sharpness, scanning quality or successful OCR. Each screenshot was evaluated with local **Tesseract PSM3 and PSM6**, without contacting a network model.

For **six representative billing screenshots** (01, 04, 07, 09, 10, 22), selected source line descriptions and corresponding INR amounts were visually transcribed as a **single-reader, non-independent** reference. There are **57 reference charge rows** and **25 named financial summary fields**. The strict scorer requires the named charge and its exact amount in paise on the **same OCR output line**, without reusing an OCR line for multiple reference rows. Missing, wrapped, displaced or misread values fail this strict check. This measures a limited subset, **not whole-document OCR recall/F1 or all invoice fields**.

| Mode | Screenshots OCR processed | Selected charge-row same-line matches | Financial summary matches | Unverified ClaimSathi parser candidates |
|---|---:|---:|---:|---:|
| Tesseract PSM3 | **22/22** | **37/57 (64.9%)** | **9/25 (36%)** | 87 |
| Tesseract PSM6 | **22/22** | **23/57 (40.4%)** | **7/25 (28%)** | 70 |

The parser candidate counts are **not true positive counts**, because the current strict normalization parser does not accept ordinary hospital table cells as fully structured invoice items without explicit review. Its returned candidate items may include unrelated monetary lines or source fragments. These screenshots demonstrate important unresolved extraction and layout issues. **No inference about Docling's or GLM-OCR's performance on these pages is justified**, because only local Tesseract was used here.

### Selected source-page breakdown

| Screenshot | Source charge reference rows | PSM3 | PSM6 | PSM3 named summary fields |
|---|---:|---:|---:|---:|
| 01 — Inamdar provisional | 12 | 11 | 12 | 4/4 |
| 04 — New Tejmati final | 9 | 1 | 1 | 1/7 |
| 07 — Sangeetha invoice | 17 | 14 | 2 | 2/3 |
| 09 — Sangeetha outpatient | 1 | 1 | 0 | 1/1 |
| 10 — SevenHills final | 9 | 7 | 7 | 1/5 |
| 22 — SevenHills detailed final page | 9 | 3 | 1 | 0/5 |

**Investigative observation:** The single-reader transcription of Inamdar screenshot 01 produces a source charge-category sum **₹0.19 above** its printed gross amount. The discrepancy could be printed rounding, a source typo or a visual transcription error. It is **not** corrected or hidden; independent source review is needed before declaring a genuine bill discrepancy. The final SevenHills summary and the last breakdown page contain matching category amounts in the single-reader reference, indicating duplicated bill coverage across the screenshot set rather than independent patients.

## Reproduction and artifacts

- Runner: `scripts/evaluate-private-bill-screenshots.js`.
- Input: path explicitly supplied by the user, provided as a command-line argument. The absolute personal-home path is intentionally not persisted in the generated report.
- Frozen selected-label reference (ignored/private): `work/ocr-upgrade/phase1-private-screenshot-selected-reference-v1.json`.
- Actual non-overwriting outputs (ignored/private): `work/ocr-upgrade/phase1-local-user-bills-v1.json` and `work/ocr-upgrade/phase1-local-user-bills-v1.md`.
- Suggested replay, after setting a local shell variable to the original directory: `npm run eval:ocr-phase1:user-screenshots -- "$CLAIMSATHI_BILL_SCREENSHOT_DIR" phase1-local-user-bills-v2 work/ocr-upgrade/phase1-private-screenshot-selected-reference-v1.json`. Use an **unused** v-number; output is create-only.
- No raw screenshots, raw OCR text, source patient details, or full private labels belong in the tracked repository. Keep `data/` ignored, and do not commit the private output artifacts.

## Release decision

These documents **are useful** for testing Indian hospital invoice layout and failure modes, but **do not satisfy the Phase 1 production acceptance gates**: re-use permissions and privacy review are unverified, many images are the same encounter, only 6 pages have single-reader partial labels, 95%+ source-linked item accuracy and 99%+ financial correctness are not demonstrated, and no hosted deployment pathway has been approved for patient documents. The new release-gate audit must record the exploratory evidence separately and remain fail-closed.

## New local Apple Vision candidate (after original PSM3/PSM6 screenshot replay)

A **macOS-native Apple Vision OCR** candidate was compiled and evaluated on the exact same 22 user screenshots with the **unchanged frozen one-reader selected labels**. Results: Apple Vision **46/57 exact same-line description+amount matches** compared with original Tesseract PSM3 **37/57**; **17/25 named monetary summary matches** vs **9/25**. The native candidate is not automatically promoted to production or to an all-items true accuracy figure. It also yields **214 unverified ClaimSathi parser candidates** vs the previous 87, which may include additional false positives. The source-linked, privacy-preserving run and limitations are in `docs/ocr-phase1-local-vision-2026-12-01.md`; ignored output is `work/ocr-upgrade/phase1-local-user-vision-v1.json`. The production gate is now version v4 and **still blocked**.
