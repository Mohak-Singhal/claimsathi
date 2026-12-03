# ClaimSathi — production-grade application using Superlinked SIE

**2026-12-01 | Engineering hardening in progress — NOT production certified, NOT authorized for real patient intake.**

## Product intent

ClaimSathi is a **source-linked, human-reviewed Indian medical reimbursement preparation platform**. It should help claimants organize bill and policy evidence, extract values, spot source inconsistencies, ask for missing documents and generate a reviewable insurer query or claim package. It must not independently determine insurer coverage, calculate a binding settlement, move funds, submit claims without approval, or claim insurer authority.

**Superlinked SIE is the AI inference layer**, not an optional demo dependency. Keep the established `sie-provider.js` gateway for document OCR, speech transcription, entity extraction, semantic retrieval/reranking, model-assisted structured candidate suggestions and outgoing-language safety. Business calculations, evidence reconciliation, policy-version boundaries and approval remain deterministic, source-bound and human-controlled.

## Production architecture

```text
Claimant browser (HTTPS)
  -> trusted reverse proxy / OIDC SSO / tenant and RBAC enforcement
  -> ClaimSathi Node.js application API
      -> upload validation, consent state and data-permission policy
      -> encrypted claim originals + source SHA256 + retention ledger
      -> SIE request policy (only approved fields; source hash; privacy/region/vendor)
          -> exact input quote + account/tenant aggregate reservation + immutable attempt ledger
          -> Superlinked SIE Serverless dedicated inference (X-SIE-Remote: forbid)
              -> OCR Docling, text extraction, audio, embeddings, rerank, safety model
      -> typed extracted proposals with page/line confidence and unknown fields
      -> exact-paise arithmetic + policy-edition/evidence checks
      -> human correction, dispute, explicit approval and outgoing safety guard
      -> auditable, review-only insurer document package export
```

**Sensitive-source boundary:** The original document is stored privately and encrypted. A specifically consented and rights-cleared copy is sent to SIE; only minimum necessary content and only to an approved provider/region. SIE outputs are *proposals*, not adjudicated facts. No background transfer of private patient data; the application must fail closed when privacy/vendor approval or SIE readiness is absent.

## Production transport improvements implemented in this pass

- `sie-provider.js`: The shared primary SIE client **now sends `X-SIE-Remote: forbid`** for *all* model operations in `NODE_ENV=production`; existing selective OCR retry transport uses the same dedicated-only policy. Rejects Relay opt-in, unexpected SIE endpoint and unprotected/missing credential configuration. Relay-only models are expected to refuse or wait, never to be silently rerouted. Local synthetic demo keeps its prior routing.
- `sie-credential.js`: `SIE_API_KEY_FILE` supports a separately mounted **absolute file** with owner-only permissions (0400/0600). It rejects symlinks, world/group-readable files, simultaneous API key environment+file configuration, empty/oversized/malformed content, and direct environment-key use in production. The actual key value is never logged or written to preflight output. Local demo can still use `SIE_API_KEY`.
- `docker-compose.production.yml`: Removes `SIE_API_KEY` environment injection, requests `/run/claimsathi-secrets/sie-api-key` from the protected mounted secrets directory, and explicitly refuses Relay overrides. Operator must set file ownership/read permissions compatible with the container `node` user.
- `scripts/phase1-production-deployment-preflight.js`: Adds dedicated-only serving gate and checks file-backed credential validity without printing the key. The preflight remains **read-only** and cannot bless real consent or a production release.
- `.env.example` and existing regression files updated accordingly. Tests verify default Relay prohibition, absent/ambiguous/unofficial credentials, symlink/world-readable rejection, protected Compose configuration and backward-compatible development mode.

**Important limitation:** The installed SIE SDK may still retry some pre-execution worker-loading errors even when `waitForCapacity:false`. Unknown billing after a failed or timed-out hosted request must be reconciled before any manual rerun. The current app does **not** yet have a complete cross-request, tenant-wide production-grade SIE spending reservation/settlement service for every model modality.

## Official SIE processing constraints to document in contracts

- Dedicated-only routing through `remote: "forbid"`: https://superlinked.com/docs/cloud/sie-relay
- SIE Serverless does not promise zero data retention: compute-provider payloads may persist up to **7 days**; realtime requests are not used to train models: https://superlinked.com/docs/cloud/data-handling
- SDK and HTTP cold-start/retry behavior: https://superlinked.com/docs/cloud/retries
- Usage/billing exports and charges: https://superlinked.com/docs/cloud/faq

**These public statements are NOT a data-processing agreement or independent patient consent.**

## Release plan with acceptance criteria

### Stage 0 — engineering integration (PARTIALLY DONE)

- Working SIE client with OCR, transcription, extraction, semantic ranking and guarded output.
- Secure OIDC and encrypted local storage skeleton, source-linked evidence and synthetic browser/Compose tests.
- Price-quote enforcement for hosted image/PDF OCR, selective retries with explicit operator model/caps, and low-confidence/human-review holds.
- Newly added dedicated-only production transport and secret file protection.

**Still required for Stage 0:**
- Audit **every** SIE invocation for individual/tenant/global exact-credit cost reservation, per-model quote, rate book, timeout, accounting ledger, unknown-debit reconciliation and no unintended retries.
- Explicit input rights/consent check for every AI egress point including speech, classification, embeddings and output safety; privacy-constrained output logging.
- Complete end-to-end audit that **every** generated message/export/secondary endpoint goes through the server-side outgoing guard.
- Model/profile/revision pinning, dedicated-capacity canary/warmup, load tests, idempotency and controlled model-failure modes.
- CI and independently re-run integration tests from a clean, secret-free checkout.

