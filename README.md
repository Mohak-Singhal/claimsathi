# ClaimSathi

A voice-first, evidence-backed assistant for preparing Indian health insurance reimbursement claims. ClaimSathi organizes claimant-confirmed details and documents into a package for human review. It is not an insurer or TPA and never guarantees reimbursement.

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

The hosted catalog endpoint is `https://api.superlinked.com`; use the models listed in the configuration section. The app makes requests only after explicit consent. Set `SIE_API_KEY` in the server process environment (never in browser code or a committed file), then start the server with `SIE_BASE_URL=https://api.superlinked.com`. Do not send real patient records without verifying the service's current data-handling terms. Hosted defaults use `fastino/gliner2-base-v1` for structured extraction, `lightonai/LightOnOCR-2-1B` for images, `docling:ocr` for PDFs, `openai/whisper-large-v3-turbo` for audio, `BAAI/bge-m3` plus `Qwen/Qwen3-Reranker-0.6B` for retrieval, and `Qwen/Qwen3Guard-Gen-4B` for message guarding. Audio transcription uses the configured hosted SIE model. The guard is multilingual, but only synthetic checks have been run; the result file records exact verdicts, latency and debit metadata when returned.

## Synthetic M2 fixtures

`data/evals/m2/manifest.json` contains five fabricated scenarios and independent expected outcomes. It must not be included in model prompts. To regenerate the files on macOS, install Python 3.12 with ReportLab and Pillow, then run `python3 scripts/generate-m2-fixtures.py`; audio uses the system `say` and `afconvert` tools. The settlement panel compares amounts in integer paise and reports unexplained amounts for human review.

## Insurance intelligence (bounded M3)

The review layer adds a source-hash and UIN-bound policy inventory in `data/policies/manifest.json` and a terminology-only hospital expense catalog in `data/expense-catalog/catalog.json`. Identity is resolved from exactly one uploaded schedule and a matching claimant-confirmed UIN; multiple schedules/UINs or unresolved endorsements hold for review. The inventory identifies HDFC ERGO my: Optima Secure legacy (`HDFHLIP25041V062425`), its 2026 edition (`HDFHLIP26058V082526`), and Star Health Family Health Optima (`SHAHLIP26046V092526`). Only the legacy HDFC profile has two executable comparisons: claimant-confirmed dates and member-name strings. Nine additional financial rule definitions are source-linked **review contracts**, not executable coverage or payment rules. The other two editions are identified but have no executable policy-specific rules.

CGHS, PM-JAY and NRCeS sources seed terminology and document structure only. Expense categories remain suggestions requiring confirmation; aliases such as `RMO VIS CHG` do not determine coverage. Optional SIE ranking uses catalog candidates and remains a raw candidate score. Policy-clause retrieval is filtered to the resolved UIN and version, and cannot decide applicability. The UI's Hindi/English claim Q&A reads confirmed fields, missing-item records and the arithmetic audit; it does not call a generative model or calculate a payable amount. Unverified waiting periods, room limits, copays, deductibles, sublimits, exclusions, pre/post relationship, restoration and remaining balance stay unknown.

**Phase 1 financial rule contracts:** the exact legacy HDFC policy has nine *non-executable* financial assessment contracts in `data/policies/financial-rules-legacy.json`, bound to the official wording SHA-256, exact UIN, version, clause and printed pages. `financial-rule-definitions.js` validates registry identity and shows which schedule, hospital, historical settlement and qualified-review facts remain missing or unverified. The source-evidence API can anchor a claimant-entered value and literal excerpt to the uploaded file's ID, kind and SHA-256, then record a separate self-declared crosscheck. It cannot authenticate the document, validate reviewer credentials or establish clinical/policy applicability. Any newer UIN, endorsement or ambiguous schedule suppresses the legacy rule list; eligible/approved/payable amounts remain null. Detailed source mapping and Phase 2 requirements: [Phase 1 rule audit](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase1-rule-audit.md).

The offline synthetic evaluation uses named development and held-out manifests. The recorded run has 38 scenarios and 229 assertions; 20 scenarios are measured for their declared assertions and 18 are partially measured. It reports 5/5 exact expense aliases and three independent decimal-string arithmetic oracles. A separate hosted SIE terminology pilot on 42 synthetic held-out phrases reached 37/42 reranker top-1 (88.1%) and 42/42 recall@5; this misses the 95% top-1 target. A separate 36-query, source-mapped synthetic rule-contract retrieval benchmark reached 36/36 reranker recall@5 and 32/36 top-1 (88.9%). Its candidates are rule-title/scope paraphrases with official clause citations, not full policy wording; labels are not independently reviewed by an insurance professional and do not measure coverage or applicability. No coverage accuracy claim is made. Rule-specific behavior for unsupported terms remains unmeasured. See `data/evals/insurance-intelligence/results.json`, `data/evals/insurance-intelligence/sie-expense-results.json`, `data/evals/insurance-intelligence/sie-clause-results.json` and `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/`.

