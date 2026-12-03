# ClaimSathi Insurance Intelligence — limitations and verification

Verification date: 2026-11-30. Status: engineering prototype, **not** production ready or qualified insurance-domain validated.

## Independently observed gates
- `npm run verify` (2026-11-30): 153/153 Node tests passed, syntax and deliverable checks passed, and 229 offline assertions ran across 38 registered synthetic scenarios.
- Split: 20 development scenarios assessed for their declared assertions; 18 held-out scenarios only partially measured.
- Offline alias evidence remains limited and is not a generalization claim. In a separate hosted SIE pilot on 42 synthetic held-out expense phrases, dense top-1 reached 36/42 (85.7%), reranker top-1 37/42 (88.1%), and reranker recall@5 42/42 (100%). The 95% top-1 target was not met; no policy clause recall@5 was measured. 52 synthetic calls (42 held-out, 10 dev) had 0 request failures, median latency 895 ms, p95 1640 ms, and 52 reported credits. The pilot makes no coverage or clause accuracy claim.
- Hosted SIE rule-contract retrieval was separately evaluated on 36 held-out synthetic source-mapped queries on 2026-11-30: reranker recall@5 36/36 (100%), top-1 32/36 (88.9%), zero failures, median 867 ms, p95 1341 ms, and 36 reported credits. Candidates are paraphrased title/scope contracts linked to cited official clauses, not full policy wording. Labels have not been independently qualified; this result does not establish clause interpretation, applicability, coverage accuracy, or policy benefit accuracy. See `phase4b-clause-retrieval.md`.
- `node scripts/check-compose.js`: configuration passed. Latest `DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3317 npm run docker:smoke`: rebuilt container passed health/home, policy/catalog loading, exact-paise ledger, source quote/hash and self-declared crosscheck, and non-adjudicative arithmetic API smoke without keys. Latest image manifest-list digest: `sha256:46c8946bad60cb5b8b7a1fef9a13fd35aa66030b404d9d5db4af6c1e02f9df63`. The default context remained `colima-swe-bench-x86`; Compose cleanup passed. Initial build lacked cached `node:22-alpine`; pulling that public base image fixed the retry.
- Actual Chrome browser acceptance passed on 2026-11-30: approval checkbox gate, four local downloads with contents inspected, reload persistence, incomplete-case rejection, and post-approval locks. Separate browser microphone and Safari/Firefox/mobile flows remain untested. No insurer submission was made.
- A 2026-11-30 official HDFC ERGO 53-page wording was inspected at the official URL in `data/policies/manifest.json`. It displays UIN `HDFHLIP25041V062425`, policy schedule dependency, and conditions including deductibles, exclusions and sublimits. The official PDF was independently downloaded on the connected computer on 2026-11-30, then SHA-256 checked as `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`, matching the manifest; the temporary PDF was removed. Document source integrity is confirmed for this download, not individual policy applicability or domain sign-off.

## Exactly supported rules
- Exact single-UIN selection for legacy `HDFHLIP25041V062425` with matching claimant confirmation and no ambiguous schedule/endorsement.
- Claimant-confirmed policy date comparison only (not premium/coverage verification).
- Official HDFC ERGO legacy UIN Excl03 initial 30-day window screening only: references printed page 30, preserves accident/continuity/enhanced-sum-insured exceptions as review requirements, and returns no claim rejection or reimbursement estimate.
- Claimant-confirmed member-name comparison only (not independent insured-person verification).
- Expense terminology normalization for verified catalog aliases; optional SIE suggestions are candidate-only.
- Integer-paise reconciliation for supported invoice/settlement fields, with unexplained differences routed to review.
- Claimant-confirmed, source-referenced line-item ledger via `POST /api/claims/:id/financial-ledger`: exact paise sums, amount-format validation, duplicate item IDs, prior-payment arithmetic, immutable approved-case control, and explicit null payable/coverage fields. This does not independently extract or verify entered amounts against the original document.
- Source-linked expense assessments with `NEEDS_CLARIFICATION` or `REQUIRES_PROFESSIONAL_REVIEW`; no item-level payable amount is inferred.
- Additive, explicitly acknowledged **hypothetical-only** cap/deductible/copay arithmetic scenario: BigInt paise; independent 15-scenario arithmetic oracle corpus; source ID/hash checks; invalidation on changed evidence; outputs are never qualified policy applications or payable amounts. See `phase2-arithmetic-verification.md`.
- Nine source-hash/UIN/version-bound, **non-executable** HDFC legacy financial rule input contracts; they enumerate sources and missing facts for room rent, ICU, aggregate deductible, copay, sublimits, restoration, pre/post expenses, PED wait and exclusions. Version conflicts expose no legacy clauses; even complete claimant-supplied references still require qualified review. See `phase1-rule-audit.md`.
- Duplicate invoice history: potentially duplicative, never automatically fraudulent.
- Explicit approval before local claim-package export; no external insurer submission is implemented.

