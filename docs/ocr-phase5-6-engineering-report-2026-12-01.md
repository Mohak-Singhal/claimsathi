# ClaimSathi OCR Phases 5 and 6 — engineering completion report

**Date:** 2026-12-01
**Working tree:** `/Users/mohaksinghal/Documents/Codex/2026-11-30/new-chat`, branch `claimsathi/insurance-intelligence`
**Changes:** intentionally uncommitted; all unrelated existing uncommitted changes preserved.
**Evidence:** offline synthetic test executions, real local Chrome/PDF.js rendering, bounded mock provider integrations, archived synthetic OCR-text replay. **No new real hosted inference was purchased or executed.**

## 1. Completion matrix

| Requested capability | Local engineering result | External qualification |
|---|---|---|
| True targeted-region crop and retry OCR | **IMPLEMENTED / SYNTHETIC PASS.** SHA-bound original-image/verified-PDF-raster extraction via Sharp, canonical coordinates, EXIF transform, PNG crop, exact alternate SIE model dispatch and unverified candidate, with original primary intact | Hosted alternate-model inference and model-specific reported geometry **NOT VERIFIED** |
| Correct affected source-page targeting | **PASS.** Explicit OCR-to-physical mapping, validated page 1/middle/last, multi-page dedup, rotated PDF, page budget, no guessed page 1 | Live multi-model page identities require field validation |
| Independent retry-model selection | **PASS offline.** Operator-pinned exact `SIE_OCR_RETRY_MODEL`, catalog image-input and model-state gate, preflight credit quote, no silent paid fallback | `docling:ocr`, `zai-org/GLM-OCR` and LightOn current hosted provisioning **NOT VERIFIED** |
| Retry budget and concurrency | **PASS offline.** Claim-scoped atomic reservation before dispatch, per-document/page limits, one global selective-inference lease for shared filesystem, timeout and cost uncertainty, consent/source hash checks | Shared-volume deployment required for multiple processes; no real provider timing/cost run; stale crash leases require operator review |
| Candidate comparison and preservation | **PASS.** Existing conservative comparison retained, OCR revisions as unverified evidence, no auto-accepted money or duplicate row elimination | Model-specific comparison accuracy **NOT VERIFIED** |
| Original image source highlight | **PASS synthetic Chrome.** Real original PNG, bounded verified percent-overlay, image natural size and orientation checks, zoom/fallback | Actual model geometry varies; ambiguous geometry remains unhighlighted |
| Original PDF source highlight | **PASS synthetic Chrome.** Locally served PDF.js, page viewport/rotation/DPR, original PDF bytes intact, verified raster-frame coordinate checks | Production PDF corpus/security acceptance **NOT VERIFIED** |
| Source-linked field-level review UX | **PASS local.** Source navigation/quote, side-by-side unverified readings, item/total confirm-correct-reject-add, count, keyboard/mobile presentation, explicit reload and preservation of in-form edits during navigation | Usability and accessibility sign-off **NOT VERIFIED** |
| Stale review and extraction concurrency | **PASS synthetic.** Separate review revision, expected source/extraction/review revision checks, atomic claim lock and 409, original OCR/history intact, re-OCR older full-case write blocked | Distributed storage beyond shared filesystem **NOT VERIFIED** |
| Secure source serving | **PASS existing authenticated security tests + local synthetic checks.** Auth/ownership/tenant/role mechanisms preserved, source hash enforced, no MIME sniff, `no-store`, safe inline naming, local PDF.js under restrictive CSP | Independent production privacy and security review required |

**Final independent statuses:** **Phase 5 engineering: PARTIAL** (all feasible local paths implemented, but hosted model provisioning, model-specific bbox contracts, and actual inference not verified); **Phase 6 engineering: PASS for local synthetic evidence** (not production acceptance); **hosted OCR accuracy: NOT VERIFIED**; **independent production accuracy: NOT VERIFIED**.

## 2. External technical research and decision record

