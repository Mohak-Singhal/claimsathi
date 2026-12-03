# ClaimSathi — centralized production SIE credit/dispatch control

**2026-12-01 | Implementation complete, simulated integration tested. NOT live-patient production certification.**

## 1. What is guarded

The Node app's shared `sie-provider.js` now creates **one credit policy** for hosted Superlinked SIE in `NODE_ENV=production`. It wraps both the primary and selective-retry SIE clients and the temporary time-bounded retry client. All runtime inference reached through those clients must use one of the metered SDK calls:

- `extract`: document/image OCR, text entity extraction, PII redaction, classification, grounding, Readiness Decide, speech transcription.
- `encode`: embeddings, semantic retrieval.
- `score`: reranking.
- `chatCompletions`: image QA, bill structured suggestions, translations and guard-model generation.

An unknown/unbudgeted SDK function is rejected. `getModel` and `close` are nonbillable, and even the nonbillable `estimate` requires an authenticated production user scope because its payload may include sensitive records. Nonproduction local/synthetic behavior retains its prior client configuration. **Standalone evaluation scripts that instantiate their own SIEClient are separate tooling**; do not use them for production patient inference or treat their spending as included in this application's ledger.

Every production request follows `withSIEScope` from the OIDC-authenticated `req.claimsathiActor`, binding a trusted `user_id` and `tenant_id` through AsyncLocalStorage. Unauthenticated inference fails **before the quote can transmit content**. This is an identity/spending gate; independent data-source rights and request-specific consent remain separate application and legal prerequisites.

## 2. Exact budgeting and durable audit

The operator must configure four **cumulative lifetime** caps in SIE credits. Credit arithmetic uses **integer microcredits**, not floating point.

| Variable | Role |
|---|---|
| `CLAIMSATHI_SIE_CALL_MAX_CREDITS` | Maximum for one quoted dispatch |
| `CLAIMSATHI_SIE_USER_MAX_CREDITS` | Cumulative debit + outstanding reservations for one authenticated user within a tenant |
| `CLAIMSATHI_SIE_TENANT_MAX_CREDITS` | All users of one tenant together |
| `CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS` | All tenants and users on the same shared ledger |

Accepts decimal strings with up to six places. Startup rejects missing, zero and invalid caps. Production preflight requires `call <= user <= tenant <= global` (the application also enforces every independent cap). **These are new production operational budgets; do not reuse the user's old conditional 1,000-credit, two-real-excerpt pilot approval as an unrestricted production allowance.** Example numbers are deliberately not prefilled in the production Compose template.

Before each inference:
1. Verify authenticated OIDC scope and the health/integrity of the private HMAC-chained ledger. An already-unknown or unexpectedly expensive debit freezes spending for all tenants.
2. Prepare the exact quote endpoint and SDK-shaped request payload; the `getModel`/quote preflights already in existing routes still apply. A new SDK `estimate` is always requested immediately before dispatch, for `/v1/extract/:model`, `/v1/encode/:model`, `/v1/score/:model` or `/v1/chat/completions`. Quotes are **nonbillable**, but input still goes to SIE and needs consent.
3. Enforce operation-specific OCR image/PDF/retry caps **again** on the new quote, then the global per-call cap. Abort when amount/rate-book is missing or invalid.
4. Under a create-exclusive filesystem lock, verify all aggregate caps using already settled actual costs plus still outstanding quoted reservations; append and fsync a `reserve` record. No other worker using the same ledger may oversubscribe it.
5. Append and fsync `dispatch` **before** one call to the underlying SDK. Set `waitForCapacity:false`, primary and retry SIEClient constructor `provisionTimeout:1000`, and chat `provisionTimeoutMs:1000` to bound most SDK capacity/cold-start retries; there is no application-level retry/fallback.
6. If the returned provider metadata contains an actual settled debit, append and fsync `settle` with exact credits. This works for native batch results where SDK attaches request billing to the first returned item. If the response has **no settled debit**, or the call times out/fails, append `uncertain`, retain the prior credit reservation and globally deny all further paid inference until billing is reconciled.

The append-only `DATA_DIR/sie-usage/inference-events.jsonl` uses HMAC-SHA256 chaining with the *existing external audit key*. File mode 0600; directory mode 0700; an exclusive lock prevents simultaneous reservations. Stored fields are sequence, previous hash, event type, hashed attempt input, model, operation, HMAC-hashed tenant and user identifiers, quote, settled cost and rate-book. **No OCR text, prompts, patient names, raw user IDs, images or provider API key** are written. Provider request IDs and reviewer names are also HMAC-hashed. A malformed/truncated/modified chain, overly permissive file mode, symlink or stale lock fails closed.

**Operational limitations:** This implementation uses a POSIX lock and local shared-volume ledger. Every application instance must use the **same reliable filesystem** and audit HMAC key; separate replicas with independent volumes would not share quotas. A clustered/high-throughput deployment should migrate to a transactional database with distributed locking and append-only signed audit storage, then conduct multi-process crash/recovery/load tests. The local ledger cannot prove SIE's *account balance* or reconstruct historic charges made outside this application. A freeze does not reconcile the earlier unknown LightOn charge automatically. The installed SIE SDK may still retry worker-loading responses internally despite the wait flag; this mechanism guarantees application dispatch logging, not absolute one-on-the-wire network attempts.

## 3. Manual reconciliation with provider evidence