### Stage 1 — consented limited real-bill pilot (BLOCKED BY EXTERNAL EVIDENCE)

- The operator's existing **1,000-credit cap** is for **no more than two approved de-identified table excerpts**, not a blanket production SIE budget.
- Required before any medical-source transfer: **independent pixel-level de-identification review**, original-source **data rights and SIE/vendor processing agreement**, provider's **prior LightOn failed-charge settlement** and available-credit check.
- Two independently blinded finance/medical invoice annotators and a separate adjudicator need to resolve the gold labels (including the preserved ₹0.19 visual arithmetic discrepancy in one image).
- After approvals: nonbillable exact-input quote, no more than four explicitly authorized comparisons (Docling/GLM), create-only dispatch ledger, no charge-unknown replay, report **actual** latency/debits/matching fields; review artifacts without clinical/PII text leakage.
- The 2-excerpt study is an **engineering pilot**, not statistical production certification.

### Stage 2 — independent AI and insurance-domain acceptance (NOT DONE)

- Representative, rights-cleared Indian hospital invoices **as genuinely distinct complete documents**, two independent labels and independent adjudication; freeze evidence before hosted evaluation.
- Meet the declared gate thresholds: ≥95% line precision and recall, ≥95% field F1, ≥99% exact totals and the required financial confidence bound. Stratify by handwriting, scans, hospital layout and language; count abstentions and unreadable images as failures rather than excluding them.
- Independently validate the 84-case expense classifier with qualified assessors; prior 37/42 hosted result (88.1%) is below the stated 95% target.
- Verify exact UIN/policy-edition clauses, financial calculation precedence, schedule-specific assumptions and insurer query safety with qualified independent insurance professionals.
- Obtain qualified Hindi/Hinglish comprehension and real-user accessibility/usability studies.

### Stage 3 — production security, operations and organizational release (NOT DONE)

- Real registered HTTPS origin and production OIDC identity provider/roles, tenancy isolation, tenant-safe uploads, request body/compute quotas, abuse protection and cross-tenant security tests.
- Tested encryption/key lifecycle, vault/HSM/secret ownership, scheduled offsite encrypted backups, restore drills, data deletion/backup propagation, logging and monitoring that exclude patient text, incident-response drills.
- Document consent, notices, DPDPA and jurisdiction/contract considerations, retention and third-party processing rights, security review and independent penetration test.
- Perform deployment in the real environment, load and failover tests and operational alert verification. Docker on a developer machine is not a release test.
- Independent privacy/security/insurance sign-off; execute production preflight with *actual* evidence, and only then authorize live patient intake.

## Change control

Prior working tree includes many pre-existing modified/untracked files. This task intentionally preserves them; no `git reset`, merge, automatic commit, production deployment or paid model run is permitted by this report.

**Decision: Production SIE transport and credential hardening implemented; release still BLOCKED pending engineering integration completion, independent real-world accuracy, source/vender processing rights, financial billing reconciliation and operational sign-off.**

## Read-only SIE model catalogue check in this pass

Authenticated **nonbillable** `getModel` calls checked the existing SIE account for: `docling:ocr` (image/document), `Qwen/Qwen3Guard-Gen-4B` (text), `openai/whisper-large-v3-turbo` (audio), `fastino/gliner2-base-v1` (text), `BAAI/bge-m3` (text) and `Qwen/Qwen3-Reranker-0.6B` (text). All six returned `state: "available"` in the model catalogue. No patient document or prompt was sent; there were **zero inference calls**.

**This is NOT proof of dedicated non-Relay serving or runtime capacity**: the returned metadata did not disclose a dedicated-serving status and cold/Relay-only models can still refuse requests with `remote: "forbid"`. Verify production deployment readiness on fictional inputs only, with current quotes, exact planned budgets and explicit operations approval. A production release cannot be inferred from catalogue visibility.

## Final integration verification and packaged runtime

- **`npm run verify`: PASS** on the completed source snapshot, **569/569 Node tests**, deliverable verification PASS, **229 insurance-intelligence assertions across 38 scenarios**. Local evidence: ignored `work/ocr-upgrade/production-sie-hardening-verify-20261201-v2.log`. An earlier verification launched while Dockerfile was not yet updated yielded 568 pass/1 fail for the missing new source file; this was corrected, then the clean full rerun passed.
- **Synthetic Docker image build + runtime smoke: PASS** with Kiri engine (Docker Server **27.5.1**), isolated credential-free public Docker registry configuration, on host port 33909. The actual rebuilt container served health/home and policy/catalog/ledger/scenario APIs; native Sharp PNG cropping, PDF page 3 raster/crop, Poppler, and hash checks passed. No real claimant records or hosted SIE inference used. Local evidence: ignored `work/ocr-upgrade/production-sie-hardening-docker-smoke-20261201-v4.log`; process exited 0. Earlier smoke attempts failed due a missing OrbStack daemon, Docker Hub credential helper and isolated Docker CLI Compose plugin configuration; these **local tooling issues were resolved** for the Kiri run, with no repository-wide Docker config changes.
- **Production Compose syntax validation: PASS** using only fictional placeholder environment values. Actual production deployment **NOT performed**.
- **Production offline deployment preflight v4: BLOCKED** (14 checks, including actual OIDC/HTTPS/secrets/operator confirmations and independent medical/vendor release evidence). It correctly records 0 SIE calls and no real patient processing.
- **Read-only authenticated SIE catalogue:** six app models returned `state:available`, but a catalog listing does not prove dedicated capacity or a successful production execution.
- There were **no new chargeable SIE calls, no new medical data sent to SIE and no deployment of a production service** in this hardening task.

The successful synthetic Kiri build shows image packaging and runtime compatibility, not production data-handling approval or host hardening.
