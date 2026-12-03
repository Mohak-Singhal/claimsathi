# ClaimSathi — Real Indian OCR Validation (2026-12-01)

**Result: public Indian-source local OCR evaluations completed; genuine itemized Indian hospital-bill acceptance remains unverified.** These are separate from the original synthetic four-bill holdout and do not overwrite it. No patient data was uploaded to hosted services.

## Prior tests

The original evidence used **four entirely engineering-generated synthetic hospital bills**, eight expected item rows: 6/8 rows recognized, 100% precision, 75% recall, 85.7% F1, 3/4 exact item sums and stated totals. These cannot establish accuracy on actual Indian medical bills.

## New test A — Real Indian-language document samples (IndicDLP)

- Source: https://huggingface.co/datasets/onath/indicdlp-eval-set-22-sample
- License: **CC BY 4.0**, attribution to the public dataset authors/IndicDLP. Dataset revision pinned to a290507d248c6fab61fcf64bbd9f7a7f3c3384f7.
- Inputs: 60 genuine-source public OCR text-block images, 10 each English, Hindi, Kannada, Tamil, Telugu and Marathi. They originate from Indian document samples; **they are not hospital bills**. Human annotations are from the dataset publisher, not independently adjudicated here.
- Method: local Tesseract v5 PSM 6 with language-trained data and English support, then ClaimSathi source-preserving OCR pipeline. CER and WER calculated over NFC Unicode with collapsed whitespace and unedited punctuation. Every omitted word and processing failure remains in the denominator. No SIE/hosted inference.
- Privacy: images and transcribed source text are processed in local temporary files/memory and not retained. Only source SHA-256, metadata and error counts are saved. 60/60 source hashes matched, 60/60 pipeline calls succeeded; 60/60 remain source-review-required.

| Language | Images | Character error rate | Word error rate |
|---|---:|---:|---:|
| English | 10 | 8.47% | 37.50% |
| Hindi | 10 | 4.54% | 13.45% |
| Kannada | 10 | 4.22% | 24.37% |
| Tamil | 10 | 9.89% | 62.67% |
| Telugu | 10 | 21.65% | 41.90% |
| Marathi | 10 | 5.77% | 19.07% |
| **Weighted overall** | **60** | **7.08%** | **28.87%** |

Exact full-block matches: 12/60. Overall 14,968 reference Unicode characters, 1,059 character edits; 2,082 reference words, 601 word edits. All estimates are **local Tesseract** performance, not hosted Superlinked OCR performance.

Reproducible script: scripts/evaluate-indian-real-ocr.js. Create-only hashed report: work/ocr-upgrade/indicdlp-real-v1.json (ignored, mode 0600). Source model weights and data revisions are SHA-256 anchored in the report.

## New test B — Genuine Indian government medical tariff financial table

- Official PDF: https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf
- Source document: Government of India, Ministry of Health and Family Welfare, CGHS 2025 revised rates notification dated 03.10.2025. Official PDF 331 pages.
- Exact original PDF SHA-256: 85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf.
- Evaluated printed PDF page 8 (one source page) listing **25 genuine published laboratory investigation rows** with codes LB022–LB046 and **75 rupee rates** across non-NABH, NABH and super-speciality facilities for Tier I (X city) semi-private wards. Values were transcribed from the original page image. There has been no second independent annotator.
- Method: native PDF text-layer reading and local 220-DPI OCR raster with Tesseract PSM 3, 6, 11. Exact source-code plus three-row-currency match. Entire 25-row denominator counted, including missing/ambiguous codes. No arithmetic-based or manual OCR repair and no hosted inference.

| Configuration | Codes detected | Complete exact monetary rows | Exact numeric cells |
|---|---:|---:|---:|
| Native PDF text-layer extraction | 25/25 | **25/25** | 75/75 |
| Tesseract PSM 3 | 13/25 | **13/25** | 39/75 |
| Tesseract PSM 6 | 2/25 | **1/25** | 3/75 |
| Tesseract PSM 11 | 10/25 | **0/25** | 0/75 |

The native **100%** result is a single born-digital tariff page. The raster results show severe real table reading-order fragility. None is a hospital-invoice benchmark and published CGHS rates **cannot be substituted** for billed patient charges or policy coverage decisions.

Reproducible script: scripts/evaluate-indian-cghs-rates.js, with pinned PDF source, 25 manually transcribed rows and exact source-rate comparator. Create-only report: work/ocr-upgrade/cghs-real-rates-v1.json (ignored, mode 0600). Source PDF stored only under work/ocr-upgrade in the local machine.

## Remaining limitations, data governance and next acceptance test

