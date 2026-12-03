# ClaimSathi — Phase 1 production-hardening and release-blocker audit

Date: 2026-12-01. Project branch: `claimsathi/insurance-intelligence`.

## Release decision

**Production deployment: BLOCKED; not approved for real patient/insurance-claim processing.** The engineering implementation is available for a controlled Superlinked SIE hackathon demonstration, but real-world OCR and financial acceptance, data rights, processing authorization, reliability and independent release signatures have not been obtained. The previous SIE-on-two-real-bill-crops evaluation remains **16/26** strict selected service+amount matches and **7/10** selected financial summaries, on single-reader partial labels. This iteration did not repeat hosted OCR, raise those scores, or spend any additional SIE credits.

### Changes completed in the repository

- **Startup fail-closed:** `security-foundation.js` rejects `NODE_ENV=production` unless `AUTH_MODE=oidc`, and rejects the synthetic `CLAIMSATHI_ALLOW_NETWORK_DEMO=true` switch in production. No default anonymous local-demo server can silently become a production endpoint.
- **Hosted SIE quote safety:** `sie-provider.js` already used a nonbillable catalog/cost quote and a default 200-credit bound for image OCR. Now hosted PDF OCR also requires a catalog capability check and quote before any billable extraction, with default **200 credits/document** and a hard cap of 250. An unavailable or non-numeric quote refuses dispatch; a prior failed charge must still be independently reconciled. **The optional hosted PDF raster second pass is disabled** until separate source privacy and per-page budgets can be reviewed. This may hold some otherwise OCR-eligible PDFs; that is intentional.
- **Secure, separate production definition:** `docker-compose.production.yml` uses Node production mode, OIDC auth, read-only container filesystem, a writeable encrypted-data volume, a read-only externally supplied secrets directory, cap drop, loopback-only HTTPS port, and explicit reviewed retention/consent/hosted SIE settings. The existing `docker-compose.yml` continues to be **synthetic-only**. The template was validated using dummy/synthetic environment values; **it was not deployed**.
- **CI quality:** `.github/workflows/ci.yml` now adds `npm run security:verify`, deliverable checks and insurance-intelligence checks alongside the existing syntax/test/Compose verification. No patient data or hosted SIE calls are required by those suites.
- **Private offline release preflight:** `scripts/phase1-production-deployment-preflight.js` validates release evidence and operational readiness without reading real patient files, loading `.env.local`, printing credentials, hitting hosted SIE, or starting a server. It writes an ignored, create-only JSON/Markdown report and exits with code **2** when any requirement is missing. Tests: `test-phase1-production-deployment-preflight.js`, extended `test-ocr-phase1-provider-availability.js`.

## Current independent production acceptance blockers

| # | Blocker in v8 release gate | Required evidence / accountable owner |
|---:|---|---|
| 1 | `genuine_indian_hospital_bill_images_authorized` | Authorized collection of representative original itemized Indian hospital invoices with documented usage rights and privacy permission. The production corpus intake currently accepts **0**; 22 previously inspected pages are not 22 independently authorized patient bills |
| 2 | `independent_gold_invoice_annotations_verified` | Two independent blinded bill/field reviewers, dispute adjudication, and immutable labeled originals for a representative **300+ invoice** holdout per the existing acceptance plan |
| 3 | `real_hospital_invoice_accuracy_target_met` | Independent results for item-level field precision/recall/F1, 95% minimum field metrics, 99% financial correctness and its specified one-sided 95% confidence lower bounds; all failures and quality holds counted |
| 4 | `health_data_processing_vendor_approved` | Legal/privacy owner verifies SIE contractual authorization and data-processing terms for the exact patient sources before uploading identifiable records |
| 5 | `deployed_ocr_model_reliability_validated_on_real_bills` | Test the actual pinned Docling/SIE production route on the authorized held-out corpus: deployment version, latency, errors, failure/resume behavior, bill row accuracy, model availability and cost |
| 6 | `prior_failed_model_charge_reconciled` | Provider billing owner verifies final charge for the earlier failed LightOn request; unknown must not be assumed zero |
| 7 | `provider_billing_cost_limits_approved` | Commercial owner signs off budgets and provider-reported debits, including live model quote limits, invoice size limits, monitoring and all potential retries |
| 8 | `privacy_independent_release_review_signed` | Independent data/privacy review approves patient consent, de-identification, storage/encryption, retention/erasure, external processing and incident response |
| 9 | `human_final_production_signoff_verified` | Qualified product/clinical/financial, security and legal owners review all evidence and explicitly sign the final deployment authorization |

