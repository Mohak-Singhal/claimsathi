# Phase 5A — Document Intelligence Foundation

**Current status (2026-11-30): engineering and real hosted review integration verified. Sixth synthetic holdout: 100% conditional accuracy on 75% readable document coverage; full-population numeric OCR acceptance FAILED; independent production validation UNVERIFIED. See latest evidence at end.** Synthetic text bill uploads now produce source-linked line-item review suggestions, and consented SIE OCR output for a hospital bill is routed through the same review model. Upload itself never invokes OCR or sends a file to SIE. Corrections and claimant confirmations are stored separately from original upload bytes and extracted text. Hosted calls used synthetic-only documents; no patient documents were sent.

## Measured hosted OCR update (2026-11-30)

Authenticated hosted model discovery returned HTTP 200 and 54 catalog models. Pinned PDF model: **docling:ocr**; image model: **lightonai/LightOnOCR-2-1B**, image task OCR. Inputs are synthetic only; credentials from .env.local were never printed or included in stored artifacts. Provider usage, request IDs, raw returned text, input hashes, latencies and full per-field results are saved in ignored work/phase5a/. Initial entire corpus attempt timed out at 180 seconds; isolated image probe then succeeded in 2,659 ms. Bounded hosted corpus runs completed.

**Development corpus** (manifest SHA-256 2935f19bc2563745e994e7f5c12398c74c70a3271cbd40785a8a3e148e5a3901): 4/4 actual hosted responses, zero provider errors. Description, quantity, unit price, tax, line total each precision 80%, recall 50%, F1 61.5%; discount precision 100%, recall 62.5%, F1 76.9%. Line item TP=4 FP=1 FN=4, precision 80%, recall 50%, F1 61.5%. Exact item sums 2/4, stated totals 4/4, reconciliation statuses 2/4, page count 4/4. PDF OCR joined two rows on one line; clean and rotated images parsed correctly; degraded image changed words and amounts. Latencies 911, 1756, 1801, 1249 ms. All required review; source traceability and no-silent-correction invariants passed.

**Improvements after development inspection:** joined explicitly terminated ITEM rows are separated at original physical source line with distinct segment anchors, without changing original extracted text. Evaluation now retains unmodified hosted text, per-stratum line detection, review/failure rates and regression tests. Review correction records include server-derived actor identity and an audit event. No OCR misread values were guessed or silently repaired.

**New unseen synthetic holdout** generated *after* development inspection, with new wording, services, amounts, scan images, raster PDF and frozen engineering labels; manifest SHA-256 1fa49bbc0e5d44476c09abad2f8ede3276f787fd33cd7b7aa6dcbd43143509e0. Hosted calls succeeded 4/4 (zero provider errors); strict line detection TP=1 FP=1 FN=7, precision 50%, recall 12.5%, F1 20%. All six position-based exact field precision, recall and F1 were **0%**; item count 1/4, item sums 0/4, stated totals 1/4, reconciliation statuses 0/4, page count 4/4. Review-required 4/4. Per-fixture latency PDF 4182ms, clean 2116ms, rotated 1952ms, low-resolution 27110ms. Clean/rotated hosted output used HTML table markup that the strict parser could not segment; PDF included a leading bullet and damaged GRANDT0TAL; low-resolution output contained extensive repeated nonsense. Original OCR responses are retained. Positional field scoring penalizes row shifts; this is a conservative exact metric, not normalized accuracy.

**Provisional engineering thresholds (not an expert-endorsed release bar):** per-field description, quantity and monetary F1 at least 95%; exact line-item detection precision and recall at least 95%; exact document item sum and stated total on at least 99%; page detection, source traceability, no silent correction 100%. Unknown-confidence results always require claimant review. The unseen holdout **fails** numerical field, line and money gates; page and provenance controls pass. Zero request failures does not equal correct OCR extraction.

**Acceptance distinctions:** (1) test harness correctness and engineering workflow pass regression checks; (2) actual hosted OCR synthetic performance is measured and **numerically NOT accepted**; (3) independent production-representative accuracy is **NOT formally validated** without an external annotated corpus and qualified reviewers, appropriate processing basis, privacy and security approvals. No insurer coverage or payable amount is inferred.

