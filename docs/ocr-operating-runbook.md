# ClaimSathi OCR operations and acceptance runbook

This runbook describes the 2026-12-01 source-preserving OCR iteration. It does not authorize sending patient documents to a third party without a lawful processing basis, valid informed consent, and the relevant privacy/security review.

## Processing defaults

The primary route retains the existing Superlinked SIE OCR fallback defaults: PDF docling:ocr and image lightonai/LightOnOCR-2-1B. Poppler-based PDF text-layer extraction is now attempted **by default**; set CLAIMSATHI_NATIVE_PDF_TEXT=0 to explicitly force hosted PDF OCR. Native extraction is not source authentication: the pipeline checks each physical PDF page independently, and if any page lacks sufficient readable text or the entire bill fails completeness checks, the whole PDF falls back to the configured OCR provider. Blank OCR pages remain unresolved review evidence, even when page counts match.

The optional raster PDF candidate retains its competing source output. The primary OCR is no longer automatically replaced merely because a competing OCR candidate happens to reconcile arithmetically. Human confirmation is necessary.

Optional itemized hosted generation is disabled by default. Set all three runtime variables deliberately: SIE_ITEMIZED_EXTRACTION=1; SIE_BILL_STRUCTURED_MODEL=<approved-chat-model>; SIE_ITEMIZED_MAX_ESTIMATED_CREDITS=<positive-integer-per-request-ceiling>. The provider uses the SDK's nonbillable estimate endpoint before dispatch. If a model is not available, price is not estimable, or the estimate exceeds the configured ceiling, no model-origin itemized inference is sent. Nested output uses the documented chatCompletions JSON schema response format, not the incompatible generic extract outputSchema route.

Catalogue presence, schema syntax and nonbillable quotes do not establish model accuracy or source-image validation.

## Consent, storage and source safety

The existing claim lock, explicit processing consent and authenticated purpose-consent boundaries remain in force. The original uploaded source file and hash are immutable. OCR-derived results and their cache live only in the existing claim record and its configured encryption/retention system; there is no global plaintext PHI cache. The cache key binds source SHA-256, MIME, document type, provider, model IDs, configuration and pipeline version. Reprocessing with identical consented source/configuration can reuse an intact source-bound result. A request with force_reprocess=true explicitly bypasses that cache and may incur hosted inference costs.

Page anchors contain source document ID, document SHA-256, OCR page, raw OCR quote and optional provider-supplied physical page/bbox. A physical page number or box is never fabricated. Competing model suggestions, deterministic parsing, claimant corrections and approved workflow facts remain separate.

## Claimant field review

The UI offers description, quantity, unit price, discount, tax and line-amount correction. Original extraction values are retained and reviewed values are actor-attributed with history. A user may revise a decision; prior decisions remain auditable. A known damaged invoice total such as GRANDT0TAL can be separately confirmed or corrected, but a subtotal cannot be treated as a final total. Raw labels/amounts remain unmodified.

All amount comparisons use BigInt integer paise. Missing fields, fractional paise, low quality, unmatched pages, unresolved table records, duplicate/conflicting rows and arithmetic mismatches trigger holds. Arithmetic consistency is not independent clinical accuracy, authentic-source verification, insurance eligibility or an insurer payable estimate.

## Review and error codes

INVALID_OR_ENCRYPTED_PDF and PDF_PAGE_LIMIT abstain before OCR. OCR_PROVIDER_OR_PIPELINE_UNAVAILABLE and STRUCTURED_EXTRACTION_UNAVAILABLE retain the source and existing review. RESCAN_REQUIRED requests a clearer source. ITEMIZED_CREDIT_CAP_REQUIRED and ITEMIZED_CREDIT_CAP_EXCEEDED block extra inference. ITEMIZED_RESPONSE_* errors hold malformed model output. UNRECOGNIZED_HTML_ROW, MERGED_HTML_CELL_REQUIRES_REVIEW and UNRECOGNIZED_MARKDOWN_TABLE_ROW preserve evidence rather than fabricating cells.

LINE_FIELDS_REVIEW_REQUIRED, SOURCE_REVIEW_REQUIRED, DISCREPANCY_HOLD and STATED_TOTAL_REVIEW_REQUIRED block acceptance. RECONCILED_AFTER_CLAIMANT_REVIEW means only that claimant-entered numbers reconcile arithmetically; it is not independent evidence verification or a coverage decision.

## Offline checks and evaluation

