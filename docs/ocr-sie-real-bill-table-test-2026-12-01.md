# ClaimSathi Phase 1 — live Superlinked SIE OCR on two real Indian hospital-bill tables (2026-12-01)

**Outcome:** Actual hosted Superlinked SIE Docling OCR was executed **successfully on two billing-only crops derived from the user's real Indian hospital-bill screenshots**, not synthetic samples. **Production status: not approved.** The full original screenshots were **never uploaded**. The numbers below are a limited, single-reader selection test and cannot establish complete Indian hospital invoice accuracy.

## Privacy, source, and processing scope

- Input collection: the **22 user-provided screenshots** previously indexed under a separate local directory. For this hosted test, only screenshot IDs **p04 and p07** (different bill/document groups) were used. The source PNG SHA-256 values were verified against the original immutable, ignored baseline report `work/ocr-upgrade/phase1-local-user-bills-v1.json`. No patient names or source filenames are recorded in the output reports.
- **p04**: real hospital final bill, nine service lines and seven named financial summary fields. A fixed bounding box retained just the charge table and right-hand financial reconciliation. Patient-identification header and clinical metadata were excluded; the lower-left signatory/seal region was covered with white pixels.
- **p07**: real hospital invoice with 17 selected charge lines across room, ICU and professional-fee sections, plus three section totals. Its table alone was cropped below the patient-identity, address, reference-number and medical-history header.
- Both crops were upscaled to improve legibility, converted to RGB, and had **embedded metadata, including the inherited color profile, stripped**. The resulting pixel crops were visually inspected; **no direct patient identifiers were visible**. The cropped images alone were sent to SIE. The original full-page images were not transmitted, copied into the app repository, or stored in the live SIE reports.
- This is a **one-time experimental use explicitly requested by the user**, not proof of a copyright license, independent clinical data rights, vendor data-processing approval, de-identification certification, or a general right to batch-upload the other 20 screenshots. No PDF, bill header, handwritten patient identifiers, original files, or full patient records were transmitted.
- Private cropped input bytes, visual-inspection note, frozen selected-label references, quote/response accounting, and aggregate reports are all under **ignored `work/ocr-upgrade/` paths** and have restricted local access permissions. Raw hosted OCR text is consumed in memory for scoring and not written to disk or Git.

## Measured live SIE results

| Source real-bill crop | SIE model | Selected exact service + amount on same OCR line | Named summary amount on same OCR line | SIE provider-reported debit | SIE latency |
|---|---|---:|---:|---:|---:|
| p04 — final hospital bill charge table | `docling:ocr` | **6/9** | **4/7** | **186 credits** | **6,828 ms** |
| p07 — multi-section inpatient itemized invoice | `docling:ocr` | **10/17** | **3/3** | **186 credits** | **8,656 ms** |
| **Total** | **2 requests** | **16/26 (61.5%)** | **7/10 (70.0%)** | **372 credits** | — |

The **authenticated model catalogue and nonbillable estimate** were called before dispatch, and the two quotes were **186.000000 credits each**, below the hard caps of **200 credits per request** and **400 credits total**. Exactly two hosted Docling image-OCR requests were sent, sequentially, with auditable **before/after** request ledger checkpoints. Both returned OCR content and usage metadata reporting **186.000000 credits debited per request**. There were **zero automatic retries, zero LightOn/GLM fallbacks**, and zero use of Apple Vision.

The same two crops were also evaluated using local Tesseract PSM3 without exporting their text; with the **same strict same-line source-description/amount rule**, that baseline matched **0/26** items and **0/10** named totals. Description text was frequently detected, but table columns were output as separate lines; therefore this strict metric should **not** be construed as overall zero text-recognition accuracy. SIE's better preservation of description/amount relationships in these cropped examples is useful, but the two systems' full document extraction accuracy was not measured.

## Critical metric limitations

- **Single-reader and partial labels:** Exactly 26 selected service descriptions/amounts and 10 labeled totals were transcribed earlier on these two screenshots by one reader. They are not independently adjudicated, complete item-by-item annotations.
- **Same-line metric, not full field F1:** An item passes only when the expected description and exact amount share the same OCR result line. The result may be falsely low if a model emits an accurate table in separate Markdown elements or a description wraps. Conversely, the score does not validate quantities, unit rates, taxes, discounts, item uniqueness, text span bounding boxes or false-positive item suggestions.
- **Multi-section bill subtotals:** The p07 table includes repeated description names and separate room/ICU/professional totals; any use for claims must distinguish sections, not simply join values by description text.
- **Financial correctness:** 7/10 extracted named summary amounts does **not** mean 70% financial correctness on actual invoices; there is no independent evaluation of full charge-to-payment reconciliations or the app's final payable calculation.
- **Source permissions and deployment:** The user authorized a private experimental SIE test on cropped bills, but there is no independently certified source license, vendor privacy agreement, held-out corpus, statistical sample-size basis, or human sign-off. **These two crops cannot satisfy the project’s production thresholds.**

## Source-linked, auditable local artifacts

- `scripts/prepare-sie-real-bill-table-crops.py`: verifies original frozen image hashes and uses two hard-pinned screenshot indices/crop rectangles, an explicit environment-provided input directory, footer masking, and metadata stripping. It intentionally refuses to overwrite existing redacted crops.
- `work/ocr-upgrade/sie-real-bill-table-crops-v1/{source-manifest.json,visual-redaction-review.json}`: SHA-256 pinned source/crop mapping and pre-transfer visual review (ignored/private).
- `scripts/evaluate-sie-redacted-real-tables.js`: only accepts those two reviewed SHA-256-pinned crops and performs quote-only or explicitly paid evaluation. Original photos or an arbitrary user-selected image path **cannot** be substituted without a full new review and code change.
- `work/ocr-upgrade/phase1-sie-redacted-real-bills-v1.json`: **quote-only** preflight (no charged inference; 372 credits quoted), with `.md` and `.ledger.jsonl` evidence.
- `work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.json`: actual two-request SIE OCR results, selected-label counts, Tesseract same-crop comparison, and provider-reported debits, plus `.md` and `.ledger.jsonl` (ignored/private).
- `test-ocr-sie-redacted-real-tables.js`: source preflight, redaction constraints, and safe score summary tests.

## Reproduction (do not accidentally spend credits)

After deleting the **generated test crop folder only** when deliberately rebuilding and re-reviewing crops, set `CLAIMSATHI_BILL_SCREENSHOT_DIR` locally to the original user-authorized screenshot directory; avoid writing this path into scripts or CI logs. Then run `npm run eval:ocr-phase1:sie-real-tables:prepare` and **visually review both new crops before explicitly creating a new private visual-review manifest**. Never automatically approve redaction. The prepared crops alone are not sufficient to authorize hosted processing.

With an already inspected, SHA-256-pinned and approved local crop pair, quote nonbillably using `npm run eval:ocr-phase1:sie-real-tables -- phase1-sie-redacted-real-bills-v3`. Paid dispatch requires explicit `--execute` and an **unused** version name: `npm run eval:ocr-phase1:sie-real-tables -- phase1-sie-redacted-real-bills-v4 --execute`. Do **not** repeat an unsettled dispatched request. These are reproduction instructions, **not** additional calls made in this run.

**Next engineering priorities:** improve SIE Markdown table parsing with row/cell provenance, add money-column anchoring and section-aware reconciliation, and have independently blinded reviewers verify all rows in a broader rights-cleared set. The production gate should record this genuine SIE-on-real-crop evidence without granting a release.
