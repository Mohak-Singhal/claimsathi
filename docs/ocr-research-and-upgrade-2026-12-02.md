# ClaimSathi OCR research and verified engineering upgrade — 2026-12-02

**Scope:** fictional Indian-style hospital bills and review-only claims preparation. **No patient files, new paid hosted SIE requests, model training, model migration, production release or insurer decisions.** This report distinguishes *current independent public research*, *changes implemented and locally tested*, and *recommendations not yet benchmarked*.

## Executive decision

Do **not** replace the current source-linked Docling/GLM-OCR pipeline simply because a model leads a general OCR benchmark. A hospital bill requires unusually reliable amounts, table-to-row alignment, and provenance. Use a **selective multi-stage OCR pipeline** with high-quality PDF rendering, appropriate language recognition, layout parsing, deterministic exact-rupee verification, and independent second reads **only** for ambiguous source regions.

For a production-oriented evaluation shortlist:

| Candidate | Why test it | Important caution |
|---|---|---|
| Existing SIE Docling OCR + GLM-OCR | Already integrated, has quotes/credit caps, frozen fictional evidence and separate review records | No independent medical-bill accuracy certification; do not silently change models |
| PP-OCRv6 medium for English/Latin | Newly released June 2026; fast specialized text detection/recognition | Its single 50-language model does **not** cover Hindi/Devanagari |
| PP-OCRv5 **Devanagari** recognizer | Explicit Hindi/Marathi/Nepali and English support | Requires a separately deployed local recognizer and measured table parsing |
| PaddleOCR-VL and PP-StructureV3 | Structure-heavy PDF/tables, layout parsing, coordinate and reading order | Public document benchmark strength may not transfer to hospital receipts |
| MinerU 2.5 / alternative specialized document VLM | Strong general document parsing; use as an independent challenger | Must evaluate exact monetary table line accuracy, not only Markdown similarity |
| Mistral OCR 3 (model `mistral-ocr-2512`) | Hosted OCR with explicit HTML/Markdown table format | Additional provider, data residency/privacy/consent, pricing and account approval required |
| Qwen-VL-OCR | Document/text localization and table recognition, some rotation correction | Cloud region availability and data transfer; not a drop-in locally pinned SIE model |

