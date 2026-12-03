# ClaimSathi Phase 1 — Additional public hospital-bill documents and local OCR diagnostics

**2026-12-01. Result:** Two intentionally government-published hospital-format PDFs acquired and tested locally. **This is real-source document-layout testing, NOT independent validation of original Indian hospital invoices or patient population representativeness.** No real patient identifiers were exported, no hosted model was called, and no provider credits were spent.

## Files acquired (local, ignored work/)

| Source | What is actually published | Original PDF SHA-256 | Test category |
|---|---|---|---|
| Virginia Victims Fund / Riverside Health System | Redacted itemization of hospital charges, payer adjustments, final balance, with some service descriptions masked | `1f8e8ff9fa56dfd1054c0d581b8cc7cdbbba205899a2223832c7888676b417ee` | Hospital-issued-format **sample** from a real provider; real patient encounter unverified |
| Georgia Criminal Justice Coordinating Council | Annotated example of a forensic medical examination bill, with service lines and totals, using fictitious hospital and patient | `1bc6ac837efe549cdba5adf6ae43b7a38f19985e2908fb3d0d386d596356425e` | Explicitly **illustrative** document, not a real patient case |

Official source URLs:

- https://vvf.virginia.gov/sites/default/files/Documents/Sample-Itemized-Billing-Statement-Riverside.pdf
- https://cjcc.georgia.gov/document/document/172965491fme-itemized-bill-examplepdf/download

Local source copies: `work/ocr-upgrade/public-bill-documents/riverside.pdf` (one page, 431,036 bytes) and `work/ocr-upgrade/public-bill-documents/georgia.pdf` (one page, 201,840 bytes). Their checksums are pinned in the reproducible script; neither is re-distributed in the git workspace or embedded in the resulting reports. The original Virginia sample visibly blocks patient-identifying fields. Source metadata/text-layer redaction was **not independently certified**, so keep copies local and do not upload them to hosted vendors.

## Run details and observations

Source pages were rasterized locally with Poppler at **220 DPI** and passed to locally installed Tesseract `eng` with page segmentation modes 3 and 6. A **single author visually transcribed** each printed charge-line amount and final total, then scored exact decimal money tokens using multiplicity-aware comparison. The same monetary token may occur elsewhere; this method does **not** prove line description/amount association, OCR bounding-box correctness, quantity, discounts, or independently adjudicated totals.

| Document | Visible source charge lines | Tesseract PSM3 recovered | Tesseract PSM6 recovered | Printed total present in OCR |
|---|---:|---:|---:|---|
| Virginia Riverside sample | 10 | **10/10** | **10/10** | Yes |
| Georgia illustration | 8 | **7/8** | **7/8** | Yes |

Riverside has a printed original hospital-charge total of **$13,658.83** and a separately printed zero account balance after payer adjustments. Georgia's illustrated service charges total **$667.70**. These are **USD** U.S. documents, so they test currency/layout resilience rather than Indian INR-specific claim rules. Neither document can establish a 95% real Indian bill-line F1 or 99% financial accuracy because the first has masked descriptions and the second is illustrative.

Data handling: The report records only document source URLs, source/raster/OCR hashes, source charge counts, the printed totals, exact token-match counts, and time; it serializes **no raw OCR text or patient names**. Original PDF files remain in ignored `work/` under local access controls. No internet API received the source PDFs during OCR. There were zero hosted inference calls.

Reproduce: `node scripts/evaluate-public-hospital-bill-examples.js phase1-public-bill-examples-v3` (use an unused version; evidence reports are create-only). Latest corrected report: `work/ocr-upgrade/phase1-public-bill-examples-v2.json` and `.md`. Tests: `test-ocr-public-hospital-bill-examples.js` checks exact cents and multiplicity-aware numeric tokens.

## More genuine medical-bill data located, with usage constraints

- **StructBill-CN** has real-world, de-identified Chinese medical-billing settlement/fee-list images and hierarchical annotations, apparently including an independently published public OOD subset. However, the dataset's terms are **CC BY-NC-SA 4.0 and academic research only**, with commercial use prohibited. It is **not imported into the ClaimSathi product**; explicit permission and independent provenance checks would be required for commercial product evaluation. https://github.com/vanvan6992/StructBill-CN ; https://huggingface.co/datasets/VANVAN6992/StructBill-CN
- **MeDocVL** references 800 real-world Chinese medical invoice images (700 training, 100 testing) and provides manually revised JSONL labels, but the **images originate from the Alibaba Tianchi challenge** with separate source distribution and permissions. The Apache-2.0 code license does not on its own authorize downstream use of those original patient documents. https://github.com/Dejavuvvw/MeDocVL
- The publicly indexed Indian hospital-bill datasets previously screened may expose direct patient identifiers, incomplete images, or unclear rights. They remain **excluded from hosted inference** until data governance review.

## Release implication

**Realistic, published hospital statement layouts have now been acquired and locally tested.** Production-grade Phase 1 is still **BLOCKED** because a representative, rights-cleared, independently annotated authentic **Indian patient hospital-invoice** corpus and accepted 95%/99% OCR/financial performance have not been demonstrated. The separate product release gate remains fail-closed; these samples are supplementary engineering evidence only.