Run npm run verify, npm run security:verify, npm run compose:check and npm run browser:acceptance. The package includes the new tests and Docker modules.

The frozen four-case synthetic OCR holdout is read only. npm run eval:ocr-replay writes a create-only work/ocr-upgrade/replay-v2.json and .md; use node scripts/evaluate-ocr-upgrade-replay.js replay-v3 to create a distinct report. This replay does not call SIE. The provisional acceptance gate includes every quality hold in the recall denominator, checks independent source validation separately and must not conflate synthetic regression with production OCR performance.

Before production approval, independently adjudicate a representative de-identified or lawfully consented corpus against source images, agree numerical acceptance gates, verify privacy/security boundaries, qualify OCR failure modes and have the responsible owner approve per-request and overall spend limits. Four synthetic documents are not sufficient for that certification.

## Phase 1 model discovery and budget evidence

Use `npm run eval:ocr-phase1 -- phase1-live-discovery-v3` to produce a create-only, non-overwriting JSON + Markdown report under ignored work/ocr-upgrade. This command verifies the previous frozen hosted synthetic source files and archived metrics, queries authenticated model metadata and `recommend('ocr')`, and obtains **nonbillable** provider quotes for the public Indian CGHS page (PDF and image modalities) and a synthetic Qwen JSON-schema example. It never dispatches `extract` or `chatCompletions`. It requires the official Superlinked gateway and the local SIE key but never writes the key to the reports. Latest completed v2: docs/ocr-phase1-closure-2026-12-01.md and work/ocr-upgrade/phase1-live-discovery-v2.{json,md}.

Do **not** infer actual charges, accuracy or completion from estimates. The one-page public PDF Docling quote was 18,566 conservative credits versus 200 for a rendered page image with LightOnOCR-2-1B and 25 with GLM-OCR; these are different request modalities, not a like-for-like benchmark. Configure and explicitly approve an inference budget before any future paid hosted trials. The Phase 1 independent Indian hospital-invoice evaluation gate remains open.

## Hosted Phase 1 cost-limited trial and model failure handling

The new actual hosted benchmark is `scripts/evaluate-ocr-phase1-hosted.js` (run with `npm run eval:ocr-phase1:hosted -- phase1-hosted-cghs-v2` to create fresh files, **not** to overwrite a prior run). It uses **only public Indian government CGHS pricing images**, records a pre-dispatch quote, strictly enforces the built-in **250 credits/request and 420 credits total reservation ceiling**, then dispatches sequential SIE model OCR requests. Every potential charge is checkpointed *before* the call to the protected JSONL ledger. A billing-unknown failure never auto-retries, and source OCR text remains raw evidence, not a verified bill. The **v1** run returned Docling 25/25, GLM 20/25 and a LightOn provisioning error, with confirmed 211 credits billed and unknown final charge for LightOn. Read docs/ocr-phase1-hosted-benchmark-2026-12-01.md for the exact results and privacy limits.

The correctly licensed/consented, independently annotated genuine Indian hospital-bill corpus is **not present**. See docs/ocr-indian-hospital-bill-corpus-readiness.md. Do not benchmark publicly exposed patient names/identifiers by sending them to a hosted vendor on the assumption that indexing constitutes informed consent.

## Phase 1 release hold / LightOn failure handling

For a LightOn provisioning failure, **do not automatically retry** or silently call another hosted model; the unsuccessful previous response may have an unsettled credit charge. Read-only model metadata is **not proof of serving capacity**. An operator with an explicitly approved inference budget can manually pin `SIE_OCR_IMAGE_MODEL=zai-org/GLM-OCR` as a temporary candidate and must separately validate its accuracy on consented real Indian invoices. **This is not an auto-switch**: the standard OCR provider already respects this variable, and the `test-ocr-phase1-provider-availability.js` tests confirm single-model dispatch and fail-closed low-quality holds. GLM had 80% row accuracy only on a single public CGHS rate page, not a hospital-invoice production benchmark. The private corpus preflight is `npm run eval:ocr-phase1:preflight` (create-only); source and annotation rights details: docs/ocr-indian-hospital-bill-corpus-intake.md.

## Mandatory OCR Phase 1 release gate

Before deploying OCR into a health-insurance claim flow, check `docs/ocr-phase1-production-readiness-2026-12-01.md` and run `npm run eval:ocr-phase1:production-gate -- phase1-production-gate-v2` using a **new version**. This reads existing immutable benchmark, real-invoice corpus preflight, audited public OOPE workbook and hosted provisioning reports; no model inference or patient data export occurs. A `PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING` result is **not a waiver**: do not infer approval from 347+ green engineering tests. The previous actual hosted bill evidence is public CGHS medical tariff **not real patient invoices**; legal de-identification, independent ground-truth annotation, confidence-interval thresholds, production model reliability and explicit qualified sign-off remain required. Do not auto-retry a billing-unknown LightOn provisioning failure.