**Reproduction:** ignored work/phase5a/run-hosted.js loads local credentials, authenticates model catalog, pins model IDs and evaluates with 30-second per-request deadlines. It writes create-only development.json/csv/md and unseen-holdout.json/csv/md plus exact generated holdout/manifest.json, source images, logs and make-holdout.py. Regenerate in work/ and invoke the runner with a new output prefix, holdout manifest path and holdout root. This uses actual hosted calls and incurs credits. Malformed-PDF regression rejects a corrupt signature before invoking a provider. Previous sections below describe the earlier pre-hosted engineering snapshot and must not be read as current inference status.

## Implemented

- PDF and JPEG/PNG/TIFF intake validation, size limit (20 MiB), content signature checks for PDF/PNG/JPEG, SHA-256 provenance, page references, and item-level bounding-box retention when an OCR block exactly matches the parsed source line. Page rotation metadata supplied by an extractor is normalized and retained.
- Explicit PDF/image OCR adapter boundary, per-call model/latency/usage capture, page splitting and expected-page-count discrepancy reporting. Missing/un-calibrated OCR confidence always requires human correction.
- Strictly structured bill-row parsing for description, quantity (fixed three decimal places), unit price, discount, tax and reported total. All rupee arithmetic is represented as integer paise (`BigInt`); no monetary discrepancy is silently repaired.
- Exact duplicate-line flags, low-confidence review state, source document/page/line anchors, and a correction-required state for unstructured candidate amounts.
- A synthetic-only bill fixture and regression coverage for malformed types, signatures, page counts, uncertain OCR, duplicate rows, exact money, source provenance and reconciliation discrepancies.
- Upload/API/UI integration: local-demo plain-text hospital bills create line suggestions; in OIDC mode, local parsing waits for recorded claim-preparation consent. After separate explicit SIE processing consent, a scanned hospital bill's OCR text produces the same suggestions. Every row displays the exact source quote, uploaded document ID/hash and page/line reference, extraction confidence state, and claimant review state.
- Claimant can confirm or separately correct a line description/amount. Original uploaded text/hash and original extracted line values are retained. Source bytes are rechecked before accepting review changes. Reviewed item amounts are summed in integer paise and compared with the extracted stated total; missing totals and mismatches remain explicit holds.
- In OIDC mode, the existing authenticated owner authorization and CSRF middleware protects bill review; the existing processing-consent/version checks still guard SIE OCR. The claimant UI labels results as untrusted suggestions, not a coverage decision.

## Verification performed

`node --test test-document-intelligence.js test-bill-review.js test-phase5a-upload-review.js test-phase5a-ocr-evaluation.js` — 22/22 tests passed at the latest Phase5A run. Coverage includes the live upload/review API, source hash and excerpt display, immutable extraction values, claimant corrections, exact-paise discrepancy holds, review validation and the static claimant UI.

## Synthetic OCR evaluation harness

`phase5a-ocr-evaluation.js` and `scripts/evaluate-phase5a-ocr.js` add a SHA-256-verified corpus runner that records the model ID and non-secret configuration hash and emits JSON, CSV, and Markdown under ignored `work/`. `data/evals/phase5a/ocr-fixtures.json` pins four synthetic scans: rasterized PDF, clean photo, 90-degree rotated photo, and low-resolution photo. The fixture truth is engineering-authored and **not independently reviewed**. A malformed PDF is covered as a runtime error case.

The scorer reports per-field exact-value TP/FP/FN, precision, recall and F1 for description, quantity, unit price, discount, tax and line total; per-document item count, item sum, stated total, reconciliation status, page count and source-provenance results; and whether any reported-versus-calculated discrepancy was retained. It does not repair totals. The evaluation function was exercised with an explicitly labeled deterministic test double that returns the expected synthetic OCR text; that validates the harness only and is **not OCR quality evidence**.

The deterministic test double yields 8/8 exact values for each of the six fields (TP=8, FP=0, FN=0; precision/recall/F1=100%) and exact item count, item sum, stated total and reconciliation status on 4/4 fixtures. These are harness-control values only, **not OCR quality evidence**. All four fixtures still require review because OCR confidence is absent. A malformed-PDF test records one extraction failure before provider invocation; a deliberately changed item total remains a 10,000-paise discrepancy and is not repaired. The UI integration also keeps the original extraction mismatch visible after claimant confirmation; an explicit correction is a separate review value and does not overwrite the captured OCR value.