These are independent prerequisites, not generated JSON flags that a script can legitimately fill in. The built-in `phase1-production-readiness.js` purposely leaves `production_approved:false` until a separate independently controlled release/approval workflow is implemented.

## Additional infrastructure and operational blockers

- The current development shell lacks a deployed secure environment: `NODE_ENV=production`, `AUTH_MODE=oidc`, approved HTTPS public origin, OIDC issuer/client credentials, tenant/role mapping, protected TLS private key/certificate, 32-byte external storage and audit keys, approved consent copy, retention policy, and approved SIE credential and both OCR credit caps must be configured by an authorized operator.
- Docker CLI is installed but the Docker/OrbStack daemon is **unavailable on this Mac**, so there is no verified image build, running container, production HTTPS/OIDC integration, monitoring or restore rehearsal in this turn.
- The secure production Compose file is a **template**, not a deployed service. Secrets under `CLAIMSATHI_SECRETS_DIR` must be readable only by the runtime process (container `node` user) and stored separately from Git. Do not put patient files, OAuth secrets or TLS private keys into the repo or paste them into support logs. Do not publish the demo Compose configuration for patient traffic.
- `SIE_OCR_PDF_MAX_ESTIMATED_CREDITS=200` and `SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=200` enforce default pre-dispatch quotes. Native PDF text extraction can sometimes avoid hosted OCR; PDFs with quotes over the cap will be held, **not silently sent**. Price estimates are not guarantees about an already failed provider dispatch.
- A production smoke test with authorized synthetic data still needs operator-run HTTPS, OIDC login/tenant isolation, consent/withdrawal, SIE access, storage backup/restore, audit integrity, retention and app availability verification on the intended deployment platform.

## Current pinned report and how to repeat safely

- Release evidence: **`work/ocr-upgrade/phase1-production-gate-v8.json`** and `.md` — exactly **9 release gates blocked**.
- Deployment preflight: **`work/ocr-upgrade/phase1-production-deployment-preflight-v1.json`** and `.md` — **`PRODUCTION_DEPLOYMENT_BLOCKED`**, **14 failed configuration/evidence checks** on this development shell. This preflight intentionally returned exit code 2, which means **fail closed**.
- Production Compose template passed static `docker compose config --quiet` using **fictional dummy variables**, with no Docker daemon or app launch.
- No additional hosted SIE requests, no patient source files processed, and no real secrets were stored in these reports.

```bash
# Without reviewed production environment variables this MUST fail closed.
# Use a fresh, unused version each time; output is create-only.
npm run preflight:production -- phase1-production-deployment-preflight-v2 phase1-production-gate-v8

# Locally verify code without hosted inference:
npm run verify
npm run security:verify
```

**Current authorized use:** synthetic or fictional hackathon demo with mandatory human review. **Do not deploy real-patient production traffic until all gates, deployment checks and external operator sign-offs pass.**

## Portable CI versus private evidence replay (clean checkout safeguard)

The complete local `npm test`/`npm run verify` suite deliberately includes three evidence-replay tests that read immutable, ignored archival source files under `work/`: `test-ocr-phase1-discovery.js`, `test-ocr-phase1-hosted.js`, and `test-ocr-phase1-production-gate.js`. These resources are **not committed** because they are separate restricted experimental evidence. A fresh GitHub runner cannot run those replays without a rights-cleared, mounted archive. We added `scripts/run-portable-tests.js` and `npm run test:portable` to run the remaining deterministic app, SIE adapter, OCR/table, financial, OIDC/security and production-fail-closed tests in CI. The script prints the exact three excluded evidence-only files, so the distinction is transparent and cannot silently grow. CI runs `npm run test:portable`, `npm run security:verify`, deliverable checks, and insurance-intelligence checks. Run **full** `npm run verify` on the authorized source archive before release; do not conflate a clean CI pass with independent real-bill OCR acceptance. The production release gate stays **BLOCKED**.

## Final regression results for this hardening iteration

The complete authorized development-host run passed **401/401 application and OCR tests**, **47/47 security tests**, and the clean-checkout oriented portable suite passed **383/383 offline tests**, excluding exactly three historical work-directory evidence replays. The secure production Compose file passed static validation with synthetic environment variables; Docker/OrbStack's daemon was unavailable for an image build or live run. `git diff --check` passed. No new paid Superlinked SIE OCR requests or patient document uploads were made during these production-hardening changes. The production release remains **`PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING`** with nine release blockers; the deployment preflight remains **`PRODUCTION_DEPLOYMENT_BLOCKED`** with 14 environment/evidence failures on this development host.