## Public hospital-document local smoke checks

The source-verified redacted Riverside hospital-format bill and Georgia *illustrative* bill are in local ignored `work/ocr-upgrade/public-bill-documents/`. Run `npm run eval:ocr-phase1:public-samples -- phase1-public-bill-examples-v3` with a **new unused version** to rasterize locally and compute exact amount-token recall from manually transcribed source values using `tesseract`; no hosted inference. This is an **exploratory** format/number control and neither clinical validation nor source-linked itemized extraction acceptance. Refer to docs/ocr-phase1-public-hospital-bills-2026-12-01.md and the release gate `work/ocr-upgrade/phase1-production-gate-v2.json`; production release remains BLOCKED.

## User-supplied hospital screenshots: strictly local diagnostic

Read `docs/ocr-phase1-user-screenshots-2026-12-01.md` before operating on screenshots collected from Scribd/SlideShare. Inputs may show real patient names, addresses, dates, IDs and medical history; keep them **outside the app repo and git-ignored**. The separate user-input GitHub folder now has `.gitignore` excluding `/data/`. Run the create-only local command:

`npm run eval:ocr-phase1:user-screenshots -- "$CLAIMSATHI_BILL_SCREENSHOT_DIR" phase1-local-user-bills-v2 work/ocr-upgrade/phase1-private-screenshot-selected-reference-v1.json`

Supply a private environment variable pointing to the original screenshot directory; keep it out of CI logs. Two local Tesseract settings are compared, and the resulting report contains only image hashes/aggregate metadata and selected one-reader label-match outcomes. **No raw OCR text, source images, addresses, patient identifiers, or hosted inference** are produced by this task. A full source-rights/consent/privacy and independently labeled corpus is mandatory for a production benchmark. The release gate `phase1-production-gate-v3.json` remains **BLOCKED** despite added examples.

## Experimental local native Apple Vision OCR candidate (macOS only)

On the authorized Mac, use `npm run eval:ocr-phase1:build-local-vision` once to compile `scripts/local-vision-ocr.swift` into ignored `work/ocr-upgrade/claimsathi-local-vision-ocr`, then run `npm run eval:ocr-phase1:local-vision -- "$CLAIMSATHI_BILL_SCREENSHOT_DIR" phase1-local-user-vision-v2` with a new version number. It verifies every screenshot's SHA-256 against the original 22-image Tesseract baseline, uses the same frozen private selected-label reference, and writes only non-identifying numeric scores and source hashes. Do **not** log native stdout: Vision returns OCR text that can contain patient identifiers and must remain in process memory. Do **not** upload user screenshots to SIE or commit the original data. This candidate is macOS-only, **not** plugged into the production OCR route. Full comparison and caveats: `docs/ocr-phase1-local-vision-2026-12-01.md`; release status `work/ocr-upgrade/phase1-production-gate-v4.json` remains BLOCKED.

## SIE-first hackathon OCR (current architecture)

The hackathon's primary OCR route is **Superlinked SIE `docling:ocr`**, not Apple Vision. `sie-provider.js` now defaults to Docling for hosted images and PDFs, and hosted **image** OCR performs a catalogue capability check plus a **nonbillable quoted-credit preflight before extraction**. Default image cap: `SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=200`, with code hard maximum 250 credits. A provider error or unknown/over-limit quote **fails closed**; never auto-retry or automatically call another paid model. Model-specific extract options use `{labels:[]}` for Docling and OCR task adapter for GLM. Real patient documents require explicit permission before **any** network transfer, including the estimate request. Note that original PDF Docling input can be dramatically more expensive than raster image input; do not enable unpriced PDF or automatic raster backup dispatches without separately approved budgets. See `docs/ocr-sie-first-hackathon-2026-12-01.md`.

