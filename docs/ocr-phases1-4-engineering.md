# ClaimSathi OCR Phases 1–4 — Engineering evidence report

**Report date:** 2026-12-01
**Branch:** `claimsathi/insurance-intelligence`
**Starting revision:** `bcf5936f5891` (working tree already dirty; no Git reset, commit, rebase or forced checkout)
**Node / SIE SDK:** Node 26.13.0 / `@superlinked/sie-sdk` 0.11.3
**Engineering status: PARTIAL. OCR numerical-accuracy gate: NOT MET. Independent production validation: NOT RUN.**

This report separates (1) working offline software, (2) historical hosted OCR, (3) unrun new hosted inference, and (4) independent source-image validation. No real patient documents were used.

## A. Implementation summary

1. Existing route flow was `public/app.js -> POST /api/claims/:id/sie-analyze -> sie-provider.js -> summary extraction -> bill-review.js -> public/app.js`. Separately, `document-intelligence.js` exposed `extractDocument` and `parseBillText` for synthetic evaluation, with less layout preservation. Existing route guards, consent, OIDC purpose consent, locked claims, storage and human approval remain in the server.
2. The route now calls a common `ocr-pipeline.js` for valid PDFs and PNG/JPEG images; native PDF text is an **explicit feature flag** `CLAIMSATHI_NATIVE_PDF_TEXT=1` in the server, so the pre-existing SIE demonstration retains the hosted OCR path by default. Direct `processDocument` defaults to native text probing when Poppler is installed. Image WebP upload is supported elsewhere in the app but is currently an explicit OCR review-required unsupported format.
3. `ocr-layout.js` reads original Markdown, HTML tables, row structure, multi-row physical OCR lines, bullet ITEM records and page ordinals; each extracted row retains source document ID and hash, OCR page and raw OCR quote. Unknown physical page or bounding box remains null.
4. `ocr-normalization.js` applies narrow, named invoice-label aliases without touching amounts or other identifiers.
5. `ocr-verification.js` provides strictly parsed integer-paise amounts and quantity-in-thousandths, line arithmetic and total discrepancies, unresolved/duplicate rows, review-required statuses. Arithmetic consistency **never** claims source truth.
6. `ocr-pipeline.js` provides versioned `schema_version: 2.0` bill JSON with original OCR page Markdown, typed fields, model suggestions separated from deterministic parsing, evidence, field/source validation and no auto-confirmed amounts.
7. The official `SIEClient.extract` is retained for OCR and summary extraction. Optional itemized SIE model proposals require **both** `SIE_ITEMIZED_EXTRACTION=1` and an explicitly selected `SIE_BILL_STRUCTURED_MODEL`; nested schema response support was tested only via a stub and is **not hosted-validated**. Model suggestions cannot override parsed monetary values.
8. Existing `bill-review.js` now exposes per-field statuses and alias suggestions, and `public/app.js` displays unresolved amounts, raw source quotes, arithmetic/source distinctions and correction controls. Reprocessing stores old extraction and review snapshots and preserves active claimant corrections.

**Incomplete:** full itemized hosted schema support, systematic digital-PDF text order/completeness analysis, production-quality coordinates, explicit extraction-result cache keyed by source/model/schema, complex multi-page table continuation reconciliation, all hospital tax and rounding conventions, and independent OCR quality/source verification.

## B. Exact files modified or created

