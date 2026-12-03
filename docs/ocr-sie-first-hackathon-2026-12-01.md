# ClaimSathi — SIE-first hackathon OCR route (2026-12-01)

**Goal:** Build and demonstrate Superlinked SIE as the OCR foundation. **No Apple Vision or Apple hardware is required by the hosted OCR application pathway.** Apple Vision was used only in a separate optional, Mac-only research benchmark; it is not called by the app's SIE provider.

## Implemented routing

1. Claimant consents and submits an authorized bill, using the application's existing intake and review controls. **Patient identifiers and permission must be reviewed before any hosted upload, including a pricing estimate because the estimate contains the image.** The 22 user-supplied screenshots containing patient identifiers were **not** sent to SIE.
2. For an image, the hosted `createSIEProvider().ocrImage()` now defaults to **`docling:ocr`** (previous default LightOnOCR had a provisioning failure). PDF OCR already defaults to `docling:ocr`. A deliberate `SIE_OCR_IMAGE_MODEL` override can select another available SIE model. Apple Vision is not involved.
3. For hosted images, the adapter checks dimensions locally, then checks **SIE model availability** and obtains an authenticated **nonbillable cost estimate** before any paid extraction. Default estimated-price limit is **200 credits per image**, with a hard maximum configurable limit of **250**. Invalid, missing, or over-cap quotes refuse dispatch. For Docling's image model, the actual extract options are `{labels:[]}`; models such as GLM use their appropriate OCR task settings.
4. **Exactly one hosted extract dispatch** is made per image. No automatic LightOn fallback, no retry after provisioning errors, and no hidden second request. Returned outputs retain the selected model, estimated cost, elapsed time, SIE request ID/usage if provided, and `requires_source_review=true`. A failed dispatched call's final billing remains unknown until reconciled with the provider.
5. OCR text is treated as **unverified**. ClaimSathi's existing conservative item parser, source provenance handling, human corrections and financial reconciliation handle claim-review suggestions; OCR output is never, by itself, a verified insurance payment instruction.

## Actual hosted SIE test completed

A project-authored **original fictional INR hospital-bill PNG** was generated locally using `scripts/make-original-sie-hackathon-bill.py`. All hospital names, item amounts and case IDs are invented for this software diagnostic; there are **zero real patient records**. The generated input is pinned by SHA-256 `2d053808b644ea7a2dba3cccae0fdcb18dbc527f68b4af31f068a484b67bcb85` and resides under the ignored `work/ocr-upgrade/sie-hackathon-original-synthetic/` directory. Its expected eight item rows and six billing summary values are authored in a separate ignored local reference JSON.

The SIE SDK model catalogue and quote endpoints were called first without inference. `docling:ocr` was listed as available for images, and the exact quote was **186.000000 SIE credits**, less than the script's hard **200.000000-credit** cap. A single authorized hosted test call was then executed using `scripts/evaluate-sie-hackathon-bill.js phase1-sie-hackathon-bill-v2 --execute`:

| Observation | Measured outcome |
|---|---:|
| SIE OCR model | `docling:ocr` |
| Paid hosted inference dispatch count | **1** |
| Estimated reservation | **186.000000 credits** |
| SDK-reported debit | **186.000000 credits** |
| OCR elapsed wall time | **6,921 ms** |
| Fictional item descriptions + exact amount on corresponding OCR line | **8 / 8** |
| Fictional labeled financial summary amounts | **6 / 6** |
| Real patient screenshots, clinical records or private images exported | **0** |
| Apple Vision, local Apple-native OCR, or paid backup OCR requests | **0** |

The same-line scorer checks that the exact expected amount is present beside the expected service description. It does not claim complete structured invoice quantity/tax/discount correctness, OCR confidence bounds, independent annotation, statistical reliability, or real-world production F1. The raw OCR document is not committed. Results and pre-dispatch/post-dispatch credit ledger are immutable, protected files:

- `work/ocr-upgrade/phase1-sie-hackathon-bill-v1.{json,md,ledger.jsonl}`: **quote-only**; zero inference.
- `work/ocr-upgrade/phase1-sie-hackathon-bill-v2.{json,md,ledger.jsonl}`: **one live hosted Docling inference**, result and provider-reported billing.

## Reproducible commands

```bash
# The user must configure server-side SIE_API_KEY and SIE_BASE_URL.
# Generate original fictional image and independent expected-value file once.
npm run eval:ocr-phase1:sie-original-fixture

# Default: authenticated model catalogue + nonbillable credit estimate only.
npm run eval:ocr-phase1:sie-hackathon -- phase1-sie-hackathon-bill-v3

# Explicit paid demo (one request at or below 200 quoted credits).
# Never reuse a version name or repeat an unsettled failed dispatch.
npm run eval:ocr-phase1:sie-hackathon -- phase1-sie-hackathon-bill-v4 --execute

# Normal hosted application settings:
SIE_BASE_URL=https://api.superlinked.com
SIE_OCR_IMAGE_MODEL=docling:ocr
SIE_OCR_PDF_MODEL=docling:ocr
SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=200
```

The demo's generated fixture and credit report files are create-only. Do **not** commit SIE credentials, patient bills, raw OCR output, or private references. Previously created v1/v2 report files are immutable; version v3/v4 above are examples for a future **explicitly authorized** run, not commands to be invoked automatically.

## Scope of validation and current blocker

The SIE-first path has been demonstrated on an **original synthetic Indian-style bill** and previously on a public Indian government tariff page (**Docling 25/25** exact tariff rows). These results establish a functional SIE hosted OCR implementation but **not** genuine Indian hospital invoice production accuracy.

The 22 user-provided screenshot pages must remain local until processing rights, privacy review and de-identification are independently approved. They span overlapping hospital encounters and have only six pages with **single-reader, partially transcribed** labels. No SIE hosted benchmark of those identifiable screenshots was performed. The final release gate still requires representative legally usable genuine itemized bills, independent row/field annotation, 95% item-level and 99% financial acceptance, actual deployed-model reliability, privacy/vendor approval and qualified reviewer signoff. The earlier failed LightOn call's final debit is still unknown. **Do not claim Phase 1 production-approved based on this synthetic demo.**

## Real hospital-bill SIE test completed after the fictional demo

On the same date, two patient-identifier-free **itemized billing-table crops** from the user-provided Indian hospital screenshots were submitted to live SIE Docling. **Both hosted requests succeeded**, with **372 SIE credits** provider-reported as charged in total (186 each). The previously transcribed, single-reader selected rows produced **16/26 exact same-line description/amount matches** and **7/10 named monetary summary matches**. Source images' full patient-identifying headers were excluded and no original full screenshots were transmitted. This is genuine-bill *cropped-layout* testing rather than independent full-invoice production acceptance. Detailed results: `docs/ocr-sie-real-bill-table-test-2026-12-01.md`. Gate: `work/ocr-upgrade/phase1-production-gate-v6.json` **BLOCKED** due missing independent adjudication, rights clearance and achieved deployment accuracy.
