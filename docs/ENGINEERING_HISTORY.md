# Engineering and hackathon history (archived)

This is the previous long-form README, retained for technical context and historical results. Claims and test counts below are dated snapshots, not current release certification. For setup, current release posture, and quick navigation, use [the main README](../README.md).

---

Workflow: Indian families and claim advisors assemble reimbursement claims from paper bills, call recordings and WhatsApp-style messages.
Input: English, Hindi and Hinglish TXT, WAV, PNG and PDF files with policy schedules and payment history.
Action: Superlinked SIE extracts and matches evidence; deterministic rules build a source-linked JSON package and guarded, human-approved communication.
Proof: Five recorded hosted SIE cases (47/47 historical acceptance checks), exact source hashes, executable fictional policy clauses and regression tests.

# ClaimSathi

**Commercial readiness:** ClaimSathi is a design-partner pilot candidate; production use and real-patient processing remain blocked on independently validated real-bill accuracy and customer security/privacy/deployment approval. See the [commercial pilot kit](../docs/commercial-pilot-kit.md), [customer discovery worksheet](../docs/commercial-customer-discovery.md), and [readiness report](../docs/commercial-mvp-readiness-2026-12-03.md). A content-free operational pilot scorecard is available via `node scripts/evaluate-commercial-pilot.js <privacy-safe-pilot-json>`; it makes no OCR-accuracy or insurance-decision claim.

Superlinked has permission to republish this project as an example.

A voice-first, evidence-backed assistant for preparing Indian health insurance reimbursement claims. ClaimSathi organizes claimant-confirmed details and documents into a package for human review. It is not an insurer or TPA and never guarantees reimbursement.

## Hackathon — Infer-a-Thon (Track 1)

**Five historically hosted SIE synthetic cases passed 47/47 recorded checks** across PDF, PNG, WAV, TXT and English/Hindi/Hinglish. The shareable output and updated route-guard tests are separate from that historical run: insurer-directed drafts without an individual guard receipt are now withheld. This is **not** insurer coverage approval or production medical-data authorization.

The saved offline replay also reports a separate five-case result at **40/48, BLOCKED**. This is a different recorded result from the 47/47 hosted snapshot above; offline replay does not rerun hosted inference or update historical results. See [Goal 6’s run/evidence notes](../docs/hackathon-mixed-pdf-goal6-2026-12-03.md).

- [Submission-ready project description, comparison with ClaimBuddy, model architecture and demo evidence](../docs/hackathon-submission/CLAIMSATHI-SUBMISSION.md)
- [Three-minute demo narration and locally generated short video instructions](../docs/hackathon-submission/DEMO-SCRIPT.md)
- [Final organizer, GitHub, video and registration checklist](../docs/hackathon-submission/FINAL-SUBMISSION-CHECKLIST.md)
- [Final engineering verification results and remaining accountable actions](../docs/hackathon-submission/VERIFICATION-RESULTS.md)
- [Verified, synthetic five-case JSON preview](../docs/hackathon-submission/verified-recorded-demo-sample.json) — prepared from the ignored hosted evidence; no new SIE inference

A clean Git checkout bundles the **verified synthetic historical snapshot** in `public/hackathon-recorded-evidence.json`, so `/hackathon-demo.html` shows all five recorded cases without the key or private evidence folder. The page clearly marks the snapshot as historic—not live inference. Run `npm run hackathon:package` on the authorized evaluation machine to recheck the original hosted run, 15 source hashes, five JSON records, guard receipts and historical 47/47 checks. On a clean checkout without ignored `work/hackathon-final-evidence/`, the same command checks the pinned **public snapshot hash plus all 15 tracked fictional fixture hashes** and explicitly reports that original hosted-run files are absent. These two kinds of verification are not conflated. No paid SIE inference is triggered by viewing the demo.

## New: prospective actual-image OCR and source-versioned policy evidence

The latest ClaimSathi development checkpoint evaluates **real offline image OCR** rather than just historical SIE transcripts or invented OCR text rows. Local Apple Vision recognized **11/12 newly generated held-out fictional hospital-bill PNGs exactly**, including **51/57** exact line-description/amount pairs. The sole OCR failure (`1518 .00`) failed financial reconciliation and remained **held**, not silently repaired or approved. This does **not** measure new paid SIE inference or accuracy on real hospital photographs.

A separate, independently transcribed CC BY 4.0 **IndicDLP public English/Hindi text-block sample** (20 images) was tested using local Tesseract: **4.83% character error rate and 14.98% word error rate**. These are generic text crops, **not** real hospital bills or hosted Superlinked SIE performance.

Two new exact-version **fictional policy documents** and 15 authored questions test cited page evidence, exclusions, source-hash integrity, wrong-version refusal and contradictory home-oxygen terms. Results: **15/15 expected outcomes**, **zero** invalid source offsets or wrong-edition snippets, and one explicit contradiction hold. No real insurance coverage decision or actual payable amount is generated.

Open `http://localhost:3000/hackathon-demo.html` for the source image/OCR comparison and policy conflict review panel. Verify the pinned first-pass evidence offline with `npm run eval:prospective:verify` or check the real browser on a Mac using `npm run hackathon:browser:prospective`. [Full evaluation scope, provenance and limits](../docs/hackathon-submission/PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md). No private patient image was included, and no new paid provider calls were triggered.

## Previous v4: human reviewer corrections and unfamiliar fictional bill stress

The hackathon demo now supports a **source-preserving reviewer correction workbench** and a **16-case fictional OCR-text stress lab**, both local-only. A human can resolve an uncertain fictional `OR / PROC` category by documenting an exact invented policy clause, rerun the rules and acknowledge a new SHA-256 review digest before downloading synthetic JSON. The historical SIE OCR and original image remain immutable. **Human category attestation is not model confidence or actual policy coverage; an unsupported OCR amount edit cannot be exported.**

Sixteen newly authored fictional OCR text inputs test HTML/tab/Markdown tables, Hindi Devanagari digits, comma-grouped rupees, missing and inconsistent totals, repeated category caps and malicious text. **16/16 expected outcomes** include 12 deliberate holds; this measures **local parsing and refusal, not newly hosted SIE image OCR accuracy**. Fictional per-unit caps now refuse unverified quantities, and per-admission grouped caps require an explicitly specified source-order allocation rule.

Run `npm run hackathon:intake:verify` and (on a Mac with Chrome) `npm run hackathon:browser:review`. See [technical safety/evidence](../docs/hackathon-submission/REVIEW-AND-UNSEEN-INTAKE.md) and the [140.5-second, 26-scene v4 continuous browser walkthrough](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v4). The video displays real previously hosted SIE evidence and newly executed local rules; **no new paid hosted inference or outward messages** occurred.

## Connected SIE OCR → policy rules → human review (new)