| File | Change |
| --- | --- |
| `ocr-pipeline.js` (new) | Shared validated processing, source page preservation, optional native PDF text routing, schema-v2 typed JSON |
| `ocr-layout.js` (new) | Markdown and safe HTML table layout, ITEM row segmentation, original OCR anchors |
| `ocr-normalization.js` (new) | Constrained aliases for known invoice labels |
| `ocr-verification.js` (new) | Exact paise and quantity arithmetic, discrepancies, source status and abstention |
| `document-intelligence.js` | Preserve OCR Markdown, physical-page-unavailable marker and existing parser compatibility |
| `sie-provider.js` | Preserve Markdown and optional isolated SIE itemized extraction method |
| `server.js` | Consent-bound pipeline integration, safe error/attempt recording, versioned extraction proposal, history preservation |
| `bill-review.js` | Typed layout item review, per-field verification, source status, claimant correction protection |
| `public/app.js` | Safe UI rendering of alias candidates, field checks, source and page warnings |
| `Dockerfile` | Package all newly required runtime modules |
| `package.json` | Include new tests and source files in offline check/test commands |
| `test-ocr-pipeline.js` (new) | Source-linked pipeline, native text, no model-money override, corrupt PDF, claimant correction and SDK stub |
| `test-ocr-layout.js` (new) | Markdown, HTML, page continuation, escaped pipes, malicious markup, rows |
| `test-ocr-normalization.js` (new) | Alias restriction and unchanged original values |
| `test-ocr-verification.js` (new) | Paise, arithmetic, duplicates, omissions, uncertainty and no automatic repair |
| `scripts/evaluate-ocr-upgrade-replay.js` (new) | Frozen historical hosted OCR text offline replay through A/B/C parser variants |
| `docs/ocr-phases1-4-engineering.md` (new) | This evidence-based engineering report |

Pre-existing dirty files have unrelated modifications that were not reverted. Historical evaluation fixtures, labels and records were not overwritten. No Git commit was created.

## C. Hosted SIE model and operation audit

SIE endpoint configured: `https://api.superlinked.com`. Authenticated **GET** `/v1/models` returned 54 IDs; the six IDs below were present. The lightweight catalogue returned only `id, object, created, owned_by`, so **catalogue presence does not establish callable serverless capability, input modality, Indian-language recognition, schema support, price, timeout, per-document latency or table accuracy**.

| Model | Catalogue ID listed? | Use in this upgrade |
| --- | --- | --- |
| `docling:ocr` | Yes | Existing PDF OCR default, tests via stubs; no new hosted inference |
| `lightonai/LightOnOCR-2-1B` | Yes | Existing image OCR default, tests via stubs; no new hosted inference |
| `zai-org/GLM-OCR` | Yes | Historical optional raster review candidate; no new inference |
| `lightonai/LightOnOCR-3-4B` | Yes | Discovery only; actual document modality/performance not verified |
| `Qwen/Qwen3.5-4B` | Yes | Discovery only; structured extraction compatibility not verified |
| `fastino/gliner2-base-v1` | Yes | Existing summary extraction default; nested item-array support not proven |

Official installed JS SDK method `client.extract(model, item, {outputSchema})` was inspected; no invented SDK methods are used. `sie-provider.extractItemizedBill` uses that documented method, but without invoking an unapproved hosted inference. Hosted credit debits for **new** OCR experiments: none (no hosted OCR experiment conducted). Actual model credit cost and elapsed inference latency for this candidate remain **NOT RUN**.

## D. Baseline and before/after evaluation

### Historical independently unvalidated hosted synthetic holdout

Unmodified archived report: `work/phase5a/final-unseen-v6.json`
Frozen labels: `work/phase5a/holdout-v6/manifest.json`
Manifest SHA-256: `f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef`.
Original hosted models: PDF `docling:ocr`; image `lightonai/LightOnOCR-2-1B`; optional PDF-page raster `zai-org/GLM-OCR`.

| Measurement | Historical hosted baseline |
| --- | ---: |
| Documents / expected exact bill rows | 4 / 8 |
| Hosted responses / quality holds / extraction errors | 3 / 1 / 0 |
| Correct description rows (TP/FP/FN) | 6 / 0 / 2 |
| Exact row precision / recall / F1 | 100% / 75% / 85.7% |
| Per-field exact precision / recall / F1 (all six fields) | 100% / 75% / 85.7% |
| Correct row counts / item sums / stated totals / reconciliation status | 3/4 each |
| Review-required documents | 4/4 |
| Legacy reported source-provenance structure valid | Yes (not independent image validation) |

The low-resolution 260-pixel case yielded an explicit rescan hold and zero rows. Historical aggregate must include this case, not exclude it from recall.

### Newly executed **offline parser replay** on the same archived OCR text