Combined Phase 5A tests: `node --test test-document-intelligence.js test-phase5a-ocr-evaluation.js` — 15/15 passed.

To run with hosted SIE after selecting and recording the exact models/configuration:

```sh
SIE_BASE_URL=https://api.superlinked.com \
SIE_OCR_PDF_MODEL='<pinned PDF model>' \
SIE_OCR_IMAGE_MODEL='<pinned image model>' \
PHASE5A_OCR_CONFIG_JSON='{"preprocessing":"none","language":"eng"}' \
node scripts/evaluate-phase5a-ocr.js work/phase5a/run-001
```

The command requires hosted credentials already present in the environment, refuses missing model/configuration before any OCR call, stores outputs only under ignored `work/`, and never logs credential values. No SIE OCR call was made in this implementation. The actual model-level per-field accuracy is therefore **not measured**; it remains blocked on an approved pinned model/configuration and hosted evaluation authorization.

The separate parser fixture reconciles three structured text rows to ₹4,280.00. A deliberately inconsistent parser fixture returns a ₹1.00 discrepancy and `DISCREPANCY_REVIEW_REQUIRED`; the extracted values remain unchanged.

## Limitations and next steps

- The claimant line-review path is integrated, but there is no authenticated qualified-reviewer sign-off workflow in this phase; claimant confirmation is self-attested only.
- The parser deliberately accepts a narrow explicit row grammar. It does not claim general hospital-invoice layout coverage or robust Hindi/Hinglish OCR.
- OCR coordinates and calibrated word-level confidence depend on provider support; current SIE OCR adapter returns plain text and does not provide calibrated confidence/coordinates. Such pages are held for review.
- Rotation, skew and degraded-scan quality require a real, synthetic-only OCR corpus and measured benchmark; this package does not transform images.
- Rotation and resolution strata now exist in synthetic raster fixtures, but no deskew/rotation correction is implemented and no real OCR model was run. The fixture proves evaluation mechanics and arithmetic controls, not extraction quality. Future evaluation should measure field exact-match, line-item precision/recall, page detection and reconciliation outcomes across more layouts.
- Hosted OCR is **not measured**. At the integration check, `SIE_API_KEY`, `SIE_BASE_URL`, `SIE_OCR_PDF_MODEL`, and `SIE_OCR_IMAGE_MODEL` were absent from the server process environment. No network OCR request was made. The code defaults are PDF `docling:ocr` and image `lightonai/LightOnOCR-2-1B`, but no exact model/configuration run, latency, usage or credits were recorded. Local Whisper was not used. Configure a pinned hosted model and non-secret preprocessing/language config before a synthetic-only OCR run; do not store or log credentials.
- No Phase5A quality threshold was agreed. Current synthetic controls do not justify an OCR quality claim; threshold agreement and independent annotation are pending.
- Before production use, keep access control, encrypted storage, retention/deletion and qualified privacy/security review gates. Do not submit real patient data to a hosted OCR service without an approved processing basis and user-facing consent.

## Final verification record

On 2026-11-30, the updated focused Phase 5A suite passed **24/24** tests; the full npm verification passed **209/209** automated tests, deliverable checks, and 229 offline assertions across 38 scenarios. Browser acceptance passed real Chrome synthetic review, approval toggle, four local downloads, reload persistence, incomplete-case rejection, and locked-case edit hold. The Docker context and operating system were both confirmed as **OrbStack**. One final OrbStack smoke attempt reported a waiting-period evidence-screen assertion failure; an immediate repeat **passed** the complete container smoke checks. Preserve both logs: work/phase5a/final-orbstack.log and work/phase5a/orbstack-retry.log. All synthetic-only, no insurance payable estimate, no external insurer submission. OIDC consent, owner authorization and data separation are covered by the full automated security/integration suite, but these are not equivalent to an independently audited production deployment.

The blocked quality work is not to be marked complete merely because extraction requests returned responses: safe normalization of OCR-produced HTML tables, line-boundary reconstruction and adversarial degraded image handling require new development tests, followed by another independent unseen synthetic evaluation. Qualified external annotation is still required for formal validation.

## Final post-HTML-normalization unseen benchmark — supersedes earlier acceptance figures

