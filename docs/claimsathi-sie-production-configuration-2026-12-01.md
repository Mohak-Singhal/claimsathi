# ClaimSathi — Superlinked SIE production configuration handoff

**Date:** 2026-12-01 | **Target:** protected production deployment, not hackathon demo
**Outcome:** infrastructure-safe SIE configuration is prepared, with **live dispatch disabled by default**. It is **not yet an approved live production deployment**. No real medical source was transmitted and no paid SIE inference was performed here.

## 1. What was configured

The production Compose template `docker-compose.production.yml` now explicitly pins the primary SIE model IDs, official endpoint, and risk controls:

| Purpose | Pinned model or configuration |
|---|---|
| Medical invoice image/PDF OCR | `docling:ocr` |
| Entity extraction | `fastino/gliner2-base-v1` |
| Embeddings | `BAAI/bge-m3` |
| Evidence reranking | `Qwen/Qwen3-Reranker-0.6B` |
| Transcription | `openai/whisper-large-v3-turbo` |
| Output guard | `Qwen/Qwen3Guard-Gen-4B` |
| Gateway | `https://api.superlinked.com` |
| Third-party Relay | **Forbidden** on the production SDK primary and retry clients, using `remote:"forbid"` |
| API credential | File mount `/run/claimsathi-secrets/sie-api-key` (0400/0600, non-symlink), **never an inline environment key** |
| OCR quote ceiling | **200 SIE credits per image or PDF**; actual spending also limited by the separately operator-approved per-call/user/tenant/global caps |
| Optional paid features | Retry model, image Q&A, expense model, translation and Decide are **off by default** |
| Unpriced PDF raster fallback | **Off** |
| SDK cold-start waiting | `waitForCapacity:false`, `provisionTimeout:1000` in production |
| Real data/model egress switch | **OFF** by default: `CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED=false` |

`sie-budget-controller.js` reserves a refreshed exact quote before dispatch and retains the reservation when billing is uncertain. **New guard:** even a quote request that could contain private source data is blocked until an explicitly enabled production dispatch flag and a separately reviewed budget reference are both present. Catalogue-only `getModel` remains possible.

The green software configuration check is **not** a privacy or legal approval. A string in an environment variable is not proof of genuine budget authority; the real approval file must be reviewed separately before enabling the switch.

## 2. Nonbillable authenticated provider check

The command `node scripts/sie-production-readonly-canary.js --development-key` ran with the existing **local development SIE key**, **not** an approved production account key. It used only `getModel` and `estimate`, an in-memory blank 600×400 PNG and invented, fictional text. No OCR, extraction, generation or scoring inference was dispatched.

All six model IDs were **listed as available** in the catalogue. Five fictional-input quotes were returned:

| Fictional quote kind | Estimated SIE credits |
|---|---:|
| Blank Docling image | 186.000000 |
| Entity extraction | 5.000000 |
| Embedding | 31.000000 |
| Rerank | 56.000000 |
| Guard chat | 186.000000 |

This is just a snapshot of the rate book. It **does not confirm dedicated serving capacity, final production pricing, the account balance, an audio-transcription quote, an OCR PDF quote or vendor processing authorization**. Inference on real patient documents remains blocked. The sanitized result is in ignored private file `work/ocr-upgrade/sie-production-readonly-canary-20261201.json`.

## 3. Actual release configuration — operator actions (must be independently authorized)

1. Decide and **sign a NEW production-specific budget**, not the historical maximum 1,000 credits for a two-image pilot. Specify lifetime per-call, per-user, per-tenant, and global ceilings with ordered values `call <= user <= tenant <= global`. Record a genuine approval reference. Create a private mode-0600 copy of `docs/claimsathi-production-sie.env.template` in the operator's secure configuration store and populate the four approved numbers. The template deliberately contains no default positive credits. **No such approved production budget has been provided yet.**

2. Provision the SIE API credential through a vetted secrets manager/file into the Docker secrets directory as `sie-api-key`. In the image, the service runs as the `node` user (UID 1000); ensure the **mounted file and its parent directory** are readable/traversable by that service user, yet not group/world-accessible. Keep the file 0400/0600, owner-only, non-symlink, with no inline `SIE_API_KEY`. The other mounted files (encryption key, audit key, TLS key/cert, OIDC secret) must independently satisfy their existing secure-startup checks. Never copy credentials to Git, logs or email.