## Phase 4B — review-gated expense terminology and clause retrieval

`workflow-evaluator.js` now recognizes conservative invoice row numbers and explicitly currency/decimal-marked trailing amounts without overwriting the original source line. `expense-selection.js` accepts only exact catalog aliases or agreement between the dense and reranking top-one suggestions; otherwise it flags an explicit human terminology hold. These are **unverified suggestions**, never coverage or insurer payment decisions. Run `npm run audit:expense-selection` to reproduce a **post-hoc diagnostic** on the already inspected 42-case frozen historical SIE set. It gives 34 correct suggestions out of 37 selected (91.9% selective precision), holding five for review, but only 34/42 all-case coverage and **not** a fresh independent held-out accuracy improvement. The historical hosted top-one remains **37/42 (88.1%)**, below the 95% gate. See [Phase 4B expense audit](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4b-expense-selection.md).

A separate `policy-clause-retrieval.js` source-isolated candidate pool of two reviewed comparisons and nine legacy HDFC financial rule contracts is evaluated using 36 frozen synthetic source-mapped questions. Its saved hosted run reports **36/36 relevant IDs at top five** and **32/36 top-one**, without transmitting gold labels. This is **rule-contract retrieval**, not complete wording retrieval, a qualified insurance annotation, or applicability assessment. See [Phase 4B clause retrieval](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4b-clause-retrieval.md).

## Safety and limitations

- No insurer or TPA integration, claim submission, payment, clinical judgment, settlement estimate or coverage promise.
- In no-key local demo mode, photos/PDFs are stored but not OCR processed. SIE suggestions are never automatically treated as claimant-confirmed facts.
- Only two reviewed HDFC ERGO legacy-profile checks make policy-record comparisons: claimant-confirmed patient/member names match, and claimant-confirmed hospitalization dates fall within the entered schedule period. A separate initial 30-day Excl03 screen flags only the wording's calendar window for this exact legacy UIN and routes all cases for exception review; it does not adjudicate waiting periods, premium receipt, medical necessity, room limits, exclusions, sub-limits, co-payment, deductibles or coverage balance, and does not decide eligibility or claim outcome. Other source-identified policy versions have no executable rule profile. Unknown or unsupported policy versions and unresolved endorsements are held. The insurer-form draft is limited to exact legacy UIN `HDFHLIP25041V062425`; it leaves unknown values, non-English text, bank/KYC fields, the insured's signature and hospital sections blank. It must not be used for newer UIN `HDFHLIP26058V082526`.
- Data is written to the local `data/` directory in plain files with restrictive local permissions; this is a demonstration, not production-grade encrypted storage. Do not use real patient records on an exposed or shared machine. Do not bind the demo port to an untrusted network.
- A live browser speech-recognition implementation may use browser-vendor services according to browser settings. This build does not send audio to ClaimSathi's backend for inference.
- HDFC ERGO's official download pages expose a legacy my: Optima Secure wording and claim form that both carry UIN `HDFHLIP25041V062425` (the form prints a February 2021 version). Its newer product information statement carries UIN `HDFHLIP26058V082526`; ClaimSathi will not pair the legacy form with that newer UIN. The supported form export requires a user-uploaded, exact-hash source PDF, matching schedule UIN and package approval; it is a partial draft, not an insurer decision or submission. G4 passed with Kiri 0.3.0 beta on host port 3000; the default Docker context was unchanged. G6 pricing comparability, G13 event reuse/cross-submission eligibility and G14 form redistribution permission remain open; the official PDF is not bundled. See `GATES.md`, `.relay/specs/2026-11-30-claimsathi/landscape.md` and `assets/insurer-forms/README.md`.

## Project layout

- `server.js`, `insurer-form.js`, `policy-rules.js`, `workflow-evaluator.js` — local API, validation, persistence, source-bound policy identity checks, expense terminology review and UIN-gated official-form draft export.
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

The response's **illustrative** arithmetic remainder is 63,000 paise. This is NOT a covered, admissible or payable amount. All insurer-payable/approved fields stay `null`. The response lists every assumption, input provenance and material unknown. Stored hypothetical results are invalidated whenever claim facts or uploaded evidence change. The 15 synthetic arithmetic oracles in `data/evals/financial-scenario-oracles.json` are not evidence of insurance correctness or general AI accuracy. For the full audit and restrictions, read [Phase 2 verification](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase2-arithmetic-verification.md).

## Phase 3 — source-linked financial input review