After the first unseen set exposed HTML table returns, a strict HTML row parser was added. It accepts only complete seven-cell structured bill rows or one-cell rows containing the full explicit ITEM grammar. It retains original unmodified table snippets as reviewer quotes and original physical line references, holds all unknown-confidence rows, and never guesses missing amounts. A regression test covers exact paise, source quotes, line provenance, and review holds.

Because this additional change followed evaluation inspection, a **second fresh unseen synthetic set** was generated with different services, amounts, dates and PDF/image bytes, separately frozen before the next hosted calls. Final manifest SHA-256: **2cef5d7ad1e69755c28627117b637f648dc11d93ddbc6e00d27a6f19faed8663**. Its images/PDF, engineering labels and generator are in ignored work/phase5a/holdout-v2 and make-holdout-v2.py. Actual hosted results: work/phase5a/final-unseen-v2.json, .csv and .md; run log work/phase5a/hosted-final-v2.log. The earlier runs remain immutable development evidence, not the final acceptance result.

**Final measured hosted OCR and parsing: 4/4 responses, no transport errors; 4/4 review-required.** Strict description line detection TP=5 FP=1 FN=3: **precision 83.3%, recall 62.5%, F1 71.4%**. Strict field accuracy is:

| Field | Precision | Recall | F1 |
|---|---:|---:|---:|
| Description | 66.7% | 50.0% | 57.1% |
| Quantity | 80.0% | 50.0% | 61.5% |
| Unit price | 80.0% | 50.0% | 61.5% |
| Discount | 100.0% | 62.5% | 76.9% |
| Tax | 80.0% | 50.0% | 61.5% |
| Line total | 66.7% | 50.0% | 57.1% |

Exact item counts 3/4; exact item sums 2/4; exact stated totals 2/4; reconciliation status exact 2/4. PDF page-count detection matched 4/4 (all were one-page documents). Provenance and no-silent-correction invariants passed for parsed rows. Latencies: raster PDF 4047 ms; clean image 2035 ms; 90-degree rotated image 1900 ms; low-resolution image 27329 ms. Clean and rotated images parsed both rows; PDF OCR lost the first row and read GRAND TOTAL as GRANDT0TAL; low-resolution image was unusable. The damaged TOTAL token must remain untrusted, not reinterpreted as a valid financial total. The provisional ≥95% field and item-recall / ≥99% exact financial acceptance thresholds remain FAILED. No formal independent validation or production OCR accuracy claim is permitted.

**Final verification after this change:** 25/25 focused Phase 5A tests, 210/210 full automated tests under npm run verify, 229 offline synthetic insurance assertions, real Chrome acceptance PASS, and Docker smoke PASS under verified OrbStack context. Logs: work/phase5a/v2-focused.log, v2-verify.log, v2-browser.log and v2-orbstack.log. One earlier OrbStack smoke attempt failed a waiting-period assertion before passing on retry; both prior logs are preserved. There is no external insurer submission or payable estimate.


## Third unseen hosted benchmark and current acceptance (2026-11-30)

After the second holdout, parser improvements accepted an explicitly identified ITEM row preceded by a standalone PDF OCR bullet, without changing the original OCR line or source references. A damaged GRANDT0TAL label now causes an explicit missing-total review hold instead of becoming a false line item or being silently corrected. The exact-field scorer aligns rows by exact, multiplicity-aware descriptions; missing and extra rows still count as errors. Additional tests cover these cases.

Alternative low-resolution development probes: hosted lightonai/LightOnOCR-3-4B timed out at 30 seconds; hosted zai-org/GLM-OCR returned in 1649 ms but the image was badly misread. These were not substituted for the pinned models. Evidence: ignored work/phase5a/alt-model-development.log.

A **third genuinely unseen** synthetic corpus with different items, monetary amounts and dates was generated and frozen after the changes. Manifest SHA-256: **b522112be996878e4823a41689243d2b5e9b753971f4a9b9416bf7dc205f749a**. Generated synthetic sources, independent-from-development but engineering-authored labels, hashes and code are at work/phase5a/holdout-v3/ and work/phase5a/make-holdout-v3.py; actual hosted measurements and raw responses are at work/phase5a/final-unseen-v3.json, .csv, .md and hosted-final-v3.log.