A **real live SIE OCR** call was successfully executed on a **new, originally authored fictional INR bill** containing no patient identifiers: Docling recovered **8/8** exact same-line charge rows and **6/6** financial summaries, took **6,921 ms**, and reported **186.000000 SIE credits billed** for **one** hosted call. Immutable quote-only `work/ocr-upgrade/phase1-sie-hackathon-bill-v1.json`, paid demo `work/ocr-upgrade/phase1-sie-hackathon-bill-v2.json`, with separate audit ledger, prove a working SIE-first workflow. The project does **not** depend on macOS OCR. The original 22 patient-containing screenshots were **never** sent to SIE. This synthetic result does not clear the genuine Indian invoice Phase 1 acceptance gate: `work/ocr-upgrade/phase1-production-gate-v5.json` remains BLOCKED.

## Actual redacted Indian hospital bill table test through SIE (same date)

**The actual user-provided Indian hospital bills have now been tested on hosted Superlinked SIE `docling:ocr`.** Only two specifically visually inspected, metadata-free, patient-identifier-excluding **billing-table crops** of screenshot p04 and p07 were transmitted; **never** send original full patient screenshot images. Provider quoted and reported debiting **186 credits per request, 372 credits total** for two calls (200 per-request / 400 aggregate cap). With the original frozen single-reader *partial* labels, SIE matched **16/26** selected service descriptions with exact amounts on the same OCR line and **7/10** named financial summaries. No Apple Vision or fallback OCR was involved. This is not all-fields accuracy, a licensed real-patient holdout or independent acceptance. Source details, redaction controls and credit audit: `docs/ocr-sie-real-bill-table-test-2026-12-01.md`. Private immutable run `work/ocr-upgrade/phase1-sie-redacted-real-bills-v2.json` and ledger. Production release gate `work/ocr-upgrade/phase1-production-gate-v6.json`: **BLOCKED**. Do not reuse the unredacted inputs or run new hosted requests without a fresh permission, privacy and quote check.

## Phase 1 SIE table-to-JSON and strict settlement reconciliation

The final engineering path runs `docling:ocr` through `processDocument` and produces **source-linked typed INR charge items, separate section subtotals, a charge-subtotal comparison, and a deposit/discount/balance reconciliation** for human review. The modules `ocr-sie-financial.js` and `ocr-sie-reconciliation.js` extend the original parser, not a second remote AI model. They recognize actual Indian-style bill column headers and reject missing amounts or conflicting source statements without inferring zeros. Source-printed charges and reported payments are not insurer approvals. The `bill-review.js` response exposes `sie_financial_summaries`, `sie_section_subtotals`, `sie_charge_reconciliation`, and `sie_settlement_reconciliation` for review. Synthetic offline tests cover nine final-bill rows and 17 sectioned inpatient rows, plus adversarial cases. **No additional SIE credits were charged in this iteration.** Complete contract and reproduction: `docs/ocr-phase1-sie-structured-parser-closure-2026-12-01.md`. Real-bill OCR performance is still the prior SIE 16/26 selected items, 7/10 financial summaries; production release remains blocked pending formal acceptance.

## Production startup and deployment preflight (fail-closed)

**Never deploy the existing `docker-compose.yml` for real patients**: it is explicitly synthetic-only. The new `docker-compose.production.yml` is a disabled **template** for OIDC + HTTPS, with a read-only app image, externally mounted protected keys/certificates, explicit reviewed retention/consent configuration, SIE Docling as the OCR engine, and 200-credit per-image/PDF quote caps. `security-foundation.js` rejects `NODE_ENV=production` with `AUTH_MODE=local-demo` or `CLAIMSATHI_ALLOW_NETWORK_DEMO=true`. Host secrets (OIDC client secret, TLS key, storage and audit keys) must be owned/readable by container `node`, mode 0600, not committed. `SIE_PDF_RASTER_REVIEW=1` on hosted SIE **fails before any OCR call** until separately reviewed and capped. Hosted PDF and image OCR both refuse missing, over-limit, or malformed credit quotes.

`npm run preflight:production -- phase1-production-deployment-preflight-v2 phase1-production-gate-v8` writes a new ignored, no-PHI/no-secret report and intentionally exits code 2 while any requirement is unmet; prior immutable v1 report observed **14 blockers** on the development shell. No SIE inference/deployment is performed. Static production Compose configuration passed with **synthetic dummy variables**, but the Docker/OrbStack daemon was unavailable, so no live image/container verification was possible. Critical release evidence remains **nine blocked production gates**. Details: `docs/ocr-phase1-production-hardening-2026-12-01.md`.

**CI portability:** `npm run test:portable` excludes exactly three archived-evidence replay tests that need ignored `work/` data. The full `npm run verify` must still run on the authorized evidence host. CI runs portable application tests and `npm run security:verify` and must never be described as independent OCR corpus validation.