New create-only report: `work/ocr-upgrade/replay-v1.json`. It verifies SHA-256 for the frozen source files and original archived OCR evidence and replays original text. It **does not** send documents to SIE or measure the new hosted model. B = layout reconstruction only; C = the layout parser plus constrained normalization and exact deterministic verification (model item-array extraction **not run**).

| Metric | A: existing parser | B: layout parser | C: normalized & verified parser |
| --- | ---: | ---: | ---: |
| Row TP/FP/FN | 6/0/2 | 6/0/2 | 6/0/2 |
| Precision / recall / F1 | 100/75/85.7% | 100/75/85.7% | 100/75/85.7% |
| Exact item sums | 3/4 | 3/4 | 3/4 |
| Exact stated totals | 3/4 | 3/4 | 3/4 |
| OCR source quotes/ID anchors valid | Recorded for archived rows | Yes | Yes |
| Documents held / abstained | 4/4 | 4/4 | 4/4 |

**No improvement on this specific frozen 4-case holdout.** The degraded document contains no usable archived OCR text; layout code cannot reconstruct missing image content. The new HTML/Markdown feature tests establish deterministic offline parser coverage, not improvements to model recognition. This is synthetic engineering data, not a production estimate; no independently validated hospital bill performance.

Failure attribution: degraded source quality and missing OCR content account for two unrecovered rows; previously documented character substitution `GRANDT0TAL`, HTML-table flattening and joined ITEM lines are parsing/normalization targets but must be attributed on a per-source basis. Do not classify a correctly recognized HTML table as a model error. No independent real bill source-image review was performed.

## E. Test evidence

Before modifications: 40/40 focused OCR and review tests passed (`/tmp/claimsathi-ocr-phase1-baseline.log`). After implementation: focused OCR/review 60/60 passed (`/tmp/claimsathi-ocr-focus-after-v2.log`); subsequent targeted review/native tests passed (see `/tmp/claimsathi-native-test.log` and `/tmp/claimsathi-ocr-missing-amount-fix-v2.log`). `npm run check` completed successfully. A first full regression failed due to the Dockerfile missing new modules, which was corrected; a subsequent full run passed 281/281 (`/tmp/claimsathi-ocr-npmtest-v2.log`).

Final `npm run verify`: 283 tests passed, 0 failed, plus the existing deliverable verifier and 229 insurance-intelligence assertions across 38 scenarios (`/tmp/claimsathi-ocr-verify-v2.log`). `npm run security:verify`: 47 passed, 0 failed (`/tmp/claimsathi-ocr-security.log`). `npm run browser:acceptance`: PASS (real Chrome, five-case guided demo, 4 local files, reload persistence, approval lock) (`/tmp/claimsathi-ocr-browser.log`). `npm run compose:check`: PASS (`/tmp/claimsathi-ocr-compose.log`).

Initial failed test runs are preserved separately as evidence and are not represented as passing. The browser/Compose checks validate local behavior/configuration, **not** a deployed production environment or new hosted OCR model.

## F. Security and integrity

- The existing route requires positive explicit processing consent, OIDC purpose consent where active, and prohibits changes to approved claims.
- Every original uploaded document stays in existing encrypted/permission-controlled storage. OCR processing receives validated source bytes with exact input SHA-256.
- Source references retain raw OCR quotes, explicit OCR page ordinals and null physical page/coordinates where unverified; the browser escapes untrusted text/HTML.
- OCR model suggestions are unverified, separate from exact financial parsing; neither OCR consistency nor model JSON confirms clinical or financial truth. Unknown amounts remain null. Paise uses `BigInt`, no float-based financial reconciliation, no guessed totals.
- OCR/model outages return review-required with machine-readable error code and do not overwrite an existing successful extraction or claimant review.
- Reruns preserve prior extraction and review snapshots. Existing attributed claimant corrections remain active when reprocessing produces different OCR text; no silent promotion or erasure.
- Optional hosted nested extraction is disabled by default; the catalogue query itself sends no patient/source content and consumed no inference credits.

## G. Remaining OCR limitations

