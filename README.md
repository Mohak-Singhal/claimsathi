# ClaimSathi

A voice-first, evidence-backed assistant for preparing Indian health insurance reimbursement claims. ClaimSathi organizes claimant-confirmed details and documents into a package for human review. It is not an insurer or TPA and never guarantees reimbursement.

## Workflow

Workflow: Indian policyholders and insurance advisors manually prepare reimbursement claims and resolve insurer queries.

Input: Multilingual voice, text, hospital bill photographs, PDFs, insurance policies and claim history.

Action: ClaimSathi uses SIE to extract, match, verify and prepare evidence-backed reimbursement claim packages for human approval.

Proof: Structured records, source-linked decisions, financial reconciliation, guarded messages, approval logs and reproducible end-to-end evaluations.

**M1 status:** the current runnable build is a clearly labeled local demonstration. It does not yet use SIE. It captures browser audio and uses browser speech recognition when available; scanned documents are stored locally and require claimant-entered field confirmation. The only automated check is document completeness, never coverage or eligibility.

## Quick start

Requirements: Docker Desktop / Docker Engine with Compose.

```sh
docker compose up --build
```

Open <http://localhost:3000>. No API key or `.env` file is required. `docker compose down` stops the demo; `docker compose down -v` also deletes its saved cases and files.

For development without Docker:

```sh
npm start
```

The Node server uses only built-in modules. The interface and API are served together on port 3000. `.env.example` documents optional future settings; no values are read for M1.

## Try it

1. Select **Try a synthetic sample** to inspect a complete Hindi-language sample. All names, records and policy identifiers are invented.
2. Or select **Start a claim**, speak or type the hospitalization story, then add each file under its document category.
3. Review the extracted/confirmed fields. This build does not OCR scans or interpret policy clauses.
4. Select **Check what’s ready**. Missing facts or document categories result in clarification; unsupported cases are held.
5. For a review-ready sample, tick the approval box and select **Approve & prepare package**.
6. Download claim JSON, supporting-document index and a printable preparation sheet. No insurer submission occurs. The preparation sheet is not the insurer's official claim form.

Browser microphone access requires HTTPS or localhost and user permission. Live transcription is off until the user checks the explicit browser-provider consent box; browser support varies. When unavailable, type the story and optionally attach a recording; the UI never labels an uploaded recording as transcribed.

## Modes

- **Local demo:** actual local case persistence and validation; no external AI, no keys, no outbound processing.
- **Synthetic fixture:** explicitly fictional sample with prefilled source documents and claimant-confirmed fields.
- **Live SIE:** not implemented in this M1 build. Do not claim live SIE inference.

## Safety and limitations

- No insurer or TPA integration, claim submission, payment, clinical judgment, settlement estimate or coverage promise.
- Photos/PDFs are stored but not OCR processed. Claimant-entered values are not independently verified.
- Policy conditions and balances are not interpreted. The generated preparation sheet is generic and leaves claimant signature blank; required hospital/medical certification is not completed.
- Data is written to the local `data/` directory in plain files with restrictive local permissions; this is a demonstration, not production-grade encrypted storage. Do not use real patient records on an exposed or shared machine. Do not bind the demo port to an untrusted network.
- A live browser speech-recognition implementation may use browser-vendor services according to browser settings. This build does not send audio to ClaimSathi's backend for inference.
- HDFC ERGO source review found a version mismatch between its currently listed my: Optima Secure wording UIN `HDFHLIP26058V082526` and the available form link labeled with UIN `HDFHLIP25041V062425`. ClaimSathi therefore does not populate either as a matched official form/version.

## Project layout

- `server.js` — local API, validation, persistence, redacted operational log.
- `public/` — responsive UI, browser voice capture and export helpers.
- `data/` — runtime case files (ignored by Git).
- `.relay/specs/2026-11-30-claimsathi/` — product plan, research, schemas and milestones.
- `test-e2e.js` — API lifecycle, validation, approval and isolation checks.

## Verification

```sh
npm run verify
node scripts/check-compose.js
```

`npm run verify` runs syntax checks, five local API tests and deliverable validation. `node scripts/check-compose.js` validates the Compose configuration. A Docker daemon is required to build and run the container; the smoke check is `npm run docker:smoke`.

To inspect API health: `curl http://localhost:3000/api/health`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Local HTTP port |
| `DATA_DIR` | `./data` | Local case/document storage |
| `SIE_BASE_URL` | blank | Reserved; not used in M1 |
| `SIE_API_KEY` | blank | Reserved; not used in M1 |

## Research and data provenance

The workflow references HDFC ERGO reimbursement instructions and document checklist as insurer-specific examples, not universal rules. See `.relay/specs/2026-11-30-claimsathi/landscape.md` and `data.md` for URLs, source date notes, UIN mismatch and unresolved verification. The bundled fixture is synthetic. No scraped or real patient data is included.

## License

MIT. See [LICENSE](LICENSE).
