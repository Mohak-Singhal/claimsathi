# ClaimSathi — Seven-gate validation and release handoff

**2026-12-01 | ENGINEERING PREPARATION COMPLETE; PRODUCTION RELEASE BLOCKED**

This is a local, fictional-data-only engineering handoff. It is not a professional insurer, privacy, medical, language, or production authorization.

## P0: Real hosted SIE testing
Engineering: Existing expense/Decide/vision/translation provider adapters have tested non-billable model metadata and cost quotation, with synthetic mock API tests.
External: Approve chargeable credits and lawful processing, then run frozen fictional inputs and collect raw response, latency, failure, billing and budget evidence.
Status: **PAID MODEL QUALITY TESTING PENDING**. No paid inference performed.

## P0: Independently validated classification benchmark
Engineering: 84-case prospective synthetic unlabeled manifest and frozen-evidence benchmark contracts; separate offline scorer that counts missing, incorrect and abstained outputs.
External: Two verified independent primary labelers plus independent adjudicator; label commitment and source/model freeze before live hosted predictions; score all 84 cases and audit actual costs.
Status: **GOLD LABELS / HOSTED PREDICTIONS PENDING**. Historical 37/42 (88.1%) is a prior pipeline's synthetic metric, not GLiClass accuracy.

## P0: Insurance expert signoff
Engineering: Existing exact-version policy/rule contracts and source-bound nine-rule reviewer packet.
External: Independently verify professional credentials and document the source-by-source policy interpretation approval, rejection, or disagreement resolution.
Status: **PACKET PREPARED; UNSIGNED**.

## P0: Privacy and real-patient data authorization
Engineering: Local identifier screening, redacted secondary inference copy, synthetic security tests and a source-authenticity checklist.
External: Legal/DPO review of permissions, processing purpose, current consent, retention, vendors and privacy/security obligations.
Status: **PACKET PREPARED; UNSIGNED**. Regex-based PII screening cannot fully anonymize medical records.

## P1: Production deployment and security
Engineering: Production Compose template, secure mode, offline preflight, retention/backup tools and security regression tests.
External: Production environment, verified OIDC/TLS credentials and keys, tested operations and backups, approval for real hosting and independent release signoff.
Latest local production preflight v3 against release gate v8: **PRODUCTION_DEPLOYMENT_BLOCKED, 14 blocked checks**, no deployment initiated.

## P1: End-to-end UX
Engineering: Actual headless Chrome synthetic claim workflow covers source inspection, warnings, readiness translation, approval/lock/export; added Hinglish and consent-negative browser checks.
External: Moderated consent-based usability/accessibility review on fictional data, plus independently observed task completion and participant feedback.
Status: **ENGINEERING TESTS AVAILABLE; HUMAN USABILITY PENDING**.

## P1: Hindi/Hinglish quality
Engineering: All 13 English/Hindi/Hinglish generic checklist phrases checked for one-to-one mapping, formatting, source preservation and obvious unsafe payout assertions.
External: Qualified bilingual reviewers validate semantic meaning, terminology, comprehensibility, context, and medical/insurance safety; correct weak translations.
Status: **LOCAL QA PASS; QUALIFIED LANGUAGE REVIEW PENDING**. Paid translation remains off.

## Generated local handoffs
- Seven-gate offline inventory: work/release-readiness/claimsathi-seven-gates-2026-12-01.json and .md
- Bilingual quality reviewer form: work/release-readiness/hindi-hinglish-quality-review-v1.json (13 items; verdict fields blank)
- Seven-task human usability reviewer form: work/release-readiness/human-usability-review-v1.json (all observations blank)
- SIE budget authorization form: work/release-readiness/sie-spending-authorization-v1.json (no spending permission)
- Existing insurance review: work/public-phase2-4/phase2-qualified-review-template-v1.json
- Existing privacy/source review: work/public-phase2-4/phase3-authenticity-review-template-v1.json
- Existing 84-case blind evaluation handoff: work/public-phase2-4/phase4-blind-evaluation-handoff-v1.json
- Protected original unlabeled prospective manifest: work/prospective-expense/unlabeled.json (do not edit to add gold labels)
- Production preflight: work/ocr-upgrade/phase1-production-deployment-preflight-v3.json and .md

## Repeatable local commands
- npm run gate:release-status
- npm run eval:smart-classifier
- node --test test-readiness-locale-quality.js test-release-gate-status.js test-seven-gate-packets.js
- npm run browser:acceptance
- npm run verify
- npm run security:verify

Previous non-billable example SIE quote sizes: GLiNER2.5-Decide 15 credits; GLiClass expense classification 20; Hy-MT2 translation 855; Qwen3.5-4B visual bill QA 299. Quotes vary; live cost controls must be reviewed per request. All spending caps that would activate new paid services remain unapproved. Never bypass the provider-availability, input-consent and price checks.

**HACKATHON:** Synthetic prototype may be demonstrated with limitations clearly stated.
**REAL PATIENTS / PRODUCTION:** Block until all applicable independent professional, privacy, security and operational approvals are verifiably complete.