The pinned models stayed **docling:ocr** (PDF) and **lightonai/LightOnOCR-2-1B** (images). Hosted requests: **4/4 actual responses**, zero provider errors. Exact-description line detection: **TP=5, FP=0, FN=3; precision 100%, recall 62.5%, F1 76.9%**. All six description-aligned exact fields (description, quantity, unit price, discount, tax and line total): **precision 100%, recall 62.5%, F1 76.9% each**. High precision reflects only successfully detected rows; it does not establish complete extraction. Exact item counts, item sums, stated totals and reconciliation statuses: **2/4 each**; expected single-page counts **4/4**. Source provenance valid; no silent financial correction; all **4/4** required human review. PDF latency 4031ms, clean image 1493ms, rotated image 1894ms, degraded image 27241ms. Both clean and rotated images extracted all fields; the PDF lost a row and damaged its total, while the degraded image yielded no structured rows. Numerical accuracy threshold remains **FAILED**.

New Phase 5B persistent corpus path verification rejects macOS symlink path components, including the default /var-based temporary directory used by test servers. The first plain npm run verify and focused HTTP tests consequently failed with POLICY_CORPUS_PATH_UNSAFE. Without editing the concurrent Phase 5B implementation, using a canonical TMPDIR via python3 realpath(tempfile.gettempdir()) made the tests work: **27/27 Phase 5A focused**, **218/218 full npm run verify**, plus 229 offline synthetic insurance assertions. Real Chrome acceptance also passed. The initial failures and corrected-environment passes are preserved in ignored work/phase5a/ logs. This does not qualify as an unmodified-environment pass.

Acceptance status: **engineering controls verified, real hosted OCR synthetic accuracy numerically NOT accepted, formal production OCR accuracy NOT validated**. The provisional field/line 95% and financial 99% thresholds are unmet. An independent expert-annotated, production-representative benchmark and qualified privacy/security signoff remain external prerequisites; none can be replaced by synthetic generator labels. No insurer coverage or payable amount was inferred from OCR.
## Latest Phase 5A engineering evidence: consented PDF raster-review fallback (2026-11-30)

**This section supersedes the earlier synthetic evaluation headlines above.** The existing synthetic-only hosted measurements remain as immutable development evidence; no prior JSON/CSV score or frozen ground truth was edited.

### Implementation and consent

An optional, explicitly pinned second OCR pass for PDFs has been added. The default primary PDF model remains **docling:ocr**. When the authorized deployment sets SIE_PDF_RASTER_REVIEW=1 and pins SIE_OCR_PDF_PAGE_IMAGE_MODEL=zai-org/GLM-OCR, the adapter checks the actual hosted model catalog, validates and rasterizes at most eight original PDF pages to temporary 1600-pixel PNGs with Poppler, then sends these derived page images to the selected hosted model. Source bytes, original PDF SHA-256, original OCR response, every derived image SHA-256, alternative OCR text, request IDs, usage, and the deterministic *provisional candidate-selection reason* are kept separately in the OCR audit. Temporary raster copies are removed. The deployment image includes Poppler. Errors in the optional raster stage preserve the original OCR candidate and require review rather than inventing values.

Only the already consent-gated /sie-analyze application route invokes hosted OCR; upload alone makes no SIE request. A second candidate can become the proposed text only when it has more detected rows than the primary OCR result, every selected row has independently consistent exact-paise arithmetic, and the stated total exactly reconciles. **It is not automatically claimant-confirmed.** All OCR lines remain untrusted proposals until claimant review. The claimant-review history is append-preserving: another correction cannot erase an earlier timestamped, actor-attributed correction. OCR-damaged totals remain verbatim uncertain-total candidates and keep reconciliation held for review. A separate structured extraction failure no longer drops consented OCR evidence; it creates a fixed STRUCTURED_EXTRACTION_UNAVAILABLE state with null structured data, without inferring fields.

### Real hosted fifth holdout (new unseen synthetic data)

The fifth frozen synthetic corpus was created after these changes, with different labels, prices, dates, raster PDF and clean/90-degree-rotated/260px-low-resolution image variants. Its manifest SHA-256 is **c6ef4b1cc41e16c20b9c41169e344a0c025ba5de1801abfa36a63e8e9eab0b33**. Exact bytes, annotations (engineering-authored, *not* independently reviewed), source generator and real hosted responses reside in ignored work/phase5a/holdout-v5/, make-holdout-v5.py, final-unseen-v5.json/.csv/.md, and hosted-final-v5.log. The create-only run script is run-hosted-v5.js. Credentials stay in .env.local and were not put in evidence.

