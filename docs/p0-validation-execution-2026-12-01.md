# ClaimSathi P0 execution — 1 December 2026

**Status: P0 engineering preparation advanced; no independent P0 approval gates have been satisfied.** Only fictional text and read-only model metadata/pricing were used. No patient documents, chargeable inference, simulated professional signatures or production deployment.

## 1. Real SIE model testing
The new command npm run p0:sie:quote reads protected local SIE credentials without printing them, invokes only the SDK getModel and non-billable estimate operations, and checks model inputs/outputs and example prices. It NEVER calls a model's inference operation.

Observed on 2026-12-01:
- knowledgator/gliclass-instruct-large-v1.0: available; non-billable synthetic classification quote **20.000000 credits**.
- fastino/GLiNER2.5-Decide: available; non-billable generic checklist quote **15.000000 credits**.
- Rate-book version: 2026-11-29-production-bootstrap-v63.
- No chargeable inference was performed. These example quotes do not establish actual model correctness, reliability or costs on other inputs.

Before paid testing, obtain explicit budget approval for an identified model and capped total and per-request credits; authorize any vendor data processing; freeze the fictional test set; and log failures, latency, abstentions and reconciled provider charges. Do not put real patient records into this prototype without independent approval.

## 2. Independent expense classification benchmark
New command npm run p0:benchmark:prepare created three separate, blank, unsigned 84-case annotation worksheets bound to unchanged canonical manifest SHA-256:

17e1a23b1cd0607e85ba300ee4d49452aedeffc35d9a9642696d7a3968af81f0

Worksheets:
- work/p0-external-review/prospective-84-reviewer_a-unsigned.json
- work/p0-external-review/prospective-84-reviewer_b-unsigned.json
- work/p0-external-review/prospective-84-independent_adjudicator-unsigned.json

Each includes fictional descriptions, the frozen 21-category catalog, empty classification fields, and blank evidence, timestamps, independent identity and signature references. No model predictions or gold labels were inserted.

External next steps: authenticate two independent primary labelers and a distinct adjudicator. Independently label and resolve disputes without seeing model predictions. Freeze and record label commitments, model and source manifests *before* hosted inference. Run all 84 cases with a separately authorized budget; preserve abstentions, missing predictions and failures in the denominator; then independently audit results. At least 80 correct of 84 would achieve a 95% observed point estimate but is not by itself production approval.

## 3. Qualified insurance expert validation
Existing source-bound nine-rule professional review:
work/public-phase2-4/phase2-qualified-review-template-v1.json

The nine rules' external signature and verified reviewer identity fields remain blank. Independent professionals must verify policy wording, exact UIN/edition, applicable schedule/endorsements, exceptions, precedence and complete source references before signing each disposition. No automated policy payout or reimbursement logic may be authorized from template completion alone.

## 4. Privacy and real-patient-data authorization
Existing source authenticity and privacy review:
work/public-phase2-4/phase3-authenticity-review-template-v1.json

All independent verification fields remain false, and professional attestation and consent/processing-authority references are absent. Local PII scanning and protected evidence processing reduce risks but do not guarantee clinical text anonymization. Initial hosted OCR/PII/vision operations may still receive identifiable data when authorized. Obtain a qualified legal/privacy assessment of purposes, lawful basis, processor agreements, information security, retention/deletion, access, consent and incident response before testing real patient records.

## Additional P0 evidence-quality audit

A read-only, strict file-level audit is now available: `npm run p0:audit`. It checks the unchanged 84-case manifest binding, separates the two primary reviewers from adjudication of disagreements only, detects unknown categories or copied identities/signatures, and reports missing insurance rules, privacy attestations and paid-SIE authorization.

On 2026-12-01 it reported **0/84 primary reviewed cases**, **9/9 insurance rules incomplete**, **5 privacy custody checks without external verification**, and no approved SIE spending cap. The audit never authenticates a signature or changes a release gate, even when submitted files assert an approval. Actual reviewer identity and legal authority must be verified outside the repository.

## Reproducible engineering checks
- node --test test-p0-external-readiness.js
- npm run p0:sie:quote (non-billable metadata and quote only)
- npm run p0:benchmark:prepare (one-time unsigned worksheet generation; refuses overwrite)
- npm run verify
- npm run security:verify
- npm run gate:release-status

**Current release decision: P0 EXTERNAL REVIEW AND PAID MODEL VALIDATION PENDING.** Engineering checks, synthetic tests, model catalog access and unsigned worksheets are not insurance, privacy or production approvals.