- No new hosted A/B/C model comparison, nested schema validation, real-source-language test, independent source-image field verification or production acceptance benchmark.
- Only a four-document synthetic historic holdout, including a low-resolution rescan hold; insufficient sample size to estimate true performance.
- Text-only native PDF routing requires Poppler and is opt-in in the server to protect the historical hosted demonstration. Usable-text heuristics do not prove reading-order completeness.
- OCR physical page mapping, bounding boxes, numeric confidence calibration and image highlighting unavailable where not supplied by the model.
- HTML reconstruction is conservative; incomplete row/column mappings abstain; complex merged cells, rotated table reconstruction, multi-table/footer semantics, tax subtotals and nonstandard units require more coverage.
- Separate structured extraction model suggestions are not yet reconciled at field level against image evidence; downstream summary extraction retains its legacy 30,000-character text slice, now flagged explicitly, while v2 page JSON preserves full OCR text.
- No cross-request content-addressed derived-extraction cache keyed to every OCR model/configuration version; only within-run reuse and extraction history exist.
- Browser test and build checks passed, but a complete independent deployment/security/tenant penetration review is not claimed.

## H. Recommended Phase 5 follow-up

Prioritize targeted **source-verified second-pass OCR** for blank, missing-row, rotated, and low-resolution cases (rescan holds should remain held until source is usable). Compare the same frozen synthetic source pages using approved `docling:ocr`, `lightonai/LightOnOCR-2-1B`, `zai-org/GLM-OCR` and other actually supported models, with pinned output contract, explicit credit cap, untouched labels and independent source-image review. Retain both competing outputs, page/row links, raw differences and human approval; never choose candidate amounts solely because totals reconcile. Layout/HTML/alias issues resolved in deterministic parser tests should **not** waste second-pass model credits. Expand synthetic coverage, then obtain consented independent de-identified production validation using a properly governed evaluation protocol.

## I. Final engineering status

**PARTIAL:** Phases 1–4 have a substantial integrated and verified offline implementation, with preserved legacy demonstration and security tests. However, strict acceptance needs a proven hosted nested-schema item extractor, stronger format/completeness coverage, source evidence calibration, and new model-backed benchmark.

**OCR numerical-accuracy acceptance: NOT MET.** Full-population archived holdout recall was 75%, below the provisional 95% precision/recall/F1 goal; financial totals correct for 3/4, not 99%+.

**Independent production-validation acceptance: NOT RUN.** No clinical production accuracy, source image correctness or 100% source-provenance validation is claimed.

**No new SIE inference charges**, no real patient data, no commits, no frozen historical evaluation overwrites.

## J. Follow-up implementation and verification amendment — 2026-12-01

This section supersedes older implementation-level limitations in sections A–I where noted. Earlier historical measurements and frozen evaluation records have not been edited.

### Functionality added after the initial engineering report

- Source-grounded itemized-model schema is now implemented in ocr-structured.js. The prior generic extract outputSchema with a nested object/array was incompatible with the tested hosted extraction model: a synthetic-only hosted request returned INVALID_INPUT in 1,430 ms. The revised implementation uses the documented SIE chatCompletions structured JSON response contract, with local strict shape validation, source-quote checks, completeness/finish-reason checks, and an unverified-suggestion-only output. There was no accepted new hosted itemized inference to establish model accuracy.
- The hosted Qwen/Qwen3.5-4B structured-chat candidate was routed through the documented nonbillable estimate API. Its conservative reservation ceiling for a small synthetic example was **309 credits**, so no structured-chat inference was dispatched. Runtime itemization requires explicit opt-in, a pinned chat-capable model and a positive per-request estimated-credit ceiling. No real patient data was used for discovery.
- The bill reviewer now accepts separate claimant corrections to description, quantity, unit price, discount, tax and reported line amount; validates the complete decision batch before mutation; calculates reviewed line arithmetic using integer paise and quantity-thousandths; and retains immutable extraction, actor attribution and revision histories. It also supports attributed claimant review of source-linked OCR-damaged final-total labels, without allowing subtotals to masquerade as final totals.
- OCR source processing now preserves provider-supplied page Markdown and optional source page/coordinate metadata, and only copies line bbox when an OCR block is an exact row-text match. Ambiguous HTML merged cells and broken Markdown table rows are carried as unresolved review evidence, not silently dropped.
- Previously competing PDF raster OCR could replace primary text based on item count and arithmetic reconciliation. It now always keeps primary text selected and identifies any more complete raster output strictly as a candidate requiring human review.
- New secure source/configuration-bound reuse logic in ocr-cache.js prevents redundant successful bill OCR inference on a repeated consented request with unchanged source bytes. Force reprocessing remains explicitly available and does not erase earlier claimant decisions.
- The claimant interface exposes six fields, normalized-total review, physical-page uncertainty, source quotes/boxes, model suggestions, reviewed line arithmetic, and correction revision actions.
- Versioned create-only evaluation replay-v2.json and replay-v2.md under ignored work/ocr-upgrade report A/B/C parser comparisons and a formal, explicitly provisional gate from ocr-acceptance.js. The runbook is docs/ocr-operating-runbook.md.