Full decision record: [`docs/ocr-phase5-6-decision-2026-12-01.md`](ocr-phase5-6-decision-2026-12-01.md). References include [Superlinked SDK reference](https://superlinked.com/docs/reference/sdk), [cloud data handling](https://superlinked.com/docs/cloud/data-handling), [catalog](https://superlinked.com/models), [cloud FAQ](https://superlinked.com/docs/cloud/faq), [SDK source](https://github.com/superlinked/sie), [Mozilla PDF.js examples](https://mozilla.github.io/pdf.js/examples/) and [Sharp](https://sharp.pixelplumbing.com/api-operation/).

- Actual **installed SDK** JavaScript declarations expose image bytes as `Uint8Array` in `extract(model, {images:[...]}, options)` and capability/estimate/catalog inspection. No targeted-crop endpoint or documented `AbortSignal` for `extract()`; use exact image crop as model payload, a separate timeout-configured retry transport, and no hidden fallback.
- Python/Py SDK's reported `[x,y,width,height]` box cannot be assumed to be a universal JavaScript or model box. Explicit `xyxy`/`xywh`, normalized/pixel, top/bottom-origin, page+source dimensions+SHA and EXIF conversion is required. Unknown convention **never** becomes a highlight or targeted crop.
- PDF raster: `pdf-lib` validates physical page count, Poppler `pdftoppm -f/-l` rasterizes only selected pages, SHA and PDF rotation retained. PDF viewer: pinned local PDF.js 6.5.x MJS/worker with license, no CDN, independent CSS overlays and narrow `worker-src 'self'` CSP.
- Crop: `sharp` 0.35.6 with source formats PNG/JPEG, `autoOrient()`, max 24 MiB bytes and 40 million input pixels, configurable crop-area cap, pixel-verified synthetic tests. Docker images must resolve Sharp native optional deps and Poppler.
- Data handling: SIE may involve a relay provider. Default hosted retry forbids relay unless explicitly authorised by operator. User processing consent, operator model and maximum quoted retry credits are mandatory; passing a hosted catalog listing is not proof of callable provisioning.
- **Observed hosted SIE outcomes during this task: none.** Mocked SIE catalog/estimate/extract is explicitly marked as mock, not actual hosted model availability, bbox format, language support, latency or billing.

## 3. Exact changed/added files for this task

| File(s) | Purpose |
|---|---|
| `ocr-source-preview.js`, **new** `ocr-image-crop.js` | Canonical source-linked geometry and real SHA-verified PNG/JPEG/PDF-page raster crop |
| `phase5a-pdf-raster.js` | Physically targeted PDF page rasterization, page number/rotation/hash and temp cleanup |
| `ocr-retry.js` | Conservative retry triggers, validated physical-page map, alternative-model adapter calls, per-page attempts/budgets and alternative provenance |
| `sie-provider.js` | Exact operator-approved alternative SIE model, catalog/input/quote gate, model timeout and billing metadata |
| `ocr-layout.js`, `document-intelligence.js`, `ocr-pipeline.js` | Preserve source page, bbox convention/origin/dimensions/rotation and protect unknown geometry |
| `ocr-source-preview.js`, `server.js` | Validate hash/geometry; serve original only after bytes match SHA; existing access controls preserved |
| `server.js`, `bill-review.js` | Per-claim atomic lock, separate review revision, source/extraction/review CAS checks, precise 409s, re-OCR stale-write safeguard, retry slot + global selective-inference lease, candidate/audit records |
| **new** `public/source-highlight.js`, `public/vendor/pdfjs/pdf.mjs`, `public/vendor/pdfjs/pdf.worker.mjs`, `public/vendor/pdfjs/LICENSE` | Original PDF/image viewport rendering and verified coordinate overlays, local worker/assets and dependency license |
| `public/app.js`, `public/index.html`, `public/styles.css` | Highlight navigation, original quote, primary-vs-alternative comparison, explicit review count/reload, optimistic review bodies, mobile and keyboard behavior |
| `security-foundation.js` | Narrow same-origin PDF.js worker CSP allowance |
| `package.json`, `package-lock.json` | Sharp and PDF.js dependencies, new focused tests and source-highlighting browser acceptance command |
| `test-ocr-retry.js`, `test-ocr-review-api.js`, `test-ocr-human-verification.js`, `test-phase5a-upload-review.js` | Updated existing tests to preserve validated affected pages and source/revision-bound review semantics |
| **new** `test-ocr-phase56-completion.js`, `test-ocr-phase56-provider-delay-stub.js` | Real synthetic crop pixels/EXIF/rotation/physical-page tests, bounded provider mock, two-session stale writes, delayed OCR vs review race |
| **new** `scripts/browser-source-highlights.js` | Real Chrome original-PDF canvas+overlay, zoom, real image and untrusted-geometry acceptance |
| **new** `docs/ocr-phase5-6-decision-2026-12-01.md`, this report | Technical decision, evidence and limitations |

Only the above changes are attributed to this task; the working tree contained many **pre-existing or concurrent unrelated** modifications. No commit, reset or destructive cleanup was performed.

## 4. Executed test evidence

| Check | Actual evidence |
|---|---|
| Initial baseline `npm run check && npm test` before edits | **PASS, 468/468** unit/integration assertions in existing run |
| Final `npm test` | **PASS, 501 tests, 501 passed, 0 failed** (log `/tmp/claimsathi-phase56-final-npmtest-20261201.log`) |
| New focused `node --test test-ocr-phase56-completion.js` | **PASS, 14/14** (PNG crop, JPEG EXIF, PDF last page and rotation, model mocks, untrusted geometry, simultaneous edits, stale extraction, concurrent delayed re-OCR) |
| Original OCR focused tests | **PASS, 58/58** after review-client compatibility changes |
| `npm run security:verify` | **PASS, 47/47**, includes existing authenticated/tenant and secure-mode coverage |
| `npm run browser:acceptance` | **PASS**, real Chrome old workflow + 5 guided synthetic cases, four downloads and approval locks |
| `npm run browser:source-highlights` | **PASS**, real Chrome PDF.js canvas with actual stored synthetic PDF, rotated physical page 2, source-derived overlay, zoom and mobile pixel alignment, PNG overlay and missing/forged geometry fallback; screenshot `work/ocr-phase56-source-overlay.png` |
| `npm run compose:check` | **PASS**, Compose static configuration |
| `node scripts/verify-deliverables.js` | **PASS**, 16 spec files, 8 P0 mappings, 5 readable PDF pages |
| `npm run eval:insurance-intelligence` | **PASS**, **229 assertions across 38 registered scenarios**; existing insurance-intelligence evaluation, not OCR production accuracy |
| `npm run check` / aggregate `npm run verify` | **BLOCKED** by an unrelated **missing** path already referenced in concurrently modified `package.json`: `test-sie-enrichment-route.js`. All **178 present** syntax-check targets passed when the one nonexisting check was skipped *without modifying the script*. `npm test` and downstream `verify-deliverables` / insurance evaluation independently passed. Do not represent `npm run verify` as passed. |
| `npm run docker:smoke` | **NOT EXECUTED IN CONTAINER**: command exited 1 because OrbStack Docker daemon socket `~/.orbstack/run/docker.sock` was not reachable. Static Compose check passed, runtime portability unverified. |

## 5. Before-and-after measured OCR outcome (fixed archived synthetic OCR-text replay)

New immutable output paths (no historical files overwritten): `work/ocr-upgrade/replay-v3.json`, `work/ocr-upgrade/replay-v3.md`. Four held-inclusive synthetic fixtures with eight independently *fixture-defined* lines; no new hosted inference. **This is a parser-only replay on identical frozen historical OCR text, not a new image OCR accuracy measurement.**

| Variant | Exact line precision | Exact line recall | Exact per-field precision/recall (all six fields) | Exact item sum | Exact stated total | Quote/ID/hash linked |
|---|---:|---:|---|---:|---:|---|
| A — historical single-pass parsed text | 6/6 = **100%** | 6/8 = **75%** | **100% / 75%** | **3/4** | **3/4** | **4/4** source-linked |
| B — layout parser on same archived text | **100%** | **75%** | **100% / 75%** | **3/4** | **3/4** | **4/4** source-linked |
| C — deterministic layout/normalization/verification on same text | **100%** | **75%** | **100% / 75%** | **3/4** | **3/4** | **4/4** source-linked |
| Phase 5 — new selected hosted retry | **NOT MEASURED** | **NOT MEASURED** | **NOT MEASURED** | **NOT MEASURED** | **NOT MEASURED** | Synthetic crop provenance verified; no paid inference |
| Phase 6 — human-corrected outcome | **NOT SCORED against independent corpus** | **NOT SCORED** | **NOT SCORED** | **NOT SCORED** | **NOT SCORED** | Correction history and source identity preserved in tests |

Two expected lines remained missed in A/B/C. No automatic recovered missing rows were recorded in this replay. Wrong-value detection/false accept counts, second-pass invocation/recovery rates, accepted erroneous totals, actual hosted median/p95 latency and credits were **not measured**. Two matching models cannot be counted as source authentication. The model call count and credit consumption **during this new offline replay** were exactly **0**. A/B/C all remain at **75% recall** and **75% exact sums**, below provisional **95% extraction and 99% exact-total** thresholds; numerical and production gates **not accepted**. OCR quotation linkage in the fixture is not independent visual verification.

## 6. SIE usage accounting

- **Live hosted models called in this phase:** **none**. Real host availability, supported languages, actual boxed output, provisioning and successful hosted crop inference **NOT VERIFIED**. LightOn's previously noted provisioning failure is a historic caution, not an observation of this run.
- **Synthetic provider double only:** operator-pinned `zai-org/GLM-OCR` crop path, simulated catalog `available`/`image`, simulated credit quote, one simulated `extract()` call and simulated debit; real SIE calls = **0**. The primary model ID is also recorded, including same-model rejection.
- **Actual new hosted credits spent:** **0 by these offline tests**; existing unrelated historical usage was not measured or changed. No provider latency distribution or settled credit ledger was produced. In-flight timeout usage is **UNKNOWN**, not treated as free.
- **Consent:** explicit request processing consent plus existing authenticated purpose-specific consent; operator must set retry model and bounded quoted credits before live dispatch.

## 7. Security and failure controls

Original source SHA-256 verified before crop and before serving. Review writes require authenticated ownership/scope through existing route guards, exact source hash, OCR extraction hash and server review revision. The first of two competing edits wins; the second receives HTTP 409 `BILL_REVIEW_REVISION_CONFLICT`. An older in-flight OCR refresh cannot replace a more recent claimant correction and returns `OCR_REFRESH_REVIEW_CONFLICT`. Approved claims remain locked. Historical extraction, claimant corrections and actor attribution are retained. A provider error, ambiguous bbox, guessed physical page, image-rescan hold, unavailable alternate model, over-limit quote or budget exhaustion never confirms a monetary value. No SIE inference in browser, regression or Docker test scripts.

## 8. Remaining blockers by category

**A — Local coding/testing:** Requested functionality is implemented locally with synthetic tests; however the aggregate check command has the separate missing unrelated `test-sie-enrichment-route.js` reference. Docker runtime smoke is blocked by inactive OrbStack daemon. Cross-host (nonshared filesystem) distributed locking is not supported: the atomic reservation/lease requires all Node processes to use one shared local or network filesystem with reliable exclusive creation semantics. Follow-up operator crash-lock recovery requires external billing reconciliation.

**B — Hosted SIE:** No approved credit budget/real inference provisioned in this run. Alternative models' successful provisioning and modality, OCR boxes, real rotation/dimensions, language coverage, credit usage and latency distribution remain to be confirmed with an explicitly authorised synthetic live test.

**C — External rights and evidence:** Real Indian hospital-bill dataset processing rights, patient consent and relay/privacy jurisdiction review, representative de-identification, independent gold labels and qualified adjudication remain unavailable. Independent security review, real PDF/mobile compatibility and production OCR acceptance have not been performed.

**Operational conclusion:** The project now has a real, conservative image/page crop and source-review workflow rather than placeholder region OCR. A real hosted pilot and independent evidence are still required before asserting hosted or production accuracy, so do **not** mark this as a production-ready financial extraction service.

## 9. Completion follow-up — 2026-12-01 (supersedes the earlier blocked-tool statuses)

The subsequent engineering pass resolved the **local** blockers noted in section 4 above. Earlier observations are preserved as historical evidence rather than erased.

- **Full repository verification:** the previously missing unrelated `test-sie-enrichment-route.js` now exists. `npm run verify` completed successfully with **514/514 tests** (before adding the extra end-to-end and preflight tests), deliverable verification passed, and 229 insurance-intelligence assertions passed. The expanded suite, including the new end-to-end route and preflight tests, subsequently completed with **518/518 passed**, 0 failed (`npm run verify` exit code 0). This verifies integration, **not** OCR production accuracy.
- **Docker daemon and runtime:** OrbStack was stopped; it was started, and `npm run docker:smoke` passed. The smoke test was strengthened to execute **actual Sharp source PNG cropping and exact Poppler PDF page-3 raster targeting plus cropped PDF page provenance inside the Alpine container**, not just HTTP health. Result marker: `DOCKER_OCR_CROP_PASS`, with successful container and host workflow smoke.
- **End-to-end selective OCR HTTP retry test:** `test-ocr-phase56-api-retry.js` and its explicitly fake provider `test-ocr-phase56-route-provider-stub.js` use a four-page synthetic PDF; initial OCR page mappings indicate the **last physical page 4** is uncertain, and `POST /api/claims/:id/retry-ocr` rasterizes and transmits only that selected page. Two simultaneous requests result in **one** dispatched alternative-model call and a declined duplicate. The stored primary OCR/source bytes remain unchanged, while the alternative is retained with model ID, source SHA and `EXTRACTED_UNVERIFIED` status. Unit outcome **PASS**. All inference is mocked and no provider credits are used.
- **Operator readiness preflight:** `scripts/preflight-ocr-retry.js`, its three offline tests and `npm run preflight:ocr-retry` are added; no network calls, secrets or bill bytes are emitted. `.env.example` now documents the exact alternative model, timeout, budget and relay controls, with the **retry credit cap blank by default**. In the available environment, readiness deliberately reports `NOT_READY`: SIE endpoint, pinned alternative OCR model and authorized cap are missing. This result is **not** a defect in local code and is **not** evidence the hosted model is unavailable.

**Updated engineering scope:** all currently accessible local Phase 5/6 implementation and runtime checks pass, including native Docker and end-to-end mocked retry dispatch. This does **not** remove the external gates: a properly authorized, budget-capped **actual** SIE retry; verified model-specific bbox conventions; representative consented Indian hospital bills with independent labels; human adjudication and security/privacy release. None of those has been fabricated from fixture data or relabelled as passed.

### Final reproducible command results from this follow-up

| Command | Status | Actual outcome |
|---|---|---|
| `npm run verify` | **PASS** | 518 tests passed, 0 failed; deliverables validated; 229 insurance-intelligence assertions passed |
| `npm run test:portable` | **PASS** | 500 tests passed, 0 failed; 82 selected test files; 3 explicitly excluded historical-archive tests |
| `npm run docker:smoke` | **PASS** | Alpine build/start/health/financial guards plus native Sharp PNG crop and Poppler selected PDF raster/crop |
| `node --test test-ocr-phase56-api-retry.js` | **PASS** | Four-page PDF HTTP retry of page 4, one alternative fake provider call under concurrency, original OCR preserved |
| `node --test test-ocr-phase56-preflight.js` | **PASS** | 3 offline tests for missing provider configuration, secret non-disclosure and invalid credit/model/endpoint conditions |
| `npm run preflight:ocr-retry` | **EXPECTED NOT READY** | Exit 2; SIE endpoint, independent OCR model and explicit operator credit cap absent; 0 network requests, 0 credits |
| `git diff --check` on modified task files | **PASS** | No whitespace/conflict-marker errors |

OrbStack was originally stopped, was started only to run the container smoke, and was stopped again afterward; no demo container was intentionally left running. No commit was created.
