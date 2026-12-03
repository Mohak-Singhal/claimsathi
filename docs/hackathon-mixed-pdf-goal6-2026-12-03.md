# ClaimSathi Goal 6: Mixed-PDF OCR Reliability

Date: 2026-12-03

## Result

Implemented page-aware PDF routing in ClaimSathi. Each PDF page now uses its own extraction path: readable text-layer pages are retained as native text; pages without a readable text layer are rasterized and sent only through the explicitly pinned `zai-org/GLM-OCR` page path. The provider requires the existing explicit operator authorization and budget gate, checks model availability, and quotes every targeted page before dispatching any page, enforcing both a per-page limit and an aggregate credit cap. It does not fall back to `docling:ocr`.

When offline, when GLM-OCR or an aggregate cap is not configured, or when a page fails, ClaimSathi preserves the original PDF hash and page mapping, records available page candidates, sets a review hold, and excludes held extraction from downstream workflow evaluation. Conflicting weak text-layer and image OCR readings remain separate; the disputed page text is withheld from financial parsing. Successful outputs still require source review.

## Root cause

The old PDF path accepted native text only when every page passed document-wide readability and invoice-total checks. A single blank or image-only page made native extraction return `null`, after which `extractDocument()` sent the whole PDF to `ocrPdf()`. This lost page-specific native provenance and could use the provider's PDF default model. The pipeline had no page-level reconciliation or preservation path for a weak text-layer candidate that disagreed with OCR.

## Changes

- `ocr-pipeline.js`: split page extraction and readability checks; retain each physical page; route only unreadable pages to targeted OCR; return held partial evidence on missing capability, offline processing, incomplete output, or conflicting candidates.
- `hosted-pdf-raster-primary.js`: support explicitly targeted physical pages, quote all target pages before inference, preserve raster receipts, and retain completed page outputs if a later dispatch fails.
- `sie-provider.js`: add aggregate-quoted page OCR pinned to `zai-org/GLM-OCR`; require an explicit aggregate cap; do not inherit the Docling image default.
- `document-intelligence.js`: retain source hash, page model, quote/usage references, raster hash and geometry, candidate text, and conflict status in page records.
- `claim-routes.js`: persist incomplete page evidence as a review attempt and exclude held documents from downstream financial workflow inputs. Clear a previous page quality hold after a successful rerun.
- `test-ocr-pipeline.js`, `test-hosted-pdf-raster-primary.js`: add mixed-page, offline, missing-model, conflicting-text-layer, targeted-page, aggregate-quote, and partial-batch preservation coverage.
- `.unlazy/goal6/GATES.md`: record the scoped Goal 6 acceptance gates and evidence.

## Verification

All commands below ran with `CLAIMSATHI_OFFLINE=1` and SIE credential variables unset. No live inference or billing request was made.

- Focused PDF/OCR and safety tests: **27 passed, 0 failed** across `test-ocr-pipeline.js`, `test-hosted-pdf-raster-primary.js`, `test-native-pdf-offline-workflow.js`, and `test-hackathon-offline-mode.js`.
- `npm run verify`: **769 passed, 0 failed, 3 skipped**; syntax checks, lint, full test suite, deliverable validation, insurance-intelligence evaluation, synthetic intake, and prospective evidence verification completed.
- Insurance intelligence: 229 assertions across 38 scenarios; SIE not run.
- `npm run security:verify`: **62 passed, 0 failed**.
- `npm run hackathon:judge:preflight`: **9/9 checks passed**, local package only.
- `npm run hackathon:judge:static:browser`: **5 cases, 6 checkpoints, 390px layout passed; 0 API, offsite, or hosted SIE requests**.
- Existing Case 4/5 route tests passed: possible duplicate remains held; partial settlement retains ₹64,000 billed, ₹58,000 settled, and exactly 600,000 paise unexplained. No payable decision is emitted, and recipient drafts remain guarded.

## Evidence boundaries and remaining work

- The mixed-page route is verified with deterministic provider stubs. No fresh hosted GLM-OCR validation was run. A future live exercise still requires the existing explicit operator authorization, valid consent, an available GLM-OCR image model, and a bounded aggregate cap.
- The judge package continues to label stored inference as historical and local PDF processing as offline replay. The historical live result remains **40/48**; this implementation does not update that measurement.
- Confirmed usage remains a **345-credit subtotal**, not a completed reconciliation. Guard charges and any unsettled receipts remain unknown without read-only billing evidence. This work made no inference request to reconcile them.
- Synthetic and mock-provider results establish routing, provenance, and safety behavior, not real-world OCR accuracy. Native text and OCR values still require visual source review; arithmetic agreement does not establish recognition correctness.