- This is a meaningful Indian-specific **domain-transfer diagnosis**. It does **not** prove that ClaimSathi's deployed SIE models correctly recognize actual Indian hospital bills, nor that the synthetic 75% line recall improved.
- Real itemized Indian hospital bills frequently contain private patient IDs, names, addresses, diagnoses and policy references. Public datasets exposing those without independently established rights and de-identification were excluded.
- EkaCare has 288 Indian medically annotated/redacted laboratory reports and prescriptions, but access is gated by dataset terms and those are **not itemized hospital invoices**: https://huggingface.co/datasets/ekacare/medical_records_parsing_validation_set.
- To demonstrate 95% item precision/recall/F1 and 99% exact financial amounts, obtain a lawful, consented and independently dual-annotated genuine Indian hospital-bill corpus. Cover Tier I/II/III cities, multiple hospital software layouts, 1–8 page files, scanned/photos, low-light, rotational degradation, GST, discount and rounding, and Hindi/regional printed forms; count low-quality holds in the full denominator. Compare native PDF text, approved SIE OCR models and local baselines against original source pages with a pre-registered evaluation plan. Do not send any personal health information externally without documented approval.

## Replication / scripts

- Real Indic text benchmark: npm run eval:india:real-ocr. Needs installed traineddata for eng, hin, kan, tam, tel and mar under ignored work/ocr-upgrade/indic-tessdata. Fetches public dataset rows from Hugging Face; never sends them to an OCR cloud provider.
- Real CGHS benchmark: download the official PDF URL above to ignored work/ocr-upgrade/indian-cghs-2025.pdf, then npm run eval:india:cghs. Requires Poppler and Tesseract. Both scripts refuse overwriting saved result files.
- Local tests: node --test test-indian-real-ocr-evaluation.js. Full software verification: npm run check and npm run verify. Dataset evaluation and software pass/fail gate are distinct.

## Hosted SIE cost checks on the *public non-patient* CGHS page (nonbillable only)

A dispatch-free estimate was requested against the actual raster of the published Indian CGHS page (image SHA-256 in ignored work/ocr-upgrade/cghs-hosted-estimates-v1.json, input 462,866 bytes). Using the SIE 2026-11-29-production-bootstrap-v63 ratebook, the **conservative pre-dispatch reservation ceilings** were:

| SIE OCR model | Per-image quote in credits | Hosted inference executed |
|---|---:|---|
| lightonai/LightOnOCR-2-1B | 200 | No |
| zai-org/GLM-OCR | 25 | No |
| lightonai/LightOnOCR-3-4B | 1,757 | No |

These ceilings are NOT settled charges, latency measures or quality results. An approved per-request and total spending budget was not supplied; no model requests were dispatched. This does not measure hosted SIE OCR accuracy. The quote JSON contains no API credentials or raw extracted patient text.


## 2026-12-01 repair iteration (new evaluation artifacts; older results preserved)

The documented 13/25 CGHS flat-text OCR result is historical; no source fixture or benchmark label was overwritten. Geometry-aware reconstruction using original Tesseract PSM3 source word boxes recovered all **25/25** original three-rupee-rate groups, with **19/25** matching exact raw printed service-code tokens and **6/25** using unverified OCR letter-O/zero code proposals. Original text, each word bounding box and source hash remain preserved; no amount was inserted or adjusted to force a result. This result concerns a public Indian **tariff schedule** with handwritten engineering annotations, not a real hospital invoice.

The new native-PDF first route was tested end-to-end with the actual official CGHS page copied from its genuine 331-page source PDF: **25/25** exact printed tariff rows and zero hosted calls. The application attempts native text by default and requires meaningful text from every physical page; it falls back to OCR for partial/mixed PDFs, preserves blank-page review holds and never treats OCR/native text as source authentication.

A separate fixed IndicDLP 5-development/5-heldout split within each six-language source subset compared Tesseract PSM 3, 4, 6 and 11. Dev-selected modes degraded heldout word error **32.69% (PSM6) to 35.54%**, and character error **7.01% to 9.53%**. Therefore no adaptive mode change was shipped; this same already-inspected public sample is still *not an independent unseen corpus*.

New source-preserving Indian Unicode decimal numeral support handles exact fixed-point values in multiple scripts with explicit original-glyph review holds. A geometry-only OCR word-group table view and claimant-attributed manual missing-item review are available, but they are never silently upgraded to authenticated extraction or approved insurer facts. Old claimant decisions are invalidated on changed OCR text and retained in history.

Detailed fixes and tests: docs/ocr-fixes-2026-12-01.md. New create-only reports: work/ocr-upgrade/cghs-spatial-real-v2.json, work/ocr-upgrade/cghs-native-pipeline-real-v3.json and work/ocr-upgrade/indicdlp-modes-real-v2.json. Original evaluated inputs and labels remain unchanged. The representative, authorized, independently adjudicated real Indian hospital-bill acceptance benchmark remains outstanding.