The `POST /api/claims/:id/source-evidence` endpoint accepts a single claimant-acknowledged financial input from a Phase 1 source contract with `fact_key`, `value`, `source_quote`, `source_document_id`, `source_sha256` and `claimant_acknowledged: true`. It checks that the **literal** claimed value appears in the quoted text, that the quote appears in saved text for the same uploaded document, that its document kind and ID match the contract, and that the persisted file bytes still match the recorded SHA-256. Plain text uploaded by a claimant is not authenticated; an OCR excerpt is marked as model-extracted and unverified. An image/PDF with no available text is held, not guessed.

The separate `POST /api/claims/:id/source-evidence-review` route requires `fact_key`, current `record_id`, a `decision` of `matches_source` or `disputed`, a self-declared `reviewer_role` and a meaningful `reviewer_note`. These are explicit **human crosschecks**, not independent expert/insurer validation. The review UI supports both steps and shows matched/uploaded/OCR evidence origin and remaining missing inputs. Uploaded document changes and policy identity changes refresh readiness; a changed UIN revokes the previous source-fact context. Source edits invalidate earlier hypothetical financial arithmetic.

**No user can mark qualified insurance sign-off via these endpoints.** All coverage, admissible and payable fields remain unknown; a source match merely locates a string in an uploaded file. See [Phase 3 evidence and code audit](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase3-evidence-review.md) for tests and provenance limitations. The separate Phase 1 co-payment page reference was subsequently corrected and committed.

## Legacy waiting-period evidence screen

The original HDFC ERGO Optima Secure wording (UIN `HDFHLIP25041V062425`, printed page 30, clause C.1.c, Excl03) includes a 30-day illness waiting-period provision with an accident exception, a continuous-coverage condition and enhanced-sum-insured treatment. `waiting-period.js` now supplies a **non-adjudicative screen** for this exact policy version only. Enter `first_policy_commencement_date` (`YYYY-MM-DD`), `treatment_cause` (`illness` or `accident`), and confirmed `admission_date` through `POST /api/claims/:id/answers`, then `POST /api/claims/:id/process`. The response contains `waiting_period_screen` with source URL, SHA-256, clause, printed page, calendar window, exceptions needing verification and explicit nulls for insurer decision/payable amount. The UI presents this screen without changing the M1 document-completeness approval gate. Dates and treatment cause remain claimant-entered and **not independently verified**; never interpret this screen as a claim rejection or approval.

## Insurance intelligence verification (2026-11-30)

The additive insurance engine exposes source-linked nonbinary `expense_assessments` with original bill descriptions, terminology candidates, evidence and next actions. Identified terminology does **not** establish a covered item, and item amounts and policy references remain `null` when not independently verified. On 2026-11-30, the isolated Phase 3 verification passed 89/89 tests and 229 offline assertions across 38 synthetic scenarios (20 measured for declared assertions and 18 partially measured). Hosted SIE and expanded clause-retrieval benchmarks were not rerun and must not be inferred from these results. See [insurance intelligence limitations](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/limitations.md).

## Verification

```sh
npm run verify
node scripts/check-compose.js
npm run browser:acceptance  # requires installed Google Chrome, synthetic cases only
```

The browser acceptance test uses **actual headless Google Chrome** and the real local ClaimSathi UI. It checks claimant source-quote recording and crosscheck, explicit approval-checkbox gating, four downloaded local package files and their contents, reload persistence, and blocked approval/export for an incomplete claim. It launches its own local server and isolated temporary claim folder and does not call hosted SIE or insurer systems. The optional insurer-specific PDF form, browser microphone, and Safari/Firefox/mobile flows are not covered by this Chrome acceptance test. The test exits nonzero if Chrome is absent; set `CLAIMSATHI_CHROME` to a Chrome executable path if needed. See [Phase 4A browser evidence](.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase4a-browser-acceptance.md).

`npm run verify` runs syntax checks, local API/provider/workflow/insurer-form/policy-rule tests, deliverable validation, and the deterministic synthetic insurance-intelligence scorer. `npm run eval:insurance-intelligence` writes `data/evals/insurance-intelligence/results.json`; it does not call SIE. `node scripts/check-compose.js` validates Compose configuration. The historical hosted run in `data/evals/m2/results.json` reports 2,249 credits across 39 metered requests; the balance was not queried. `npm run sie:guard-smoke` and `npm run sie:app-smoke` make real hosted calls with synthetic inputs when a key is configured. A Docker daemon is required to build and run the container. The 2026-11-30 no-key smoke passed with `DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke`; it exercised `/api/health`, homepage, `/api/demo` and `/financial-ledger`, and removed the temporary Docker project. Static policy and expense catalogue manifests are baked into `/app/data`; case storage is a separate volume at `/app/runtime`. This prevents a runtime volume from hiding verified source manifests. The default Docker context was unchanged.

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

MIT. See [LICENSE](LICENSE).