### Latest synthetic accuracy and release disposition

The frozen four-source synthetic holdout remains the **same**: 8 expected rows, 6 recovered; precision 100%, recall 75%, F1 85.7%; exact source totals and item sums 3/4. Replaying the updated deterministic parser changes neither missing-model-output rows nor the full-denominator metrics. Source quotes are OCR text evidence, not independently authenticated source-image annotations.

Thus the provisional >=95% item recall/F1 and >=99% exact-financial thresholds **remain NOT MET**. New hosted itemized-model evaluation and independent production-representative annotations remain **NOT RUN**. These are external evidence and release gates, not facts that can be made true by more unit tests. No approval, insurer submission, coverage judgment or payable estimate has been generated.

### Verification notes

The revised test suites include arithmetic discrepancy holds, claimant six-field review, separate total confirmation, invalid correction atomicity, price-cap block, malicious/untrusted table abstention, provenance boxes, source-hash cache invalidation and HTTP-level review integration. Subsequent full npm verification and browser/security results must be recorded using their actual logs; earlier testing figures in section E remain historical. One synthetic hosted schema probe returned an error rather than a model extraction; the separate quote request did not dispatch inference. No private credential value was printed or stored.

All source changes are uncommitted on claimsathi/insurance-intelligence; pre-existing dirty files and frozen evaluation archives remain untouched.

## K. Final verification record for this follow-up

The 2026-12-01 full verification after the new OCR tests passed **303/303 tests (zero failures)** with the existing deliverable verifier passing and 229 insurance-intelligence assertions across 38 registered scenarios passing. Evidence log: /tmp/claimsathi-ocr-phases1-4-verify-final2.log. Security verification passed **47/47** tests: /tmp/claimsathi-ocr-phases1-4-security.log. Real Chrome browser acceptance passed the five-case synthetic demonstration, explicit approval, four local downloads, reload persistence and edit locks: /tmp/claimsathi-ocr-phases1-4-browser.log. Compose configuration verification passed: /tmp/claimsathi-ocr-phases1-4-compose-final.log.

The upgraded versioned archived-text replay report is work/ocr-upgrade/replay-v2.json and replay-v2.md. The frozen manifest SHA-256 remains f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef. Original historical outputs and frozen labels were not overwritten.

**Engineering integration and offline regression: PASS.** **Provisional OCR numerical quality: NOT MET (75% line recall, exact totals only 3/4).** **New hosted chat extraction with representative documents: NOT RUN (one nonbillable quote ceiling 309 credits; no chat inference dispatched).** **Independent production validation: NOT RUN.** The repository has no independent annotation or production source-image approval that would justify converting these open gates into PASS.

Changes are uncommitted; no force reset, rebase, checkout, insurer submission or real-patient OCR request was performed.

After a final small UI and audit-event amendment, npm run check completed successfully and the dedicated review, source, security UI, and OCR suites passed **40/40 tests with zero failures**. The late-check evidence is /tmp/claimsathi-ocr-phases1-4-check-final.log and /tmp/claimsathi-ocr-phases1-4-after-ui-fix.log; git diff --check passed. No previous benchmark was edited or recalculated from changed labels.

## L. Genuine Indian-source offline evaluation — 2026-12-01