| Final metric (8 expected rows across 4 documents) | Actual hosted result |
|---|---:|
| Provider responses | 4/4; zero extraction transport errors |
| Exact line detection TP / FP / FN | 6 / 0 / 2 |
| Line detection precision / recall / F1 | 100.0% / 75.0% / 85.7% |
| Each of description, quantity, unit price, discount, tax and line-total exact field P / R / F1 | 100.0% / 75.0% / 85.7% |
| Exact line-item counts | 3/4 |
| Exact item sums in integer paise | 3/4 |
| Exact stated document totals | 3/4 |
| Correct reconciliation status | 3/4 |
| Expected one-page count | 4/4 |
| Document review-required rate | 4/4 (100%) |
| Parsed-row source provenance / no silent monetary correction | Passed / passed |

PDF latency **7,053 ms** (primary OCR plus secondary hosted raster OCR), clean image **2,587 ms**, rotated image **1,942 ms**, degraded image **27,236 ms**. The PDF's primary OCR missed an item; the independently called hosted raster-page model recovered both items and the source total. The two ordinary-resolution images recovered both rows. The 260px image yielded no reliable structured line items and remained a review hold. This is one small engineering-authored synthetic set, not a production performance estimate. Physical PDF pages are checked via pdf-lib in the raster path, but the wider evaluation's page-count metric is still a limited one-page synthetic control, not an independently verified multi-page production recall measure.

### Real hosted application workflow

An actual local HTTP server was started with hosted SIE credentials and the optional PDF raster path. The synthetic PDF upload succeeded **without sending it for OCR**. /sie-analyze without processing_consent=true returned HTTP **422**. The explicit-consent processing call returned HTTP **200**, producing two source-linked OCR proposals and both raw OCR candidates. The hosted structured extraction service returned an error during this request; the corrected application held structured values at null with the fixed error status rather than failing the OCR review route or inferring data. An initial claimant correction was then superseded by another correction and a separate line confirmation; earlier actor-attributed review history and original extracted amount were unchanged. Reconciliation reached RECONCILED_AFTER_CLAIMANT_REVIEW. The original PDF SHA-256 and per-line provenance matched; no insurance payable estimate or coverage determination was produced. Sanitized evidence is in ignored work/phase5a/hosted-http-e2e.json and related run logs. A dedicated offline regression also injects a *clearly labeled mock failure* for the structured-extraction stage; it is harness testing only, not part of hosted performance scoring.

### Current acceptance

The provisional >=95% precision/recall/F1 field and line targets and >=99% exact financial reconciliation are **not met**: hosted synthetic accuracy **FAILED** despite better PDF recovery. Parser tests and actual hosted review integration are engineering-verified; no reviewer or model has independently annotated a production-representative, consented hospital-document benchmark. **Formally validated production OCR accuracy: NOT VERIFIED.** The unacceptably degraded image remains a legitimate fail-closed rescan/manual-entry case, not a basis for retroactively changing thresholds or ground truth. Independent expert evaluation, lawful use of a representative corpus, and qualified privacy/security signoff are the remaining external closure requirements.

### Final regression and scoped delivery status

The focused Phase 5A suite passed 33/33. Actual hosted synthetic application HTTP end-to-end acceptance, browser acceptance and OrbStack container smoke passed; logs remain in ignored work/phase5a/. The full cross-phase npm run verify did NOT pass: the latest run reports 226/229 passing with concurrently changing settlement-message guard wording, Phase 7 secure Chrome startup, and Phase 8 Q&A UI assertion failures. The Docker runtime dependency packaging test passes after shared Dockerfile updates. This is a documented whole-repository blocker, not production regression sign-off. The default macOS temporary path conflicts with Phase 5B symlink-safe checks; a canonical TMPDIR was used. Whole-repository verification needs these issues resolved. Commit only the index-isolated Phase 5A subset, preserving other agents' unstaged modifications.

## Final safe-abstention update: sixth frozen synthetic hosted corpus (2026-11-30)

