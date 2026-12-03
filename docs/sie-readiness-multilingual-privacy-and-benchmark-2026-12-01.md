# ClaimSathi — Four-capability implementation, verification and external gates
2026-12-01 | Engineering handoff | No production/insurance adjudication approval

## 1. Smart Claim Readiness + SIE Decide
- claim-readiness.js computes a local document-preparation checklist from bill OCR review, visual verification, expense classification disagreement, and the presence or absence of uploaded schedule and discharge documents.
- GET /api/claims/:claimId/readiness?locale=en|hi|hinglish requires read authorization, uses no model credits, and never computes policy coverage, eligible value or payable amount.
- POST /api/claims/:claimId/readiness-decide requires explicit SIE consent, an expected source-state hash, an operator-approved spending cap, live model metadata, and a non-billable estimate. Only generic allowlisted issue codes leave the process. SIE is advisory only; its output cannot clear a blocker or alter the claim.
- Live SIE catalog confirms fastino/GLiNER2.5-Decide is available (text input, JSON output). Non-billable quote for a synthetic checklist was **15 credits** on rate book 2026-11-29-production-bootstrap-v63. Hosted response behavior has NOT been tested. The model ID is pinned in the private environment. SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS remains unset. The allowed operator cap is at most 100 credits.

## 2. Hindi and Hinglish translation
- Local bilingual checklists provide generic action text in Hindi/Devanagari or Hinglish/Latin without model charges. Each line preserves the original English phrase and never overwrites policy wording, medical details, or confirmed claim values.
- POST /api/claims/:claimId/readiness-translate is an optional, consented SIE translation of fixed generic administrative phrases only. It checks model availability, the exact request quotation, and ordered line-count alignment; it labels every response unverified.
- Live catalog confirms tencent/Hy-MT2-1.8B is available for text input and token output. A non-billable quote for a synthetic checklist and 700-token output was **855 credits**, with 64/128/256-token quotes of 497/533/605 credits. Costs can change. The model ID is pinned, but SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS is intentionally unset, so no paid translation is possible. The operator-set cap is bounded at 1000 credits; approval of this cost is separate and required.

## 3. PII screening and redacted working copies
- privacy-screen.js scans locally for email, Aadhaar-like sequences, PAN, Indian mobile numbers, labelled patient and policy details, DOB and labelled bank information.
- GET /api/claims/:claimId/privacy-screen?document_id=... checks original file integrity and returns type/count only, never raw clinical text. It makes no SIE calls. Scans longer than 30,000 characters are explicitly partial.
- Existing SIE enrichment now uses locally screened and model-redacted working copies for downstream document classification, translation and duplicate-row embeddings. The original source remains unchanged. Local redaction is still applied when the model-based PII step fails.
- LIMITATION: hosted OCR, initial PII detection, and image models may still receive consented raw clinical text or pixels. Regex-based detection cannot find every name, medical detail, identifier, unusual format or contextual PHI. These changes are risk reduction, NOT proof of anonymization. Data processing authority, consent, vendor terms and independent privacy review are mandatory.

## 4. Smart Classifier Accuracy Benchmark
- smart-classifier-benchmark.js scores offline predictions against the existing synthetic historical held-out labels. Missing predictions and abstentions stay in the denominator. It provides accuracy, coverage, macro F1 and per-category precision/recall/F1; it rejects duplicate IDs and unsupported category IDs.
- scripts/score-smart-classifier.js has no SIE credential use or model calls. npm run eval:smart-classifier currently reports PENDING_HOSTED_MODEL_PREDICTIONS until a separate predictions file is supplied.
- Example invocation: npm run eval:smart-classifier -- --predictions path/to/predictions.json
- Predictions must supply schema_version 1.0, split heldout, model ID, SHA-256 of the canonical gold dataset object (as an identity contract, never included in model input), and a cases array with opaque case ID, PREDICTED category ID or ABSTAINED/null. Omitted predictions count as incorrect. Output is non-overwriting when an output path is selected.
- Historical 37/42 (88.1%) reflects an earlier expense embedding/reranker benchmark. It is NOT an observed score for the newly integrated GLiClass classifier. Even perfect retrospective synthetic scores always retain independent_acceptance=false and production_ready=false.
- Real Phase 4 acceptance still needs the 84-case preregistered blind benchmark with independently authenticated labelers and adjudicator, frozen gold and inference settings, lawful data access, hosted predictions and third-party audit. A 95% point estimate alone is not production validation.

## User workflow
Open Your Review, choose Smart Claim Readiness, select English/Hindi/Hinglish and click the local readiness button. To invoke SIE Decide or SIE translation, use current processing consent and arrange a separately reviewed spending cap; neither is enabled by default. Under Bill line review / SIE evidence pass, click Check identifiers locally to preview category counts without external model calls.

## Verification
Run:
- node --test test-claim-readiness.js test-readiness-live-api.js test-smart-classifier-benchmark.js
- npm run eval:smart-classifier
- npm run verify
- npm run security:verify
- npm run browser:acceptance

The synthetic tests and read-only provider catalog/quote checks are engineering evidence, not authorized real-patient validation, live Hindi quality tests, or independent insurance reviewer sign-offs.