The very first panel of [the judges' demo](http://localhost:3000/hackathon-demo.html) now **feeds the exact source-hashed OCR text from a previous hosted Superlinked SIE run directly into current, executable fictional policy rules**. It is a connected workflow over recorded hosted model output, not six manually entered invoice rows and not fresh billable inference.

- **Original photographed fictional hospital bill:** verified PNG SHA-256 and hosted SIE OCR text SHA-256; six invoice rows are parsed and reconcile to **₹28,000**.
- **Executable policy:** six source-linked fictional clauses, ₹1,000 deductible and 10% copay produce **₹19,710 illustrative for human review**. Actual insurer payable remains `null`.
- **Messy reference:** `OR / PROC` resolves *only* when the exact versioned fictional policy defines that alias. Without it, the same OCR data abstains; a version mismatch or source-hashed prior fictional settlement also holds.
- **Evidence viewer:** click a row to compare original synthetic image, historical OCR excerpt, selected clause and matching basis. No pixel bounding boxes were recorded; none are invented.
- **Approval gate:** a reviewer must acknowledge the evidence digest before downloading local synthetic JSON. No insurer dispatch, payment or newly unguarded message is sent.
- **Optional hosted rerun:** `npm run hackathon:sie:preflight` is a **zero-call dry run**. Exactly one possibly billed OCR call is available only to an operator who independently authorizes the expense and sets the SIE quote cap; **no new hosted run was executed here**.

Run `npm run hackathon:bridge:verify` for the 12 offline scenario/language combinations (4 decision states × English/Hindi/Hinglish). See [implementation and limitations](../docs/hackathon-submission/SIE-TO-POLICY-BRIDGE.md) and [machine-readable proof](../docs/hackathon-submission/source-to-policy-proof.json). The historical 5 SIE cases and 47/47 recorded acceptance checks remain separately verified.

## New for the December 7 hackathon submission

The [five-case SIE evidence viewer](http://localhost:3000/hackathon-demo.html) now also executes a **fresh local fictional policy-rule demonstration** every time you press a scenario button. This does **not** invoke SIE or claim to evaluate real insurance policies: the recorded five cases above remain the evidence for hosted Superlinked processing. The new step proves executable source-linked downstream decision logic over original fictional JSON source files—no retyping, with explicit uncertainty holds.

- **Complete fictional plan:** five invoice lines (₹24,600 total), five exact terminology/fictional-clause mappings, room cap, excluded attendant meals, ₹1,000 fictional deductible, then 10% fictional copay → **₹16,740 illustrative** amount. Actual insurer estimated/approved payable remains `null`. Every row includes an input and clause source SHA-256.
- **Policy unknown, unfamiliar line or prior settlement:** no illustration is produced. The agent asks for the missing policy or category evidence, or holds the suspected duplicate.
- **Language:** choose English, Hindi or Hinglish for a *draft preview only*. No actual external message is sent because a live SIE guard has **not** checked that fresh wording. Existing historical five-case messages were separately guarded when generated.

Run `npm run hackathon:fictional-policy` or open `/api/demo/fictional-policy?variant=complete&locale=hi` to reproduce executable, completely invented financial rules. The actual application still abstains from coverage decisions for real HDFC/Star/etc insurer plans.

**Frozen 42-case matching comparison:** `npm run hackathon:ablation` computes a no-new-inference, same-dataset comparison: lexical top-one matched **25/42 (59.5%)**, SIE dense top-one **36/42 (85.7%)**, SIE reranker **37/42 (88.1%)**, a **28.6 percentage-point lift over lexical**. All five reranker misses are published in `docs/hackathon-submission/matching-ablation.json`. This exposed synthetic benchmark is **not blinded independent medical/OCR validation**; neither raw model score nor alias match is a probability of coverage.

## Workflow

Workflow: Indian policyholders and insurance advisors manually prepare reimbursement claims and resolve insurer queries.

Input: Multilingual voice, text, hospital bill photographs, PDFs, insurance policies and claim history.

Action: ClaimSathi uses SIE to extract, match, verify and prepare evidence-backed reimbursement claim packages for human approval.

Proof: Structured records, source-linked decisions, financial reconciliation, guarded messages, approval logs and reproducible end-to-end evaluations.

**M1 status:** the no-key local demo remains available and the `m1-2026-11-30` tag is preserved. **Historical M2 hosted SIE evaluation:** five synthetic cases and 15 sources were processed; 21 extraction/date/arithmetic checks and 27 workflow checks passed. The exact alias baseline matched 6/6 categories; SIE ranking matched 5/6 (`RMO VIS CHG` was misranked). These small synthetic results are not general accuracy claims. The M3 delta adds source-bound policy identity and terminology-only expense suggestions; only the legacy HDFC profile retains the two claimant-confirmed date/member comparisons. It does not determine coverage, eligibility, premium status or claim outcome.

## Quick start

Requirements: a Docker-compatible engine with Compose. Kiri is one option for macOS and is currently beta.

The submission build was verified on macOS 15.6.1 arm64 with Kiri 0.3.0 beta. Its `kiri` Docker context was selected only for the smoke command; the default context was not changed. See G4 in `GATES.md` for the build and smoke evidence.

The Docker build context excludes `.env` files, mutable runtime claim data, evaluation artefacts, `work/` and insurer-form PDFs. The image includes the immutable, versioned policy and expense-catalog manifests and the application/browser runtime; persisted case data stays in a separate volume.

```sh
docker compose up --build
```

Open <http://localhost:3000>. If that host port is already occupied, run `CLAIMSATHI_HOST_PORT=3001 docker compose up --build` and open <http://localhost:3001>. No API key or `.env` file is required. `docker compose down` stops the demo; `docker compose down -v` also deletes its saved cases and files.

For development without Docker:

```sh
npm start
```

The interface and API are served together on port 3000. No key or SIE service is needed for the local demo. The app makes no inference calls unless you configure SIE.

## Try it

1. Select **Try a synthetic sample** to inspect a complete Hindi-language sample. All names, records and policy identifiers are invented.
2. Or select **Start a claim**, speak or type the hospitalization story, then add each file under its document category.
3. In local demo mode, review claimant-entered fields; scans are not OCR-processed. With configured hosted SIE, you can separately consent to OCR/transcription and review model suggestions. The only versioned policy checks compare claimant-confirmed policy dates and member names; they do not decide coverage.
4. Select **Check what’s ready**. Missing facts or document categories result in clarification; unsupported cases are held.
5. For a review-ready sample, tick the approval box and select **Approve & prepare package**.
6. After approval, download claim JSON, supporting-document index and a printable preparation sheet. For the exact legacy HDFC ERGO UIN `HDFHLIP25041V062425`, a partial official-form draft is available only after you download the insurer PDF and upload it as “Claim form” before approval. Export verifies its source SHA-256, 11-page count and matching schedule UIN. The PDF is not bundled because redistribution permission is unverified. Only claimant-confirmed values are overlaid; blank claimant, bank/KYC and hospital certification fields remain for their respective owners. No insurer submission occurs.

Browser microphone access requires HTTPS or localhost and user permission. Live transcription is off until the user checks the explicit browser-provider consent box; browser support varies. When unavailable, type the story and optionally attach a recording; the UI never labels an uploaded recording as transcribed.

## Modes

- **Local demo:** actual local case persistence and validation; no external AI, no keys, no outbound processing.
- **Synthetic fixture:** explicitly fictional sample with prefilled source documents and claimant-confirmed fields.
- **Configured SIE:** the server calls the configured SIE endpoint only after explicit consent. It supports OCR/transcription, typed extraction, embedding/reranking, and a multilingual Qwen3Guard message check. Only a valid `Safety: Safe` verdict is returned; unsafe, controversial, malformed or unavailable verdicts are held. This general safety guard does not verify insurance facts or coverage. This is not an insurer decision system.

### Hosted SIE (optional)

The hosted catalog endpoint is `https://api.superlinked.com`; use the models listed in the configuration section. The app makes requests only after explicit consent. Set `SIE_API_KEY` in the server process environment (never in browser code or a committed file), then start the server with `SIE_BASE_URL=https://api.superlinked.com`. Do not send real patient records without verifying the service's current data-handling terms. **The hackathon OCR pathway is Superlinked SIE-first and does not require Apple Vision.** Hosted defaults now use **`docling:ocr` for both images and PDFs**; previous LightOn hosted image inference failed provisioning. Every hosted image OCR request first checks live SIE model availability and a **nonbillable estimated-credit quote**, with a default maximum of **200 SIE credits/request**, bounded to 250 even if explicitly raised. Quotes that are missing, invalid or over the cap fail closed before inference. `SIE_OCR_IMAGE_MODEL` can deliberately pin a different hosted image model; no automatic paid fallback or retry occurs. Other hosted defaults include `fastino/gliner2-base-v1` for structured extraction, `openai/whisper-large-v3-turbo` for audio, `BAAI/bge-m3` plus `Qwen/Qwen3-Reranker-0.6B` for retrieval, and `Qwen/Qwen3Guard-Gen-4B` for message guarding. The provider records reported debit metadata if supplied, but billing after a failed dispatch may remain unknown. See [SIE-first hackathon OCR evaluation](../docs/ocr-sie-first-hackathon-2026-12-01.md).

## Synthetic M2 fixtures

`data/evals/m2/manifest.json` contains five fabricated scenarios and independent expected outcomes. It must not be included in model prompts. To regenerate the files on macOS, install Python 3.12 with ReportLab and Pillow, then run `python3 scripts/generate-m2-fixtures.py`; audio uses the system `say` and `afconvert` tools. The settlement panel compares amounts in integer paise and reports unexplained amounts for human review.

## Insurance intelligence (bounded M3)

The review layer adds a source-hash and UIN-bound policy inventory in `data/policies/manifest.json` and a terminology-only hospital expense catalog in `data/expense-catalog/catalog.json`. Identity is resolved from exactly one uploaded schedule and a matching claimant-confirmed UIN; multiple schedules/UINs or unresolved endorsements hold for review. The inventory identifies HDFC ERGO my: Optima Secure legacy (`HDFHLIP25041V062425`), its 2026 edition (`HDFHLIP26058V082526`), and Star Health Family Health Optima (`SHAHLIP26046V092526`). Only the legacy HDFC profile has two executable comparisons: claimant-confirmed dates and member-name strings. Nine additional financial rule definitions are source-linked **review contracts**, not executable coverage or payment rules. The other two editions are identified but have no executable policy-specific rules.

CGHS, PM-JAY and NRCeS sources seed terminology and document structure only. Expense categories remain suggestions requiring confirmation; aliases such as `RMO VIS CHG` do not determine coverage. Optional SIE ranking uses catalog candidates and remains a raw candidate score. Policy-clause retrieval is filtered to the resolved UIN and version, and cannot decide applicability. The UI's Hindi/English claim Q&A reads confirmed fields, missing-item records and the arithmetic audit; it does not call a generative model or calculate a payable amount. Unverified waiting periods, room limits, copays, deductibles, sublimits, exclusions, pre/post relationship, restoration and remaining balance stay unknown.

**Phase 1 financial rule contracts:** the exact legacy HDFC policy has nine *non-executable* financial assessment contracts in `data/policies/financial-rules-legacy.json`, bound to the official wording SHA-256, exact UIN, version, clause and printed pages. `financial-rule-definitions.js` validates registry identity and shows which schedule, hospital, historical settlement and qualified-review facts remain missing or unverified. The source-evidence API can anchor a claimant-entered value and literal excerpt to the uploaded file's ID, kind and SHA-256, then record a separate self-declared crosscheck. It cannot authenticate the document, validate reviewer credentials or establish clinical/policy applicability. Any newer UIN, endorsement or ambiguous schedule suppresses the legacy rule list; eligible/approved/payable amounts remain null. Detailed source mapping and Phase 2 requirements: [Phase 1 rule audit](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase1-rule-audit.md).

The offline synthetic evaluation uses named development and held-out manifests. The recorded run has 38 scenarios and 229 assertions; 20 scenarios are measured for their declared assertions and 18 are partially measured. It reports 5/5 exact expense aliases and three independent decimal-string arithmetic oracles. A separate hosted SIE terminology pilot on 42 synthetic held-out phrases reached 37/42 reranker top-1 (88.1%) and 42/42 recall@5; this misses the 95% top-1 target. A separate 36-query, source-mapped synthetic rule-contract retrieval benchmark reached 36/36 reranker recall@5 and 32/36 top-1 (88.9%). Its candidates are rule-title/scope paraphrases with official clause citations, not full policy wording; labels are not independently reviewed by an insurance professional and do not measure coverage or applicability. No coverage accuracy claim is made. Rule-specific behavior for unsupported terms remains unmeasured. See `data/evals/insurance-intelligence/results.json`, `data/evals/insurance-intelligence/sie-expense-results.json`, `data/evals/insurance-intelligence/sie-clause-results.json` and `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/`.

## Phases 5A, 5B, 7A and 8A — engineering status

These workstreams add foundations and browser-visible improvements. The current `npm run verify` passes **553/553 automated tests**, syntax and deliverable checks, and 229 offline assertions across 38 synthetic scenarios. Phase 5A bill review and Phase 5B exact-version retrieval UI/API are integrated. Phase 5B now has a persistent, source-hash-verified corpus path exercised with synthetic PDFs; no authorized production policy corpus is configured. Passing tests are engineering evidence rather than independent insurance, security or accessibility validation.

- **Phase 5A — claimant bill-review integration implemented; OCR quality blocked:** text bill parsing, claimant confirmation/correction and source-linked review are integrated, with original extracted values retained and discrepancies held. Synthetic OCR fixtures validate the evaluation harness only. No hosted OCR was called because `SIE_API_KEY`, `SIE_BASE_URL`, `SIE_OCR_PDF_MODEL` and `SIE_OCR_IMAGE_MODEL` were absent; no model accuracy or real-document evaluation is claimed. See [Phase 5A report](../docs/phase5a-document-intelligence.md).
- **Phase 5B — synthetic ingestion, persistent corpus and live exact-version retrieval implemented; production corpus and independent evaluation blocked:** PDF-byte, extracted-text and page hashes are distinct; verified corpus lookup survives restart and actual HTTP integration passed synthetic tests (4/4). Runtime without an authorized source corpus returns an evidence gap. No licensed policy text, source-rights evidence, OCR/layout reliability review or independent clause annotations exist. The >=95% clause recall target is unmeasured; synthetic labels are engineering fixtures only. See [Phase 5B report](engineering/phase5b-fulltext-policy-intelligence.md).
- **Phase 6 — controlled review UI implemented; domain approval blocked:** the artifact binds nine rule contracts and a separate arithmetic oracle. The UI now uses authenticated prepare/assign/submit/audit/profile routes for owner, administrator and assigned-reviewer views, keeps credentials pending, and binds assertions to artifact revision/hash. Static UI tests pass 5/5; backend route tests and authenticated browser QA are pending. Rule execution, coverage decisions and payable amounts remain disabled. See [Phase 6 controlled review report](engineering/phase6-controlled-expert-review.md).
- **Phase 7A — partially implemented; production security blocked:** OIDC Authorization Code + PKCE, secure sessions/CSRF, role/tenant/ownership checks, external-key AES-GCM storage, purpose-specific consent, owner-only export/delete and HMAC audit/retention foundations are implemented and tested. Local demo APIs remain unauthenticated but bind loopback by default and are synthetic-only. Real IdP, approved consent/retention policy, deployed browser review, shared session/audit operations, backup/key lifecycle and independent security/privacy review remain blockers. See [Phase 7A assessment](engineering/phase7a-security-assessment.md).
- **Phase 8A — partially implemented:** the UI adds a keyboard skip link, accessible upload-stage announcements, clearer accessible control names, and narrow-screen/focus/touch-target improvements. Actual headless Chrome acceptance passed for the synthetic source-review and export flow, including four local downloads, reload persistence and incomplete/locked-case rejection. Firefox, WebKit, screen-reader, rendered mobile review and screenshots remain outstanding. See [Phase 8A report](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase8a-ux-accessibility.md).

No phase adds automatic coverage, rejection or payable decisions. No real patient documents were used. Hosted OCR was called only on a fictional synthetic fixture with explicit consent (see the Phase 5/6 subsection below); no real patient document was transmitted and no claim was submitted. The security and privacy controls do not establish regulatory compliance or production readiness.

### Phase 5 and Phase 6 — selective retry, comparison and field-level verification

`ocr-retry.js` decides whether a second reading is justified before anything is sent: machine-readable triggers, a cheapest-progressing strategy ladder (`REPARSE_EXISTING_OCR` → `TARGETED_REGION_OCR` → `ALTERNATIVE_PAGE_OCR` → `HUMAN_RESCAN_OR_VERIFICATION`), and caps from `CLAIMSATHI_OCR_RETRY_MAX_PER_DOCUMENT`, `CLAIMSATHI_OCR_RETRY_MAX_PER_PAGE`, `CLAIMSATHI_OCR_RETRY_MAX_PAGES`, `CLAIMSATHI_OCR_RETRY_MAX_MS` and `CLAIMSATHI_OCR_RETRY_MAX_CROP_PIXELS`. `POST /api/claims/:id/retry-ocr` requires `processing_consent: true`, re-verifies the uploaded source hash, records model/latency/usage for every attempt, and shares the strict per-address inference window used by `sie-analyze` because it spends credits. `ocr-candidate-comparison.js` aligns rows only on identical normalised description **and** exact paise; `selected_proposal` and `confirmed_amount_paise` are always `null`, so a disagreement can never become a confirmed amount.

`bill-review.js` exposes a bounded per-row `field_status` vocabulary (`EXTRACTED_UNVERIFIED`, `LABEL_NORMALIZED`, `ARITHMETIC_CONSISTENT`, `OCR_CONFLICT`, `MANUAL_REVIEW_REQUIRED`, `CLAIMANT_CONFIRMED`, `CLAIMANT_CORRECTED`, `UNREADABLE_RESCAN_REQUIRED`, `SOURCE_NOT_LOCATED`), a document-level `grand_total_verification`, and a `reject` action for a row that is not on the bill. Rejection appends review history, is excluded from the claimant-reviewed sum, and never deletes or rewrites the stored extraction. The UI opens the original upload through an authorised same-origin route (PDF/PNG/JPEG only, `no-store`, `nosniff`, `frame-ancestors 'none'`, no CSP weakening) and shows any retained second reading as escaped raw text. The retry, comparison and verification logic is covered by 37 focused tests across four suites, and `npm run security:verify` (47/47) plus headless Chrome acceptance pass.

Hosted evidence on the fictional synthetic fixture `work/ocr-upgrade/sie-hackathon-original-synthetic/original-indian-hospital-bill.png`, with explicit consent and `docling:ocr`: three calls of 186.000000 credits each. The primary reading had no usable text; one bounded retry recovered 1 631 characters. After the currency-suffixed column headings (`Unit INR`, `Amount INR`) became recognised column names, the same candidate text (sha256 `8936198c…`) parses deterministically to 8 rows and an exact stated total of ₹18,000.00 (1,800,000 paise); the identical text produced zero structured rows before that parser fix. This is one synthetic page, not an accuracy measurement.

**Phase 5/6 engineering re-verification (2026-12-01):** A real `sharp` crop and selected-page Poppler raster operate in the Alpine Docker image; `npm run docker:smoke` now exercises both. `npm run browser:source-highlights` verifies local PDF.js rendering on rotated PDFs and PNG overlays. The new offline API integration `test-ocr-phase56-api-retry.js` processes a four-page synthetic PDF, targets its verified physical page 4 with an injected fake alternate model and blocks a simultaneous duplicate, without touching the primary OCR or incurring credits. Review updates have source/extraction/review revision conflict checks and reject concurrent stale writes. For an **offline, nonbillable** configuration-only readiness check run `npm run preflight:ocr-retry`. It requires an explicitly pinned alternative model and operator-approved cap from `.env.example` to pass. A successful preflight does **not** establish live provisioned OCR, bbox conventions, privacy rights, accuracy, or available credits. See [Phase 5/6 engineering completion report](../docs/ocr-phase5-6-engineering-report-2026-12-01.md). **New hosted retry and independent Indian-bill accuracy gates remain open.**

### SIE evidence pass — redaction, classification, grounding, translation, duplicates

`POST /api/claims/:id/sie-enrich` runs four independent SIE models over one already-consented bill and stores their output as evidence only. It requires `processing_consent: true`, re-verifies the uploaded source hash, sits in the strict inference rate-limit window, and never adopts a value:

- **PII redaction** (`superlinked/pii-redact`) — the 384-token model is applied in contiguous ~1 200-character windows and every span is shifted back to absolute offsets, so a name in the last window of a long bill cannot be missed. Redaction produces a working copy; the stored extraction is untouched.
- **Document classification** (`knowledgator/gliclass-instruct-large-v1.0`) — a suggested kind can only agree with or contradict the declared kind. A contradiction is surfaced for confirmation and never reclassifies the document.
- **Visual field grounding** (`google/owlv2-base-patch16-ensemble`) — candidate boxes for grand total, patient name, hospital name and bill date, converted once from pixel geometry to clamped fractions against dimensions read from the uploaded bytes. They are drawn as dashed, labelled candidate areas on the original image, distinct from the solid geometry-verified OCR highlight.
- **Translation** (`tencent/Hy-MT2-1.8B`) — opt-in per request because a hosted cold start was measured at ~100 s. One batched call, paired by line only when the model returns the same line count; the original line is always kept and an unaligned answer is reported as unverified instead of being split by guesswork.
- **Semantic duplicate charges** (`BAAI/bge-m3`) — row descriptions are embedded in one call and near-identical pairs are listed for the claimant. Nothing is merged, removed or marked payable.

Measured on the fictional synthetic fixture with hosted SIE: classification `hospital bill` (confidence 1.0, matches the declared kind), 45 candidate field areas (hospital name at the top of the page, grand total around 30 % down), zero duplicate pairs on a one-row bill, redaction 0 spans because the fixture deliberately contains no personal data. A separate 2 591-character synthetic bill with a name, phone and email in its final window produced 3 redacted spans across 3 windows with the name absent from the redacted copy. Total enrichment cost for that pass was about 30 credits.

## Phase 4B — review-gated expense terminology and clause retrieval

`workflow-evaluator.js` recognizes invoice row numbers and amount-like numeric suffixes, optionally marked with a currency symbol, without overwriting the original source line. Plain trailing integers can also be room/model identifiers; the result therefore remains a human-confirmed suggestion. `expense-selection.js` accepts exact catalog aliases or agreement between dense and reranking top-one suggestions; otherwise it flags a human terminology hold. These are **unverified suggestions**, never coverage or insurer payment decisions. Run `npm run audit:expense-selection` to reproduce a **post-hoc diagnostic** on the already inspected 42-case frozen historical SIE set. It gives 34 correct suggestions out of 37 selected (91.9% selective precision), holding five for review, but only 34/42 all-case coverage and **not** a fresh independent held-out accuracy improvement. The historical hosted top-one remains **37/42 (88.1%)**, below the 95% gate. See [Phase 4B expense audit](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4b-expense-selection.md).

A separate `policy-clause-retrieval.js` source-isolated candidate pool of two reviewed comparisons and nine legacy HDFC financial rule contracts is evaluated using 36 frozen synthetic source-mapped questions. Its saved hosted run reports **36/36 relevant IDs at top five** and **32/36 top-one**, without transmitting gold labels. This is **rule-contract retrieval**, not complete wording retrieval, a qualified insurance annotation, or applicability assessment. See [Phase 4B clause retrieval](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4b-clause-retrieval.md).

## Safety and limitations

- No insurer or TPA integration, claim submission, payment, clinical judgment, settlement estimate or coverage promise.
- In no-key local demo mode, photos/PDFs are stored but not OCR processed. SIE suggestions are never automatically treated as claimant-confirmed facts.
- Only two reviewed HDFC ERGO legacy-profile checks make policy-record comparisons: claimant-confirmed patient/member names match, and claimant-confirmed hospitalization dates fall within the entered schedule period. A separate initial 30-day Excl03 screen flags only the wording's calendar window for this exact legacy UIN and routes all cases for exception review; it does not adjudicate waiting periods, premium receipt, medical necessity, room limits, exclusions, sub-limits, co-payment, deductibles or coverage balance, and does not decide eligibility or claim outcome. Other source-identified policy versions have no executable rule profile. Unknown or unsupported policy versions and unresolved endorsements are held. The insurer-form draft is limited to exact legacy UIN `HDFHLIP25041V062425`; it leaves unknown values, non-English text, bank/KYC fields, the insured's signature and hospital sections blank. It must not be used for newer UIN `HDFHLIP26058V082526`.
- Data is written to the local `data/` directory in plain files with restrictive local permissions; this is a demonstration, not production-grade encrypted storage. Do not use real patient records on an exposed or shared machine. Do not bind the demo port to an untrusted network.
- A live browser speech-recognition implementation may use browser-vendor services according to browser settings. This build does not send audio to ClaimSathi's backend for inference.
- HDFC ERGO's official download pages expose a legacy my: Optima Secure wording and claim form that both carry UIN `HDFHLIP25041V062425` (the form prints a February 2021 version). Its newer product information statement carries UIN `HDFHLIP26058V082526`; ClaimSathi will not pair the legacy form with that newer UIN. The supported form export requires a user-uploaded, exact-hash source PDF, matching schedule UIN and package approval; it is a partial draft, not an insurer decision or submission. G4 passed with Kiri 0.3.0 beta on host port 3000; the default Docker context was unchanged. G6 pricing comparability, G13 event reuse/cross-submission eligibility and G14 form redistribution permission remain open; the official PDF is not bundled. See `GATES.md`, `.relay/specs/2026-11-30-claimsathi/landscape.md` and `assets/insurer-forms/README.md`.

## Project layout

- `server.js` — HTTP entry point: security, rate limiting, persistence, static files, and the non-claim routes.
- `claim-routes.js` — every `/api/claims/:id[/<action>]` route. A frozen `ACTION_HANDLERS` table maps method + action to one named `handle…` function, so each route can be read, reviewed and tested on its own. Returns `null` when nothing matched, which lets `server.js` continue routing. The server helpers arrive through an explicit `deps` object; `authRuntime` is read through a getter because it is assigned after startup.
- `insurer-form.js`, `policy-rules.js`, `workflow-evaluator.js` — validation, source-bound policy identity checks, expense terminology review and UIN-gated official-form draft export.
- `eslint.config.js` — correctness-only lint gate (`no-undef`, `no-redeclare`, `no-dupe-keys`, `no-unreachable`, `no-fallthrough`). Style is intentionally not enforced. `npm run lint` runs it; `npm run verify` includes it.
- `public/` — responsive UI, browser voice capture and export helpers.
- `assets/insurer-forms/README.md` — provenance for the user-downloaded HDFC ERGO legacy claim form; no insurer PDF is bundled.
- `data/` — runtime case files (ignored by Git).
- `.relay/specs/2026-11-30-claimsathi/` — product plan, research, schemas and milestones.
- `data/policies/` and `data/expense-catalog/` — versioned policy-source inventory and source-attributed expense vocabulary.
- `test-e2e.js` — API lifecycle, validation, approval and isolation checks.

## Confirmed line-item ledger (arithmetic only)

The additive `POST /api/claims/:id/financial-ledger` endpoint accepts claimant-confirmed, source-linked hospital bill lines and checks their sum against the claimant-confirmed bill total. It does **not** extract or independently verify the entered item prices against the uploaded document, establish eligible expenses, determine claim settlement, or infer remaining insurance benefits. Only previously uploaded `hospital_bill` document IDs can be referenced; an approved case cannot be changed.

Example JSON body, after creating a case and uploading its bill (replace `<uploaded-bill-document-id>` with the response's actual ID):

```json
{
  "confirmed_line_items": [
    { "id": "EXP-001", "description": "OT CHGS", "amount_rupees": "1200.00", "source_document_id": "<uploaded-bill-document-id>" },
    { "id": "EXP-002", "description": "RMO VIS CHG", "amount_rupees": "300.00", "source_document_id": "<uploaded-bill-document-id>" }
  ],
  "requested_reimbursement_rupees": "1500.00",
  "prior_reimbursement_rupees": "100.01"
}
```

All calculations use integer paise. The response includes reconciliation issues, explicit nulls for unknown coverage/admissibility/remaining benefits and `preliminary_estimated_payable_paise: null`. A matching total means **only** that the submitted line amounts add up; it is not a verified hospital invoice or reimbursement outcome. The insurance panel displays this arithmetic separately from expense terminology and policy clauses.

## Phase 2 — hypothetical financial arithmetic (not an insurer calculation)

The additive `POST /api/claims/:id/financial-scenario` route simulates **caller-selected arithmetic assumptions only** for the verified legacy HDFC ERGO schedule identity. It requires explicit acknowledgment, a source-ID/SHA-256-matched uploaded hospital bill for the starting amount, and an uploaded policy schedule for each permitted operation (CAP, DEDUCTIBLE or COPAY). This is not a claim estimate and the caller-specified values, source contents, application of the rule and order remain unverified. Unmatched UINs, endorsements, invalid/missing source hashes, unsupported operations and invalid decimal amounts are held. Approved cases cannot be modified.

Example synthetic request (replace source identifiers and hashes with actual uploaded ones):

```json
{
  "acknowledge_hypothetical_only": true,
  "base_rupees": "1000.00",
  "base_source": {"document_id": "<bill-id>", "source_sha256": "<bill-sha256>"},
  "stages": [
    {"operation":"CAP","rule_id":"HDFC-OS-FIN-ROOM-01","amount_rupees":"800.00","source":{"document_id":"<schedule-id>","source_sha256":"<schedule-sha256>"}},
    {"operation":"DEDUCTIBLE","rule_id":"HDFC-OS-FIN-AGG-DED-01","amount_rupees":"100.00","source":{"document_id":"<schedule-id>","source_sha256":"<schedule-sha256>"}},
    {"operation":"COPAY","rule_id":"HDFC-OS-FIN-COPAY-01","rate_percent":"10.00","source":{"document_id":"<schedule-id>","source_sha256":"<schedule-sha256>"}}
  ]
}
```

The response's **illustrative** arithmetic remainder is 63,000 paise. This is NOT a covered, admissible or payable amount. All insurer-payable/approved fields stay `null`. The response lists every assumption, input provenance and material unknown. Stored hypothetical results are invalidated whenever claim facts or uploaded evidence change. The 15 synthetic arithmetic oracles in `data/evals/financial-scenario-oracles.json` are not evidence of insurance correctness or general AI accuracy. For the full audit and restrictions, read [Phase 2 verification](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase2-arithmetic-verification.md).

## Phase 3 — source-linked financial input review

The `POST /api/claims/:id/source-evidence` endpoint accepts a single claimant-acknowledged financial input from a Phase 1 source contract with `fact_key`, `value`, `source_quote`, `source_document_id`, `source_sha256` and `claimant_acknowledged: true`. It checks that the **literal** claimed value appears in the quoted text, that the quote appears in saved text for the same uploaded document, that its document kind and ID match the contract, and that the persisted file bytes still match the recorded SHA-256. Plain text uploaded by a claimant is not authenticated; an OCR excerpt is marked as model-extracted and unverified. An image/PDF with no available text is held, not guessed.

The separate `POST /api/claims/:id/source-evidence-review` route requires `fact_key`, current `record_id`, a `decision` of `matches_source` or `disputed`, a self-declared `reviewer_role` and a meaningful `reviewer_note`. These are explicit **human crosschecks**, not independent expert/insurer validation. The review UI supports both steps and shows matched/uploaded/OCR evidence origin and remaining missing inputs. Uploaded document changes and policy identity changes refresh readiness; a changed UIN revokes the previous source-fact context. Source edits invalidate earlier hypothetical financial arithmetic.

**No user can mark qualified insurance sign-off via these endpoints.** All coverage, admissible and payable fields remain unknown; a source match merely locates a string in an uploaded file. See [Phase 3 evidence and code audit](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase3-evidence-review.md) for tests and provenance limitations. The separate Phase 1 co-payment page reference was subsequently corrected and committed.

## Legacy waiting-period evidence screen

The original HDFC ERGO Optima Secure wording (UIN `HDFHLIP25041V062425`, printed page 30, clause C.1.c, Excl03) includes a 30-day illness waiting-period provision with an accident exception, a continuous-coverage condition and enhanced-sum-insured treatment. `waiting-period.js` now supplies a **non-adjudicative screen** for this exact policy version only. Enter `first_policy_commencement_date` (`YYYY-MM-DD`), `treatment_cause` (`illness` or `accident`), and confirmed `admission_date` through `POST /api/claims/:id/answers`, then `POST /api/claims/:id/process`. The response contains `waiting_period_screen` with source URL, SHA-256, clause, printed page, calendar window, exceptions needing verification and explicit nulls for insurer decision/payable amount. The UI presents this screen without changing the M1 document-completeness approval gate. Dates and treatment cause remain claimant-entered and **not independently verified**; never interpret this screen as a claim rejection or approval.

## Insurance intelligence verification (2026-11-30)

The additive insurance engine exposes source-linked nonbinary `expense_assessments` with original bill descriptions, terminology candidates, evidence and next actions. Identified terminology does **not** establish a covered item, and item amounts and policy references remain `null` when not independently verified. The latest integrated verification passed 153/153 tests, syntax and deliverable checks, plus 229 offline assertions across 38 synthetic scenarios (20 measured for declared assertions and 18 partially measured). Separate hosted SIE benchmarks measured expense terminology (reranker top-one 37/42, 88.1%) and source-linked rule-contract retrieval (reranker recall@5 36/36); neither result establishes coverage or qualified policy interpretation. See [insurance intelligence limitations](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/limitations.md) and the Phase 4B evaluation reports.

## Verification

```sh
npm run verify
node scripts/check-compose.js
npm run browser:acceptance  # requires installed Google Chrome, synthetic cases only
```

The browser acceptance test uses **actual headless Google Chrome** and the real local ClaimSathi UI. It checks claimant source-quote recording and crosscheck, explicit approval-checkbox gating, four downloaded local package files and their contents, reload persistence, and blocked approval/export for an incomplete claim. It launches its own local server and isolated temporary claim folder and does not call hosted SIE or insurer systems. The optional insurer-specific PDF form, browser microphone, and Safari/Firefox/mobile flows are not covered by this Chrome acceptance test. The test exits nonzero if Chrome is absent; set `CLAIMSATHI_CHROME` to a Chrome executable path if needed. See [Phase 4A browser evidence](../.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4a-browser-acceptance.md).

`npm run verify` runs syntax checks, the correctness lint gate, local API/provider/workflow/insurer-form/policy-rule tests, deliverable validation, and the deterministic synthetic insurance-intelligence scorer. `npm run eval:insurance-intelligence` writes `data/evals/insurance-intelligence/results.json`; it does not call SIE. `node scripts/check-compose.js` validates Compose configuration. The historical hosted run in `data/evals/m2/results.json` reports 2,249 credits across 39 metered requests; the balance was not queried. `npm run sie:guard-smoke` and `npm run sie:app-smoke` make real hosted calls with synthetic inputs when a key is configured. A Docker daemon is required to build and run the container. The 2026-11-30 no-key smoke passed with `DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke`; it exercised `/api/health`, homepage, `/api/demo` and `/financial-ledger`, and removed the temporary Docker project. Static policy and expense catalogue manifests are baked into `/app/data`; case storage is a separate volume at `/app/runtime`. This prevents a runtime volume from hiding verified source manifests. The default Docker context was unchanged.

To inspect API health: `curl http://localhost:3000/api/health`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Container/local HTTP port |
| `CLAIMSATHI_HOST_PORT` | `3000` | Optional Compose host port; useful when port 3000 is occupied |
| `DATA_DIR` | `./data` | Local case/document storage |
| `SIE_BASE_URL` | blank | Optional local or remote SIE endpoint; blank disables SIE |
| `SIE_API_KEY` | blank | Optional server-side bearer key for a remote endpoint |
| `SIE_EXTRACTION_MODEL` | `fastino/gliner2-base-v1` | Structured document-field suggestions |
| `SIE_EMBEDDING_MODEL` | `BAAI/bge-m3` | Dense retrieval |
| `SIE_RERANKER_MODEL` | `Qwen/Qwen3-Reranker-0.6B` | Candidate reranking |
| `SIE_TRANSCRIPTION_MODEL` | `openai/whisper-large-v3-turbo` | Audio transcription |
| `SIE_GUARD_MODEL` | `Qwen/Qwen3Guard-Gen-4B` (hosted) | Multilingual safe/unsafe/controversial message check |

## Research and data provenance

The workflow references HDFC ERGO reimbursement instructions and document checklist as insurer-specific examples, not universal rules. The market landscape records first-party competitor prices and links checked on 2026-11-30; the ten-comparable-price gate remains open because the published offers differ in scope and some prices are unavailable or conditional. See `.relay/specs/2026-11-30-claimsathi/landscape.md` and `data.md` for sources, verification dates, UIN matching and unresolved verification. The demonstration and evaluation fixtures are synthetic. No scraped or real patient data is included.

## License

MIT. See [LICENSE](../LICENSE).


## Hackathon five-case evidence runner (2026-11-30)

The synthetic-only five-case walkthrough is at `/hackathon-demo.html` in **local-demo** mode. To generate fresh evidence with actual configured hosted SIE, run `npm run demo:hackathon`. It uploads the existing fixtures in `data/evals/m2/` through the real HTTP app, uses consent-gated inference, records guarded messages and typed JSON, tests hold/approval constraints, and writes observed (not hard-coded) results into ignored `work/hackathon-final-evidence/run-*/`. The presentation labels the results **Recorded hosted evaluation** and does not trigger inference just by viewing the page. Run `npm run verify`, `npm run security:verify`, `npm run browser:acceptance`, `npm run compose:check`, and `npm run docker:smoke` separately for evidence. Use OrbStack for Docker.

The app now moves claim Q&A server-side and uses `outgoing-message-guard.js` to hold dynamically personalized responses if Qwen3Guard cannot explicitly approve them. Structured typed records use integer-paise strings; matching records retain raw model scores as *uncalibrated*, never probabilities. This is a **review aid**, not an insurer coverage or payable decision; no claim is transmitted or paid automatically. See [the evidence-based hackathon audit](../docs/hackathon-final-requirements-audit.md) for current PASS/PARTIAL/BLOCKED findings. Previous historical synthetic evaluation is not proof of the new five-case HTTP runner. Consent and secret handling are unchanged; never copy `.env.local` into evidence.

### Phase 1 SIE structured-bill parsing (hackathon engineering completed)

The Superlinked SIE `docling:ocr` hosted image/PDF engine feeds `ocr-pipeline.js`, whose review-only `structured_proposal.line_items` stores source-linked charge rows and whose `sie_financial_summaries`, `sie_section_subtotals`, `sie_charge_reconciliation`, and `sie_settlement_reconciliation` expose INR financial checks. This is **not Apple-dependent** and is not a second paid model call: deterministic parsing handles `Billing Heads`, `Quantity/Days`, `Rate`, `Amount` and `Net Amount`, sectioned subtotal rows, printed deposit/discount/payment lines, and exact integer paise comparisons. Missing values and inconsistencies are held for human review, not automatically replaced. See `docs/ocr-phase1-sie-structured-parser-closure-2026-12-01.md` for tests, safety limitations, and the formal acceptance gap. The real-crop SIE benchmark remains 16/26 selected item matches and 7/10 selected financial summaries under a single-reader subset, **not** a production-accuracy certification.

### Production hardening (not a production release)

`docker-compose.yml` is **synthetic demo only**. `docker-compose.production.yml` is an **undeployed OIDC/HTTPS-only template** with external encrypted storage/audit keys, protected TLS/OIDC secret files, and SIE Docling OCR. Production Node startup now refuses demo mode and a demo network bind. Hosted **image and PDF** OCR use model/quote preflight and bounded credits; unpriced hosted PDF raster backups are blocked. Check configuration and pinned evidence using `npm run preflight:production -- phase1-production-deployment-preflight-v2 phase1-production-gate-v8` (expected **nonzero exit** until all release gates are independently cleared). `npm run test:portable` runs CI-safe offline tests without the three restricted historical evidence replays under ignored `work/`; `npm run verify` remains the complete local replay suite. This build is **not approved for real-patient production traffic**. Full limitations and nine independent blockers: `docs/ocr-phase1-production-hardening-2026-12-01.md`.

### Phase 2 interactive hypothetical arithmetic (2026-12-01)

The existing exact-paise, assumption-only CAP/DEDUCTIBLE/COPAY engine is now available from the **Insurance intelligence** claim review panel under **Phase 2 · Try hypothetical financial arithmetic**. It appears only for an unlocked claim with supported legacy UIN and both an uploaded bill and policy schedule. The user manually types all values, chooses a hypothetical order, explicitly acknowledges that it is **not an insurance estimate**, and submits a source-ID/SHA-256-pinned request to the existing endpoint. **No SIE OCR or policy document amount prefills the calculation**, and no additional hosted model call is made. Stored figures show INR amounts but cannot be interpreted as insurer eligibility, admissibility, remaining benefits or payable compensation. UI checks and acceptance boundaries: `docs/phase2-assumption-workflow-2026-12-01.md`. The earlier Phase 1 OCR production release remains blocked independently.

### Phase 3 and Phase 4 hardening — 2026-12-01

The Phase 3 claimant quote/value review and human crosscheck now reject partial-value evidence matches and flag stale or changed source text before another crosscheck. The Phase 4 SIE clause candidate pool and claimant screen keep only the **exact supported policy edition's source URL and SHA-256**, and hide previously ranked candidates after identity drift. Scores are uncalibrated ranking numbers, not probabilities or insurer decisions. The previously implemented Phase 4A browser acceptance and Phase 4C/D frozen blinded-review scaffolding remain available. However, **formal Phase 4 completion is blocked**: the historical hosted expense top-1 is 37/42 (88.1%) on exposed synthetic data, and independent blind reviewer/accuracy evidence has not been supplied. See `docs/phase3-4-engineering-and-acceptance-2026-12-01.md`. This update did not spend SIE credits or approve real patient production processing.

### Verified public-data preparation for Phases 2–4 (2026-12-01)

`data/policies/public-reference-registry-2026-12-01.json` now records **7 locally downloaded/hash-and-UIN-verified official insurer/government PDFs** without committing those copyrighted PDFs. `npm run research:public-phase2-4 -- v2` can create a new, ignored and create-only audit from already present publisher PDFs; private `work/public-phase2-4/public-terminology-v1.json` contains **1,988 CGHS and 943 PM-JAY source-linked, unreviewed procedure/term candidates** with **no tariff amounts or insurer benefit rules**. `npm run research:fictional-indian-bills` generated 36 original **clearly fictional** Indian-style invoice PNGs with 288 computed charge rows and 144 named monetary fields, under `work/public-phase2-4/synthetic-indian-bills-v1/` with hash-pinned generator-known truth, separate from independent gold. An existing 84-case blind Phase 4 manifest was fingerprinted, **not auto-labelled**. Hugging Face medical OCR images were not imported because the dataset card currently lacks a clear reuse license; IndiaClaimGuard is research-only metadata here. **No additional SIE inference, real patient processing, or independent reviewer attestations took place.** Reviewers must actually provide identity/competence checks, blind labels and signoff before frozen SIE scoring; the 95% top-1 Phase 4 gate and Phase 1 production gate stay blocked. Complete sources and human next steps: `docs/phase2-4-public-data-and-reviewer-handoff-2026-12-01.md`.

## Six-day hackathon judge experience — December 2, 2026

ClaimSathi now opens a five-step claimant journey (**Story → Documents → Check → Review → Local Package**) with an accessible progress indicator, one next action, Hindi/Hinglish/English language choices, and typed fallbacks for microphones. The activity timeline reflects **recorded model and local rule actions only**, never invented internal reasoning. Missing policy versions, unreadable scans, unavailable SIE inference, duplicate settlements, unexplained balances and unsafe/unguarded messages have explicit next steps. The original server consent, source review and insurer/nonpayment protections remain in force.

The judge walkthrough at `/hackathon-demo.html` now has a short guided path, a source-based six-checkpoint model-action trace, and direct links to four uncertainty challenges. It labels the frozen hosted SIE evidence as **historical (47/47)** and withholds the old insurer draft. A **separate** authorized fresh hosted synthetic test passed **48/48** with independent claimant/insurer guard receipts. See [live test evidence](../docs/hackathon-submission/LIVE-SIE-RECHECK-2026-12-02.md). Neither number is real-patient production acceptance.

A new **26-scene, continuous narrated local Chrome recording** and ZIP containing a standalone static historical-evidence demo are stored under ignored `work/`. This static package has no backend or SIE key and is suitable for upload to an HTTPS static host, but **has not been publicly deployed**.

```sh
npm run hackathon:judge:preflight      # local package safety, no inference
npm run browser:acceptance            # real Chrome claim journey and judge path
npm run hackathon:judge:static:browser # real Chrome static-only evidence, zero APIs
npm run hackathon:video:v5:preflight  # recording instructions, no new call
npm run hackathon:judge:static:package # explicitly build a new local ZIP
```

See [the six-day engineering handoff](../docs/hackathon-submission/JUDGE-UX-AND-SIX-DAY-PLAN-2026-12-02.md), [judge pitch and architecture](../docs/hackathon-submission/JUDGE-PITCH-V5.md), [safe static deployment instructions](../docs/hackathon-submission/DEPLOY-STATIC-JUDGE-AND-SAFETY.md), and [blank three-person usability worksheet](../docs/hackathon-submission/USABILITY-TEST-TEMPLATE.md). No real users have yet supplied feedback, and no organizer submission or public hosting was performed.

### OCR upgrade research and safe high-detail PDF rendering — 2026-12-02

The OCR pipeline now has an opt-in **3,200px PDF detail raster profile** while retaining the original 1,600px default and 8-million-pixel decoded-image cap. This is particularly helpful for tiny text rendered from vector PDFs; it does **not** recover missing data from blurry photographs. Model inference remains consent-/budget-gated and source-linked. Audit fields preserve physical page, profile, resolution and source/image hashes.

Enable only for already authorized synthetic-demo work: `CLAIMSATHI_OCR_RETRY_DETAIL_RASTER=1` for a separately approved, independent-model *selective PDF retry*, or `CLAIMSATHI_OCR_PDF_RASTER_DETAIL=1` alongside the already opt-in quoted `SIE_OCR_PDF_RASTER_PRIMARY=1`. **Neither flag initiates SIE calls on its own; no new hosted inference was performed for this upgrade.**

OCR layout parsing also recognizes narrowly allowlisted **Hindi hospital bill table headings and totals** without changing source digits or bypassing human review. A local synthetic 5.1-point A4/Tesseract sensitivity test increased exact amount-string recognition from **6/18** (1,600px) to **18/18** (3,200px) in that generated sample, **not a real-hospital accuracy claim**.

```sh
npm run eval:ocr:local-raster                 # optional Tesseract + Poppler, synthetic-only
node --test test-ocr-research-improvements.js # source, Hindi, page/raster, budget gates
```

For current model choices (PP-OCRv6 English, dedicated PP-OCRv5 Hindi/Devanagari, PaddleOCR-VL and other challengers), independent medical-bill accuracy gates and reproducible limitations, see [December OCR research](../docs/ocr-research-and-upgrade-2026-12-02.md).