3. Obtain the data owner's permission and independent privacy review for the exact medical data that could leave the system. Review SIE vendor retention, compute infrastructure, residency, data-processing terms, and contractual conditions. Provider documentation says compute-provider infrastructure may retain requests/responses for up to seven days; **Relay is forbidden** here. Record the earlier failed LightOn request's final debit using actual provider evidence in the SIE console, including confirmation of usable balance. Official source: https://superlinked.com/docs/cloud/data-handling and https://superlinked.com/docs/cloud/faq.

4. Run the non-inference configuration audit with the **actual authorized production environment**:

   `node scripts/check-production-sie-config.js`

   The audit prints **only names and boolean results**, never credentials, raw cap amounts or private approval IDs. It exits with code 2 until all settings pass. To check the **actual mount and container UID**, after the operator has provided the secured volumes and reviewed non-SIE Compose settings, use `docker compose -f docker-compose.production.yml run --rm --no-deps --entrypoint node claimsathi scripts/check-production-sie-config.js` with the approved Compose environment loaded. The command invokes the audit, **not the app server**, and does not send data to SIE. Do not run a production container before infrastructure approval.

5. If an authenticated read-only production catalogue/quote check is separately authorized, run `node scripts/sie-production-readonly-canary.js --production-key` with `NODE_ENV=production`, `SIE_BASE_URL=https://api.superlinked.com`, and the protected **host-readable** `SIE_API_KEY_FILE`. It still uses **fictional inputs** and is not an inference capacity test; the script never pulls a patient bill or performs billable inference. This production-key canary has **not** been run, because no production key was supplied.

6. Have independent medical-bill OCR, insurance, data rights, security and deployment reviews pass. The existing strict preflight `scripts/phase1-production-deployment-preflight.js` reads the separately frozen, signed production release evidence; it cannot create approvals. Only an accountable operator may change `CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED=true` and set `CLAIMSATHI_SIE_BUDGET_APPROVAL_REFERENCE` *after* all those reviews and the provider billing reconciliation have been completed.

**Important:** Never treat a successful `docker compose config` or `getModel:available` as a production release. Paid capacity warmup would need its own new authorization and approved fictional test inputs; **none was attempted here**.

## 4. Verification commands and artifact paths

Source and checks:
- `sie-production-config.js`: secret-safe pure configuration review.
- `scripts/check-production-sie-config.js`: offline production-profile audit; no network.
- `scripts/sie-production-readonly-canary.js`: authenticated catalogue+quote-only on fictional inputs.
- `test-sie-production-config.js`: tests for absent approval, invalid caps, unsafe relay, off-by-default egress and nonbillable probe.
- `docker-compose.production.yml`: pinned models, dedicated-only routing, locked-down file-based key, disabled live processing, required operator limits.
- `docs/claimsathi-production-sie.env.template`: intentionally incomplete production-budget template, contains no secret.
- `scripts/phase1-production-deployment-preflight.js`: frozen release preflight with dedicated production SIE profile check.
- `docs/claimsathi-sie-central-spending-2026-12-01.md`: ledger, charge reconciliation, manual billing operator procedure.

Command `node --test test-sie-production-config.js test-sie-budget-controller.js test-phase1-production-deployment-preflight.js` is a synthetic test, not a production signoff.

## 5. Remaining genuinely blocked external items

The operator has not provided any **production SIE account credential, signed production spending limits, real OIDC/HTTPS credentials, independent data-owner/medical privacy approvals, or a settled provider billing statement**. No live patient traffic may be enabled until those and the production accuracy/security gates are complete. The historical 1,000-credit authorization applies only to the conditional two-excerpt real-OCR pilot and was not reused here.

Current source changes are still on branch `claimsathi/insurance-intelligence` in the existing dirty working tree. No commit, production deployment, patient upload or chargeable SIE inference was performed.

## 6. Final verification evidence (2026-12-01)