**Evidence:** [PaddleOCR official release/docs](https://www.paddleocr.ai/main/en/index.html), [official Hindi recognizer list](https://www.paddleocr.ai/main/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html), [PaddleOCR-VL layout](https://github.com/PaddlePaddle/PaddleOCR), [OmniDocBench leaderboard](https://github.com/opendatalab/OmniDocBench), [ACL 2026 InduOCRBench table/industrial document distribution-shift study](https://aclanthology.org/2026.acl-industry.60.pdf), [Mistral OCR 3 announcement](https://docs.mistral.ai/resources/release-note/2025-12-18-ocr-3-and-ocr-api-enhancements), [Qwen-OCR official developer guidance](https://docs.qwencloud.com/developer-guides/multimodal/ocr).

Public benchmark winners differ by task and benchmark version. The 2026 industrial-document study found large drops between a standard benchmark and industrial layouts, especially in **table structure**; it is **not** a study specific to Indian hospitals or medical reimbursements.

## What was actually implemented

### 1. Bounded high-detail PDF rasterization

Previously `phase5a-pdf-raster.js` always used `pdftoppm -scale-to 1600`. A4 595×842 pt then yielded roughly **1,132×1,600 pixels** (~137 effective DPI on the long edge), even for very small source font.

The upgraded rasterizer now supports:

- `profile: "standard"`: unchanged default 1,600-pixel long edge, preserving old behavior and credit expectations.
- `profile: "detail"`: up to **3,200 pixels long edge** for **PDF vector rendering only**, with an **8-million decoded-pixel** cap, image byte bound and geometry-aware downscaling for square pages.
- Source SHA-256, physical page number, PDF rotation, derived image SHA-256, raster profile, scale and actual decoded pixel dimensions retained as audit metadata.
- Explicit single/multiple-page selection preserved. An unknown profile or malformed raster is rejected; no automatic fallback to another page or paid model.

**Two opt-in controls, both off by default:**

- `CLAIMSATHI_OCR_RETRY_DETAIL_RASTER=1`: higher-detail local PDF page raster for an **already authorized, single, source-linked selective OCR retry**, with pinned *independent* SIE model and existing retry/quote caps. No extra inferred retry is scheduled merely by enabling this flag.
- `CLAIMSATHI_OCR_PDF_RASTER_DETAIL=1`: higher-detail raster for the **synthetic local-demo-only quoted PDF-image primary** (`SIE_OCR_PDF_RASTER_PRIMARY=1`). It still quotes every page before any potentially paid dispatch and retains all per-page/aggregate credit caps. **Not production-approved.**

Increasing raster resolution for a low-quality bitmap photo does not restore already missing information: ask for a clearer original photo instead. See [Google Document AI file quality guidelines](https://docs.cloud.google.com/document-ai/docs/file-types) (200 DPI minimum recommendation; 300 DPI+ generally better) and [Tesseract image quality guide](https://tesseract-ocr.github.io/tessdoc/ImproveQuality.html) (rescaling, deskew, binarization, segmentation and borders).

### 2. Review-only Hindi billing table understanding

`ocr-layout.js` now recognizes a constrained set of Hindi headings in Markdown/HTML OCR tables, such as `विवरण`, `मात्रा`, `दर`, `छूट`, `कर` and `राशि`. `ocr-normalization.js` recognizes a narrow Hindi label dictionary including `कुल योग`, `कुल राशि`, `देय राशि` and `शुद्ध राशि`, mapped to corresponding provisional bill-total categories.

All Hindi label mappings retain the **original source quote, untouched source digits, known-alias normalization marker and an explicit human-review requirement**. Other similar or unsupported labels do not become totals; ambiguous OCR characters like capital O in the number cannot be silently repaired. An implausibly long total is refused. Existing Devanagari-digit-to-integer-paise logic remains review-only.

### 3. Verified offline, synthetic-only example

`scripts/benchmark-ocr-raster-detail.js` generates one fictional A4 PDF with 18 small-font (5.1 pt) bill rows, renders it in both modes and runs **local Tesseract English OCR**. It never loads patient data, connects to SIE or transmits files.

| Exact string metric, one synthetic source | 1,600px standard | 3,200px detail |
|---|---:|---:|
| Rendered pixels | 1,132×1,600 | 2,263×3,200 |
| Recognized exact row identifiers | 0 of 18 | 9 of 18 |
| Recognized exact amount strings | 6 of 18 | **18 of 18** |

The source SHA-256 is `6e21b2294625aede6f77476c20472f5287df19daeb3469c1284e818664a84a5c`. Both variants use identical source bytes; only raster resolution differs. **These are exact-token matches within a generated fixture, not proven line-item associations or accuracy on photographed/medical documents.** Detail 3,200px can be slower, increase memory and affect hosted image credit quotes.

Re-run locally with `npm run eval:ocr:local-raster` if Tesseract and Poppler are installed. The script deletes temp images and outputs only aggregate fictional metrics.

## Recommended production OCR architecture (not all stages deployed)

```text
Upload: format, MIME, bytes, source SHA-256, consent, access control
  → native PDF text-layer detection before any paid OCR
  → photo/PDF page quality: rotation, blur, glare, crop, DPI, page count
  → source-linked rendering/deskew where actual source supports it
  → script-based OCR: EN specialized + Hindi Devanagari specialized
  → layout/table model: cell coordinates, reading order, physical page
  → strict typed schema with raw quote, page, bbox, OCR source hash and model
  → integer-paise checks: quantity × rate, discounts, taxes, subtotals, totals
  → compare against original photo/PDF and policy/settlement identity
  → if uncertain: local reparse, targeted cropped second read, or ask to rescan
  → recipient-specific safety guard + human approval for a review package
```

Keep the original text/image immutable. Never substitute a second OCR model's best-looking amount, select a result merely because totals reconcile, auto-approve a payment, or treat model scores as calibrated probabilities.

## Acceptance experiment before adopting an alternative OCR model

1. Prepare **independently labeled, legally licensed or explicitly consented** holdout data from different hospital formats and regions, plus fictional Hindi/English/Hinglish invoices. Exclude any personally identifying or clinical data until the independent privacy release gate permits it.
2. Freeze a manifest: source SHA, page number, crops, original rotation, field/row labels, reviewer identity and document provenance. Separate development from blind final testing.
3. Compare the **same source images/pages** at the same budget and allowed resolution across current SIE, PaddleOCR-VL/PP-StructureV3, English PP-OCRv6, Hindi PP-OCRv5 Devanagari, and optionally a privacy-reviewed hosted challenger. Record quote, actual debit, latency and failed/held outcomes.
4. Measure character error rate (CER), word error rate (WER), amount exact-match rate, line-item matching precision/recall/F1 with multiplicity, table cell association / TEDS where appropriate, stated-total accuracy, field source-coordinate integrity, page coverage, and overall safe abstention. Score blur/rotation/low-quality/Hindi/multi-page strata separately.
5. Require human verification, hard source references and budget-controlled individual retries. Treat undecidable cases and no provider availability as **holds**, not a false pass. Do not claim insurance benefit correctness from OCR.
6. Promote a candidate only after an independently reviewed change gate proves improvement on held-out real-world-like layouts **without raising unsafe numeric substitutions**; separately obtain production security, privacy, SIE-account and clinical/insurance-domain approvals.

## Local verification

```sh
node --test test-ocr-research-improvements.js
node --test test-ocr-normalization.js test-ocr-layout.js test-ocr-indic-numerals.js test-ocr-retry.js test-ocr-phase56-completion.js test-hosted-pdf-raster-primary.js
npm run eval:ocr:local-raster
npm run security:verify
npm run verify
```

**Remaining blockers:** no new hosted SIE A/B test, no independently labeled real Indian hospital bills, no deployed Hindi PP-OCRv5 model, no measured on-device Indic OCR benchmark for this exact change, and no real-patient production release. This is an engineering OCR upgrade and research plan, **not a claim of the best OCR system worldwide**.