The subsequent extraction revision added a **conservative dimension-only image quality preflight**. PNG/JPEG files below the documented pixel minima (shorter side below 150px or longer side below 600px) are held for rescan/manual transcription before any hosted image inference; source images are not altered or reconstructed. The preflight **does not certify** that a larger image is readable or reliable. The claimant UI displays an explicit rescan or manual source-verification instruction and refuses to invent amounts. The evaluation differentiates actual provider extraction errors, no-inference quality holds, and real hosted responses; every held document remains in the all-strata recall and financial-total denominators. Unsafe nearest-neighbor, sharpened/Lanczos and binarized upscale probes on the prior 260px synthetic sample yielded empty or wrong monetary text; none was promoted as an accuracy recovery method.

A **new sixth unseen** synthetic corpus was frozen after this change (SHA-256 **f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef**). Its generator, images, raster PDF and frozen annotations are under ignored work/phase5a/make-holdout-v6.py and holdout-v6/. Real hosted responses and source evidence are under final-unseen-v6.json/.csv/.md and hosted-final-v6.log; the opt-in hosted runner is run-hosted-v6.js. Exact pinned hosted models remain docling:ocr for PDF primary, zai-org/GLM-OCR for the explicit PDF-page fallback, and lightonai/LightOnOCR-2-1B for images.

| Sixth corpus metric | Measurement |
|---|---:|
| Actual hosted document responses / quality rescan holds / provider errors | 3 / 1 / 0 |
| Line exact TP / FP / FN across **all** documents | 6 / 0 / 2 |
| **Overall** line precision / recall / F1 | 100% / 75% / 85.7% |
| **Overall** six exact-field precision / recall / F1 (each) | 100% / 75% / 85.7% |
| Correct exact item sums and stated totals, all documents | 3/4 each |
| Conditional eligible-quality line & all six fields P / R / F1 | 100% each, **only 3/4 documents eligible** |
| Conditional eligible-quality correct sums & stated totals | 3/3 |
| Source provenance / no-silent-correction | Passed |
| Human review required | 4/4 |

The degraded 260px image produced no hosted OCR call and zero inferred line items, intentionally preserving review status. The rejected two missing rows **still count as false negatives** in full-population recall. That is safe processing, but **not** a passing overall numerical accuracy evaluation. A machine-readable fail-closed assessment with both populations is available at work/phase5a/sixth-acceptance-gate.json, generated by phase5a-gate-report.js and protected by regression tests. It marks the all-strata numeric gate FAIL and independent production gate UNVERIFIED; it does not allow conditional scores to override either.

For independent production evaluation, the complete prerequisites, lawful processing requirements, stratified annotation instructions, approved sampling/threshold freeze, external qualification and audit sign-off are described in docs/phase5a-independent-validation-protocol.md. No independent reviewer, approved representative clinical billing corpus, or production security release has been provided, so **formally independently validated production OCR remains NOT VERIFIED**. Synthetic precision and a successful review workflow cannot replace that external evidence.

### Current cross-phase reproducibility record

With npm test files serialized using --test-concurrency=1 and the macOS TMPDIR canonicalized, the complete npm run verify command passed **258/258 tests**, 229 offline insurance assertions, syntax checks and deliverable verification. Real Chrome browser acceptance passed with the guided 5-case synthetic demo; native WebSocket shutdown in the standalone acceptance CLI was corrected so the command returns instead of retaining an event-loop handle. Final evidence: ignored work/phase5a/sixth-final-verify.log, sixth-browser-final.log and sixth-orbstack-final.log. These engineering checks do not independently validate medical OCR accuracy or replace qualified reviewer sign-off.

### Default-command verification without manual environment override

A narrow cross-platform Node test launcher, scripts/run-with-canonical-tmp.js, now resolves the temporary directory via fs.realpathSync before running the normal serialized test files. It does **not** weaken any production symlink/path guard. On the existing macOS device, **plain npm run verify** (no TMPDIR export) subsequently passed **261/261 automated tests**, deliverable verification and 229 offline insurance-intelligence assertions. Exact evidence is ignored work/phase5a/default-env-verify.log. Chrome acceptance and OrbStack smoke passed separately in sixth-browser-final.log and sixth-orbstack-final.log. The synthetic full-population OCR numeric gate still FAILS and independent real-document production approval remains UNVERIFIED.