See docs/ocr-real-india-validation.md for the independently sourced but **not independently adjudicated** Indian-context benchmark.

- IndicDLP public CC BY 4.0 sample: 60 real-world Indian document text-block images, 10 each English/Hindi/Kannada/Tamil/Telugu/Marathi. Local Tesseract (not SIE) weighted CER 7.08% and WER 28.87%; 12/60 whole text blocks exact; 60/60 uploaded-source hashes validated, zero local processing failures and all 60 review-required. These are generic Indian document blocks, **not hospital invoices**. Reports: ignored work/ocr-upgrade/indicdlp-real-v1.json, new evaluation script scripts/evaluate-indian-real-ocr.js.
- Real official 2025 Government of India CGHS tariff PDF (331 pages; scored original page 8): 25 visually transcribed medical procedure rows and 75 published INR rate cells. Local Tesseract complete row matches PSM3 13/25, PSM6 1/25, PSM11 0/25; native PDF text 25/25. This is a government medical price schedule, **not a patient bill** and **not a coverage or payable estimate**. Source SHA 85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf; ignored report work/ocr-upgrade/cghs-real-rates-v1.json; new evaluation script scripts/evaluate-indian-cghs-rates.js.
- These results explicitly identify layout-sensitive OCR weaknesses and highlight the value of source-verified PDF text. No patient documents or identifiable medical bills were used; no new hosted OCR inference was dispatched. The earlier four-case frozen held-out hosted synthetic benchmark is untouched and its 75% line recall remains the only directly applicable hospital-bill line-item rate. The 95% line and 99% financial release thresholds remain NOT MET/NOT PROVEN on genuine hospital bills.
- A genuine, lawfully consented, independently annotated Indian hospital-bill corpus (hospital-wide formats, INR, GST, bills with and without discounts, 1–8 pages, Hindi/regional forms, image quality variants) is still required before OCR production acceptance. The publicly available, expert-labeled EkaCare clinical documents are gated and contain lab reports/prescriptions rather than itemized bills.

Added test-indian-real-ocr-evaluation.js for Unicode edit distance, full-population quality-failure denominators, manually transcribed government rate oracle, changed and duplicated rate-row rejection; included in package test scripts.

## M. Remediation closure record (2026-12-01)

The follow-up repair pass is documented in **docs/ocr-fixes-2026-12-01.md**. This dated section supersedes earlier descriptions of the native PDF route being opt-in: server.js now attempts complete native PDF text on consented OCR requests by default and uses CLAIMSATHI_NATIVE_PDF_TEXT=0 for an explicit hosted-only opt-out. Native completeness checks are page-wise; empty OCR pages are retained as unresolved evidence.

The official public Indian CGHS tariff PDF page8 baseline Tesseract flat-text PSM3 was 13/25 complete 3-price rate rows. Geometry-aware OCR word-row reconstruction found 25/25 actual printed 3-amount groups; service-code tokens remained exact 19/25 with six narrow O/0 code aliases requiring source-image review. Native PDF processing through the full pipeline recovered 25/25 tariff price rows with zero hosted inference. These are genuine *published government medical tariffs*, **not genuine hospital invoices**. Results are create-only work/ocr-upgrade/cghs-spatial-real-v2.json and work/ocr-upgrade/cghs-native-pipeline-real-v3.json. The previous frozen synthetic OCR holdout remains 75% recall and 3/4 exact totals.

Other corrected issues: stale claimant corrections on changed OCR no longer remain active; claimant manual source-referenced missing rows never count as authenticated OCR or source-verified financial entries; saved manual line reconfirmation retains prior numeric values/history; spatial model block candidates are segregated from deterministic financial items; regional-script digits use exact integer-paise parsing with compulsory source-review warnings; no changed numeric OCR characters are silently repaired. A fixed IndicDLP development/heldout PSM comparison did not improve generalization (heldout WER 32.69% PSM6 baseline vs 35.54% adaptive selection), so the inferior strategy was not deployed. Result is work/ocr-upgrade/indicdlp-modes-real-v2.json.