- **Full `npm run verify`: PASS.** 597/597 automated tests, deliverable verification PASS, 229 insurance-intelligence assertions across 38 scenarios, exit 0. Ignored local log: `work/ocr-upgrade/sie-production-config-full-verify-20261201.log`.
- **Synthetic rebuilt Docker application: PASS.** Running image served health/home, policy catalog, ledger and arithmetic API; Sharp/Poppler PNG/PDF crop checks passed. Exit 0; test containers removed. Ignored local log: `work/ocr-upgrade/sie-production-config-docker-smoke-20261201.log`.
- **Focused SIE configuration and budget tests: PASS, 55/55.** Includes a production-provider test showing live-dispatch-off makes zero SIE quote/paid calls; the focused tests were run after the related source code changes.
- **Production Compose syntax: PASS with explicitly fictional placeholder budgets/OIDC settings only.** No real secret mount verified or production server deployed.
- **Authenticated SIE development-key catalogue/quote canary: PASS.** Six model catalogue records available; five fictional quotes; 0 paid calls, 0 medical inputs, no dedicated serving proof.
- **Actual operator environment audit: BLOCKED (expected).** Missing real production SIE key, signed budgets, activation reference, and environment settings. Ignored report: `work/ocr-upgrade/sie-production-config-offline-20261201.json`.
- **Offline production release preflight v6: BLOCKED (expected), 16 checks.** Evidence status `PRODUCTION_RELEASE_BLOCKED_EVIDENCE_MISSING`, no deployment, 0 hosted inference. Ignored report: `work/ocr-upgrade/phase1-production-deployment-preflight-v6.json`.
- **Paid SIE inference this configuration task: 0 credits.** Existing unknown historical LightOn failure remains outstanding. No original hospital screenshot, cropped bill or other identifiable medical content was transmitted.

## 7. Existing SIE key recovered and production file mismatch fixed

The operator correctly pointed out that the SIE key was already configured. A direct, secret-safe inspection found an **actual nonempty key** in the already-Git-ignored `.env.local` (permissions `0600`). The startup template previously required **`SIE_API_KEY_FILE`**, so the old setting was not being picked up by production. This was a **credential-source mismatch**, not proof that the provider key was absent or invalid.

Added idempotent `scripts/prepare-sie-key-file.js --from-env-local` to create a mode-`0600`, create-only file at `work/production-sie-secrets/sie-api-key` inside a private mode-`0700` directory. It refuses unsafe `.env.local` source permissions, unexpected endpoint, existing different keys, symlinks and insecure target permissions. The working folder is Git-ignored. It never prints the API key, overwrites an already-different secret or enables inference. **This migration was executed successfully on the existing key.**

The `scripts/sie-production-readonly-canary.js --staged-key` path now verifies the protected file without inaccurately identifying the existing key as a separately provisioned production account. Using `NODE_ENV=production`, `SIE_BASE_URL=https://api.superlinked.com`, and the **absolute path** of the staging key, it made read-only model catalogue/quote requests with invented text and blank image only. **All six selected catalogue models available, five of five synthetic estimates returned, zero paid inference calls and no patient inputs.** Ignored report `work/ocr-upgrade/sie-staged-key-readonly-canary-20261201.json`.

A network-disabled `node:22-alpine` container running as production UID `1000` successfully opened the bind-mounted file, confirming the owner-only secret is readable by the container runtime without weakening `0600` permissions. The already rebuilt ClaimSathi image `claimsathi-smoke-41415-claimsathi:latest` also ran the real offline `scripts/check-production-sie-config.js` as nonroot UID 1000 with this key mounted read-only, **no network**, and explicitly fictional budgeting/OIDC fields. It reported **all model, dedicated-routing, protected key and fictional-credit checks PASS; only the live-dispatch-off gate BLOCKED**, as designed. Ignored report: `work/ocr-upgrade/sie-protected-key-container-profile-check-20261201.json`. The fictional caps/approval reference used in this no-network test are **not stored as an approved production configuration**.

This **closes the local API-key wiring issue**, but it **does not** imply a separately issued production-account credential, verified usable credit balance, account-level LightOn billing settlement, real hosted dedicated inference capacity or approved processing of private hospital records. The production Compose template still needs the **other** approved secrets, real OIDC/HTTPS settings, qualified data-source rights and signed budget before any live deployment. `CLAIMSATHI_SIE_PRODUCTION_DISPATCH_ENABLED` remains **false**.