## Not supported / blocked
- No verified room-rent or ICU cap, proportional deduction, treatment/disease sublimit, definitive waiting-period adjudication/continuity, PED assessment, copay, per-claim/aggregate deductible waterfall, exclusion adjudication, pre/post-hospitalization eligibility, restoration activation or verified remaining balance.
- No definitive admissible or payable amount, insurer approval, legal conclusion, or fraud judgment.
- Newer HDFC ERGO UIN `HDFHLIP26058V082526` and Star Health `SHAHLIP26046V092526` are identified but do not receive legacy rule inheritance.
- No fully independent itemized bill extraction/amount reconciliation benchmark; descriptive bill-line quantities are not authoritative amounts.
- The fresh hosted SIE reranker top-1 misses the 95% expense target; a new independent holdout is required after any model/matching changes. The source-mapped rule-contract retrieval benchmark is not a full wording clause-recall test and needs independent domain review before it can support policy use. Prior M2 evidence belongs to another six-example benchmark.
- Neither real-patient privacy/security/regulatory certification nor insurer form redistribution permission is established.
- Synthetic records only. Plain local files are not a safe production patient datastore.

## Required next domain gates
1. Independent reviewer checks archived wording hash, document dates, policy schedule and endorsement applicability.
2. Nine preliminary rule input contracts have been inventoried and source-checked; a qualified reviewer must now approve applicability and ordering and independent monetary oracles before any financial adjudication implementation.
3. Improve expense matching and evaluate it on a new independently labeled holdout; expand clause retrieval to full source wording with independently reviewed labels.
4. Test browser microphone, cross-browser and mobile flows.
5. Conduct insurer-domain, privacy, security and regulatory review before real-patient use.

No P2 insurer integration, automated submission or real-patient onboarding has been implemented.

## Phases 5A, 5B, 7A and 8A — implementation limits

The Phase 5A, 5B, 7A and 8A code was integrated and included in the 153-test verification run above. The four focused suites also passed **27/27** tests (`test-document-intelligence.js`, `test-policy-fulltext.js`, `test-security-foundation.js`, and `test-phase8a-ui.js`). Actual headless Chrome acceptance passed; it used synthetic records and made no external submission. These are engineering checks, not independent insurance, extraction, security, privacy or accessibility validation.

- **Phase 5A:** a narrow bill-text parser and explicit OCR adapter exist, with exact-paise totals, page/source provenance, review flags and no silent discrepancy repair. The upload/reviewer flow does not call this module yet. No hosted OCR request or real-patient document was used. General invoice layout coverage, rotation/degraded-scan handling, calibrated OCR confidence, field-level correction UX and extraction accuracy remain unverified.
- **Phase 5B:** exact-version, source-hash-bound page-text indexing, clause chunking, lexical candidate retrieval, and source-resolving excerpts exist as an isolated module. Its SHA-256 binds extracted page text, not original PDF bytes. No PDF extraction adapter, licensed full-text policy corpus, production resolver integration, or independent held-out clause labels exist. The requested 95% recall@5 target has not been measured.
- **Phase 7A:** browser security headers, process-local API/expensive-route limits and testable authorization/path/audit/cookie helpers exist. Authentication and route-level authorization are not implemented; there is no persisted owner/tenant identity model. Session/CSRF controls, distributed or proxy-aware limiting, encryption at rest, tamper-resistant audit, retention/deletion and professional security/privacy review remain open. No regulatory or production-readiness claim is made.
- **Phase 8A:** keyboard skip navigation, upload-stage announcements, control names, and small-screen/focus/touch-target improvements are implemented. Headless Chrome verified the synthetic source-review/export flow and four local output files. Firefox, WebKit, screen readers, rendered mobile viewports, screenshots and language-quality validation remain outstanding.

## Required next engineering and review gates

1. Integrate the Phase 5A extraction and human correction flow behind ownership/access controls; assemble a synthetic layout-stratified corpus before reporting extraction accuracy.
2. Secure rights to a versioned policy corpus, implement a PDF-to-page-text adapter that retains original document hashes, then independently annotate and score clause recall@5 without tuning on the evaluation set.
3. Select and integrate a maintained authentication/session system, define tenant/ownership data and migration, authorize every case/document/export route, and complete professional threat/privacy review.
4. Run Firefox/WebKit, screen-reader and real mobile viewport checks; capture evidence and test upload progress if a progress-capable transport is introduced.