Code-level functionality passes reproducible regression tests, including source-hash invariants and review holds. **Genuine itemized Indian hospital-bill numerical acceptance remains OPEN** until a properly authorized, independent labeled source-image corpus and approved hosted-model spending are available. No source document authenticity, payable amount, insurer coverage or production OCR accuracy is certified by the CGHS tariff or IndicDLP generic document tests.

## N. OCR Phase 1 engineering closure — 2026-12-01

Source-verified Phase 1 baseline and a fresh authenticated, nonbillable SIE discovery run are complete; see **docs/ocr-phase1-closure-2026-12-01.md**. The new script scripts/evaluate-ocr-phase1.js verifies the untouched four-case frozen holdout manifest and individual source hashes, recomputes 6 TP/0 FP/2 FN (75% recall) and 3/4 exact totals, inspects live model metadata (including six reported revisions, modality and JSON-schema grammar), records the provider's `ranked` OCR recommendation, and obtains model-specific dispatch-free route quotations. The create-only final results are work/ocr-upgrade/phase1-live-discovery-v2.json and .md. No private patient content or paid model inference was sent; only a public Indian government tariff page and synthetic text were used to obtain nonbillable quotes. `npm run eval:ocr-phase1 -- phase1-live-discovery-v3` generates a separate report rather than overwriting the frozen evidence. The new test-ocr-phase1-discovery.js is included in the package check/test scripts.

**Engineering Phase 1 baseline/discovery: COMPLETE.** **New hosted model accuracy tests, original source-image adjudication and real Indian hospital-bill numeric acceptance: NOT COMPLETE/NOT VALIDATED.** General OCR benchmark ranking and route-cost estimates must not be treated as production accuracy. The exceptionally high one-page Docling PDF quote is an operational spend risk; release needs explicit OCR cost limits, model selection approval and verified representative real-bill results.

## O. Actual hosted OCR model comparison (supersedes prior 'unrun' model note)

On 2026-12-01, the team executed **three** capped Superlinked OCR extraction requests on the **same 180-DPI raster of authentic, public Indian CGHS 2025 rate-list page 8**. The pinned source SHA-256 is 85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf, image SHA-256 104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5. Against 25 one-author transcribed codes and 75 published monetary rate cells: **docling:ocr 25/25 rate triples, 75/75 rate cells (15,016 ms, 186 credits debited); zai-org/GLM-OCR 20/25, 60/75 (3,734 ms, 25 credits debited); lightonai/LightOnOCR-2-1B ProvisioningError (20,386 ms), no valid model quality score and no charge metadata.** Total reservation ceiling 411 credits with a programmed hard cap of 420, while confirmed debits total 211 and one call's bill remains unknown. No automatic retry of the failed paid call. Local PSM3 Tesseract on the identical PNG scored 11/25; native PDF text scored 25/25 on the original born-digital PDF (a different input modality).

Reproducible scripts: scripts/evaluate-ocr-phase1-hosted.js (create-only versioned results, mandatory per-request and overall cost caps, pre/post dispatch ledger), scripts/evaluate-ocr-phase1-local-controls.js and scripts/score-hosted-cghs.js. Evidence and caveats: **docs/ocr-phase1-hosted-benchmark-2026-12-01.md** and **docs/ocr-indian-hospital-bill-corpus-readiness.md**. The earlier Phase 1 no-new-inference and synthetic metric statements refer to their historical run times and have not been edited or erased. The new trial validates general medical-rate table OCR, **not real itemized Indian hospital bills**. Real-world independent hospital invoice acceptance and LightOn model run health remain OPEN.

## P. Pending Phase 1 corpus and hosted provisioning acceptance (2026-12-01 follow-up)

Privacy/rights screening and read-only LightOn diagnostic are in **docs/ocr-phase1-remaining-gates-2026-12-01.md**. The official project has **no accessible, authorized, independently double-annotated set of genuine itemized Indian hospital bills**. A fail-closed source-hash and rights-gated local preflight/scorer was implemented, with no PII moved to cloud and no new hosted credit charges. LightOn remains catalogue-visible but provisioning-inference-unverified; prior failed-request charge still unknown. Phase 1 engineering is code-complete; final genuine-invoice production acceptance remains **OPEN**.
