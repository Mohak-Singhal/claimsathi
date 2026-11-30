# ClaimSathi

A voice-first, evidence-backed assistant for preparing Indian health insurance reimbursement claims. ClaimSathi organizes claimant-confirmed details and documents into a package for human review. It is not an insurer or TPA and never guarantees reimbursement.

## Workflow

Workflow: Indian policyholders and insurance advisors manually prepare reimbursement claims and resolve insurer queries.

Input: Multilingual voice, text, hospital bill photographs, PDFs, insurance policies and claim history.

Action: ClaimSathi uses SIE to extract, match, verify and prepare evidence-backed reimbursement claim packages for human approval.

Proof: Structured records, source-linked decisions, financial reconciliation, guarded messages, approval logs and reproducible end-to-end evaluations.

**M1 status:** the no-key local demo remains available and the `m1-2026-11-30` tag is preserved. **M2 hosted SIE evaluation:** five synthetic cases and 15 sources were processed; all 21 measured extraction/date/arithmetic checks and all 27 workflow checks passed. The deterministic alias baseline matched 6/6 categories; SIE embedding plus reranking matched 5/6 (`RMO VIS CHG` was misranked). All five benign workflow drafts passed the guard; a separate six-call multilingual smoke blocked unsafe English, Hindi and Hinglish drafts. A hosted application API smoke verified the source-linked review flow, fail-closed guard and blocked submission. These are small synthetic results, not general accuracy claims. The reviewed HDFC ERGO legacy profile checks claimant-confirmed policy dates and member-name equality against the matching schedule UIN. It does not determine coverage, eligibility, premium status or claim outcome; all unsupported terms require human review.

## Quick start

Requirements: a Docker-compatible engine with Compose. Kiri is one option for macOS and is currently beta.

The submission build was verified on macOS 15.6.1 arm64 with Kiri 0.3.0 beta. Its `kiri` Docker context was selected only for the smoke command; the default context was not changed. See G4 in `GATES.md` for the build and smoke evidence.

The Docker build context excludes `.env` files, runtime `data/`, `work/`, and insurer-form PDFs. Only the application runtime and browser files are copied into the image.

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

## Safety and limitations

- No insurer or TPA integration, claim submission, payment, clinical judgment, settlement estimate or coverage promise.
- In no-key local demo mode, photos/PDFs are stored but not OCR processed. SIE suggestions are never automatically treated as claimant-confirmed facts.
- Only two reviewed HDFC ERGO legacy-profile checks are enabled: the claimant-confirmed patient/member names match, and claimant-confirmed hospitalization dates fall within the entered schedule period. These comparisons do not verify premium receipt, medical necessity, waiting periods, exclusions, sub-limits, co-payment, deductibles or coverage balance, and do not decide eligibility or claim outcome. Unknown or unsupported policy versions are held. The insurer-form draft is limited to exact legacy UIN `HDFHLIP25041V062425`; it leaves unknown values, non-English text, bank/KYC fields, the insured's signature and hospital sections blank. It must not be used for newer UIN `HDFHLIP26058V082526`.
- Data is written to the local `data/` directory in plain files with restrictive local permissions; this is a demonstration, not production-grade encrypted storage. Do not use real patient records on an exposed or shared machine. Do not bind the demo port to an untrusted network.
- A live browser speech-recognition implementation may use browser-vendor services according to browser settings. This build does not send audio to ClaimSathi's backend for inference.
- HDFC ERGO's official download pages expose a legacy my: Optima Secure wording and claim form that both carry UIN `HDFHLIP25041V062425` (the form prints a February 2021 version). Its newer product information statement carries UIN `HDFHLIP26058V082526`; ClaimSathi will not pair the legacy form with that newer UIN. The supported form export requires a user-uploaded, exact-hash source PDF, matching schedule UIN and package approval; it is a partial draft, not an insurer decision or submission. G4 passed with Kiri 0.3.0 beta on host port 3000; the default Docker context was unchanged. G6 pricing comparability, G13 event reuse/cross-submission eligibility and G14 form redistribution permission remain open; the official PDF is not bundled. See `GATES.md`, `.relay/specs/2026-11-30-claimsathi/landscape.md` and `assets/insurer-forms/README.md`.

## Project layout

- `server.js`, `insurer-form.js` — local API, validation, persistence, redacted audit log and UIN-gated official-form draft export.
- `public/` — responsive UI, browser voice capture and export helpers.
- `assets/insurer-forms/README.md` — provenance for the user-downloaded HDFC ERGO legacy claim form; no insurer PDF is bundled.
- `data/` — runtime case files (ignored by Git).
- `.relay/specs/2026-11-30-claimsathi/` — product plan, research, schemas and milestones.
- `test-e2e.js` — API lifecycle, validation, approval and isolation checks.

## Verification

```sh
npm run verify
node scripts/check-compose.js
```

`npm run verify` runs syntax checks, 31 local API/provider/workflow/insurer-form/policy-rule tests and deliverable validation. `node scripts/check-compose.js` validates the Compose configuration. The recorded hosted run in `data/evals/m2/results.json` includes model outputs, per-request SIE usage metadata (when returned), and the five-case extraction and workflow evaluation. Its latest run reports 2,249 credits debited across 39 metered inference requests; the account balance was not queried. `npm run sie:guard-smoke` checks benign and unsafe synthetic drafts in English, Hindi and Hinglish, and fails if unsafe text is allowed; the recorded run is `data/evals/m2/guard-smoke.json`. `npm run sie:app-smoke` exercises the real API path against hosted SIE with synthetic inputs. A Docker daemon is required to build and run the container; the smoke check is `npm run docker:smoke`.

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