After an ambiguous or unusually expensive request, the relevant SIE account owner must check **Usage & billing → Export CSV** or get a written support resolution (https://console.superlinked.com). Find the specific provider request, final debit and whether more charges could post. Export the evidence to a **restricted 0600 private local file** (never commit it). Before unfreezing, review the corresponding attempt row in `inference-events.jsonl`. If the process crashed and left a `reserved` or `dispatched` record, investigate the SIE usage export; do not assume it was free.

**Operator-only, offline command**, with the same `DATA_DIR`, four budget variables and externally secured `CLAIMSATHI_AUDIT_KEY_FILE` set in the environment:

```sh
node scripts/reconcile-sie-billing.js \
  --attempt '<UUID from private ledger>' \
  --charged '<exact settled credits, e.g. 0.000000>' \
  --statement-file '/absolute/private/path/to/provider-usage-evidence.csv' \
  --reviewer '<actual accountable operator identity>' \
  --confirm REVIEWED_PROVIDER_STATEMENT
```

This code **never calls SIE or sends medical data**, never deletes the old event, never silently resets a budget, and prints only safe status, the receipt hash and attempt ID. It records an append-only `reconcile` for unresolved dispatches, or `acknowledge_overquote` for an already known charge exceeding its quote. The operator's file and attestation are **not independently verified by code**: the actual provider statement and reviewer identity must be real, audited externally. If a statement shows credits above the cap, the recorded cumulative debit still counts, and subsequent dispatch remains blocked by the cap until an authorized new budget is configured. **Never delete or truncate the ledger to clear a charge.**

If `inference-events.lock` persists after process failure, an authorized operator must verify that no process owns the lock and inspect/backup the tamper-evident ledger *before* removing the stale lock. No automatic stale-lock takeover occurs. Loss of the HMAC key makes ledger recovery impossible without externally verified signed migration evidence.

## 4. Integration and safety boundaries

- Source: `sie-budget-controller.js`; operator reconciliation: `scripts/reconcile-sie-billing.js`.
- `sie-provider.js` creates protected production clients and rechecks modality-specific quote ceilings, including when the rate book changes between two quotes.
- `server.js` binds identity to every authenticated API request and supplies the existing audit key and shared data volume. No unauthenticated background job may bypass this actor context.
- `docker-compose.production.yml`, `.env.example` and `scripts/phase1-production-deployment-preflight.js` require explicit budgets.
- `Dockerfile` includes the new module. `package.json` includes its tests in the regular and portable CI suite.

**Explicit exclusions:** The historical two-excerpt pilot is still waiting for independent privacy clearance, data-owner hosted processing permissions, prior LightOn billing reconciliation, and separate reference annotations. The model accuracy, production OIDC installation, legal data-processing agreement, insurance professional review, dedicated SIE model canaries, throughput/load testing and cross-tenant penetration testing **have not been independently certified**. Existing per-route consent checks still need end-to-end review; the spending ledger is not a substitute for consent.

## 5. Verification

- Focused mocked SDK tests verify exact decimal math, individual and aggregate caps, simultaneous reservations, no quote without an authenticated scope, input/personal-identifier privacy, create-only HMAC audit persistence, tampering and stale-lock denial, unknown/missing charge freeze, real provider-result batch metadata shape, and operator evidence reconciliation.
- A separate **read-only, no-inference** SIE Serverless quote check used only invented text, and all four quote body forms returned a rate-booked estimate: 31 credits encode, 56 score, 5 extract, 186 chat. Prices are time-sensitive and not budget approvals. No medical data or paid calls were involved.
- The full application `npm run verify`, CI security checks, production Compose config and synthetic Docker smoke must be rerun on the finalized code snapshot before claiming regression completion. None of these tests alone confers permission for real-patient production deployment.

**Decision: CENTRALIZED_SIE_SPENDING_GUARD_IMPLEMENTED; MEDICAL_PRODUCTION_RELEASE_STILL_BLOCKED.**

## 6. Actual run outcomes (final engineering handoff)

- The full `npm run verify` completed successfully on the integrated controller: **587/587 tests**, deliverable verification PASS, **229 insurance-intelligence assertions across 38 scenarios**, exit 0. Read-only log in ignored `work/ocr-upgrade/sie-central-spending-full-verify-20261201.log`.
- The synthetic actual-container smoke completed **PASS**, including rebuilt image, localhost health/home, financial/policy APIs, Sharp PNG crop, PDF page 3 and Poppler/hash checks. Ignored log `work/ocr-upgrade/sie-central-spending-docker-smoke-20261201.log`. No paid SIE or medical input.
- After the full run, a final SDK hardening correction set the **production primary constructor** `provisionTimeout:1000` to cap native extract/encode/score capacity retries. The focused final source snapshot passed **45/45** tests in `work/ocr-upgrade/sie-central-spending-final-focused-20261201.log`. The full verification and Docker smoke ran **before this one-line timeout adjustment**; they do not independently validate that final one-line change (the focused test does).
- The revised production Compose syntax check passed using **fictional placeholder env settings** (no deployment). The refreshed offline production preflight v5 is correctly **PRODUCTION_DEPLOYMENT_BLOCKED**, 15 blocked checks, including explicitly missing production credit budgets and external insurance/privacy/accuracy approvals; **0 provider calls, 0 production deployments**.
- Read-only SIE exact-shape quotes were fetched for all four covered operation types using **fictional text**; no chargeable call occurred.
- Operator billing reconciliation CLI passed a synthetic test, recording one new append-only `reconcile` event and keeping provider calls at zero.
- No code changes were committed and no existing unrelated dirty state was reset. The prior conditional 1,000-credit two-excerpt pilot remains restricted and unspent.

**Engineering result:** cost/dispatch controls integrated and test-covered for a single shared-volume production app, but not real-data production release. External signoffs, live cost reconciliation and multi-node durability/load testing still remain.
