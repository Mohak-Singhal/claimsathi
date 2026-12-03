# Existing repository reconnaissance

## Identity

- Repository root: `/Users/mohaksinghal/Documents/Codex/2026-11-30/new-chat`.
- The M1 preservation tag is `m1-2026-11-30`; the current task adds uncommitted M2 and policy-rule work on top of that tagged baseline.
- Runtime/package manager: Node.js (see `package.json` engine constraint `>=22`); npm lockfile is present. The application uses CommonJS and no frontend bundler.
- The README describes local, synthetic demo mode and optional consent-gated hosted SIE. The installed SDK is `@superlinked/sie-sdk`; PDF overlay dependency is `pdf-lib`.

## Shape and module boundaries

The repository is a small modular monolith. `server.js` owns the HTTP bootstrap, JSON case persistence, upload checks, lifecycle, approval and export routes. `public/index.html`, `public/styles.css` and `public/app.js` make up the same-origin browser application. `sie-provider.js` isolates hosted inference and guard calls. `workflow-evaluator.js` evaluates the five synthetic workflow fixtures. `policy-rules.js` contains one UIN-gated, reviewed profile with two claimant-confirmed checks. `insurer-form.js` overlays selected confirmed values onto the version-matched HDFC ERGO PDF. `test-e2e.js`, `test-sie.js`, `test-workflow.js` and `test-policy-rules.js` use Node's built-in test runner. `data/evals/m2/` contains synthetic fixture inputs and recorded hosted evaluation outputs; runtime `data/cases/` and `data/files/` are ignored by Git.

## Entry points and data

- `npm start` runs `server.js`; `GET /api/health` reports `local-demo` without credentials.
- `server.js` registers `/api/claims` lifecycle routes and consent-gated `/sie-analyze`, `/sie-guard`, `/reconcile`, `/insurer-form`, approval and package routes.
- Runtime cases are JSON files under `DATA_DIR/cases`; uploads are random-ID files under `DATA_DIR/files/<claim-id>`. Files use case directories with restrictive permissions; there is no relational database or per-case delete endpoint.
- Contract artifacts live in `contracts/claim.schema.json`, `policy-rule.schema.json`, `agent-state.schema.json` and `openapi.yaml`. The actual M1 store remains file-backed.

## Verification and conventions

- Passing command: `npm run verify` (syntax checks, Node API/provider/workflow/policy-rule tests and deliverable validation).
- Compose syntax command: `node scripts/check-compose.js`.
- Hosted M2 command: `npm run eval:m2` with configured SIE; only synthetic fixtures are permitted in this recorded run.
- Code uses built-in HTTP and filesystem modules, strict request validation, safe error envelopes, source IDs and integer-paise arithmetic. External SIE work requires explicit consent; outgoing text fails closed through the configured guard. Findings keep unknown values blank.
- Exact first bounded implementation files: `policy-rules.js` and `server.js`; exact verification command: `npm test`.

## Debt and README/code gaps

- Kiri 0.3.0 beta was installed from its official signed and notarized Mac distribution. Official setup requires macOS 14 or later on Apple silicon or Intel; this host is macOS 15.6.1 arm64. Its `kiri` Docker context built and smoke-tested the Compose app on the required host port 3000; `/api/health` returned `local-demo` and `/` returned the ClaimSathi home page title. After `.dockerignore` was added, a fresh no-key build and startup passed on port 3001 while the pre-existing local server retained 3000; health reported `external_submission=false`. Final image manifest digest: `sha256:24875ee1fd3922df2f7fb28b2b34f3e91bd0733a4108b15ea81b238a3f07afa4`. The default context remained `colima-swe-bench-x86`. Both isolated smoke projects and test volumes were removed. Official setup: https://docs.runkiri.com/install/ and https://docs.runkiri.com/quick-start/.
- Local no-key mode stores PDF/image/audio uploads and asks the claimant to confirm details; it does not OCR them. Hosted SIE performs OCR/transcription only after the user consents and explicitly runs analysis.
- Policy interpretation is deliberately narrow: the reviewed legacy profile compares claimant-confirmed dates with entered schedule dates and patient name with entered insured-member name. It does not assess premium status, medical necessity, waiting periods, exclusions, limits, deductibles, co-payment or remaining coverage.
- The official insurer form export is a partial draft. It leaves unknown claimant data, signatures, bank/KYC and hospital certifications blank. Redistribution terms remain unverified.
- Local case UUID access is not production authentication. Files are not encrypted, retention/deletion controls are not implemented, and external SIE data-handling terms must be checked before real records are used.
- The README and M1 pitch are checked against the live code as part of final delivery; claims of hosted SIE inference must cite the recorded real synthetic runs, not a planned integration.
