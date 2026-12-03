# ClaimSathi — hackathon readiness recheck, December 2, 2026

**Scope:** offline fictional-data release engineering on the original local `claimsathi/insurance-intelligence` working tree. No paid hosted SIE calls, real patient data, insurer action, new public release or event registration performed.

## Changes in this pass

- `outgoing-message-guard.js`: malformed/free-text model metadata and provider-supplied explanations no longer reach the response/audit; only safe reason codes and bounded model identifiers are used. A nominally safe verdict from a different guard model fails closed when a guard model is pinned.
- `test-outgoing-message-guard.js` and `test-hackathon-guard-live-routes.js`: adversarial model metadata tests and live privacy-export reread tests. An unsafe or stale stored translation is never returned in the claim export. Earlier SIE-enrichment guard remediation remains in place.
- `public/hackathon-demo.html`, `public/hackathon-demo.css`: five accessible judge quick links between the end-to-end evidence flow, reviewer workbench, OCR stress lab, prospective OCR examples and five recorded SIE cases. Buttons/links are sized for touch; navigation respects reduced motion.
- `test-hackathon-continuous-browser.js`: verifies all judge navigation anchors and reduced-motion handling.

## Verification completed without hosted model spend

- Five-case historical hosted SIE evidence package: **47/47** previously recorded checks, four input formats, three language modes, original evidence hash verified; the historical insurer draft without a separate recipient guard remains **WITHHELD**, not falsely approved.
- Real Chrome claimant acceptance: **PASS** — synthetic review, approval and locked-state checks, four local downloads, five guided cases.
- Real Chrome prospective evidence panel: **PASS** — six verified interactions, plus a rendered 390-pixel mobile-viewport check of all five judge navigation targets; zero observed off-site page requests, zero hosted calls.
- Real Chrome reviewer/stress workbench: **PASS** — synthetic digest-bound corrections and local JSON download, zero observed off-site requests.
- Historical SIE-to-fictional-policy bridge recheck: **PASS** — 12 scenario/language variations, six source rows, all 47/47 frozen case checks; no new inference.
- Focused latest guard/UI security tests: **40/40 PASS** (including malicious guard metadata, model identity pinning, direct export and stored-legacy reread integration).
- Full `npm run security:verify`: **62/62 PASS**, zero failures and exit 0, using no SIE credentials.
- Lint for the touched JavaScript and Git whitespace checks: **PASS**.
- Docker Compose configuration: **PASS**.
- Actual Docker build and local smoke using the already running `kiri` context on temporary host port 3327: **PASS**. Synthetic API/health, source evidence and ledger endpoints, Sharp PNG crop, three-page Poppler PDF raster and crop all passed. Smoke containers and volumes were cleaned up; the default context was not changed.
- Existing continuous v4 MP4 verified by `ffprobe` **and matched exactly to the SHA-256 and byte size pinned in `continuous-review-stress-proof.json`**: **140.5 seconds**, 5,094,908 bytes, 26 recorded scenes, 1,124 frames, zero observed off-site video-session requests. This is prerecorded synthetic walkthrough evidence, not fresh hosted inference; the video has not been submitted.
- Hosted SIE preflight: **DRY_RUN_NO_SIE_CALLS**. Fresh live/chargeable OCR and guard inference **not authorized and not executed**.
- Full offline `npm run verify`: **711/711 PASS, 0 failures, exit 0**. Syntax/lint, 16 deliverable specs, 229 insurance-intelligence assertions across 38 scenarios, all 16/16 synthetic intake challenges and all four pinned prospective OCR/policy/public-language stages passed. None of these measurements authorizes real-claim accuracy or fresh paid inference.

## Release blockers still outstanding

The versioned `work/ocr-upgrade/phase1-production-deployment-preflight-v9.json` report used the live Kiri engine and immutable release gate v8. Result: **PRODUCTION_DEPLOYMENT_BLOCKED; 15 checks outstanding**. This includes actual production OIDC/TLS credentials, secrets, approved provider/model/budget configuration, consent/retention review, independent domain/accuracy/privacy sign-offs, and operator production approval. Local synthetic Docker smoke is not a production release.

The complete every-route/recipient/fault-path safety proof is still **partial**, even after covering the identified enrichment, malicious guard metadata and privacy-export gaps. Independent representative hospital-bill OCR accuracy and expert policy calculations remain open. A publicly accessible hosted synthetic-demo URL was not created; the existing clean public repo and local recorded video provide judge-reviewable artifacts instead.

## Event / team action required

See `ELIGIBILITY-AND-DEADLINES-2026-12-02.md`. Official Geek Room says registration ends December 5 and build runs December 5–11, while Luma has an inconsistent December 1–7 timeline. Reuse/cross-submission and the precise final upload cutoff require the organizer's ruling. No registration, email, public Git push, paid spend or submission was performed by this recheck.

## Safe reproduction

```sh
npm run compose:check
npm run hackathon:package
npm run browser:acceptance
npm run hackathon:browser:prospective
npm run hackathon:sie:preflight
node --test test-outgoing-message-guard.js test-hackathon-guard-live-routes.js test-hackathon-continuous-browser.js
# Only with a running local Kiri Docker engine:
DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3327 env -u SIE_API_KEY -u SIE_BASE_URL -u SIE_API_KEY_FILE npm run docker:smoke
```

All new source changes remain in the private dirty working tree. Do not push them or existing private source/evidence directories to the separate curated public GitHub snapshot without a fresh disclosure and secret/license review.
