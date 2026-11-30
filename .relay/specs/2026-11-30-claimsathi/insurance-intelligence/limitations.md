# ClaimSathi Insurance Intelligence — limitations and verification

Verification date: 2026-11-30. Status: engineering prototype, **not** production ready or qualified insurance-domain validated.

## Independently observed gates
- `npm run verify`: 78/78 Node tests passed, deliverable validation passed, 229 offline assertions across 38 registered synthetic scenarios.
- Split: 20 development scenarios assessed for their declared assertions; 18 held-out scenarios only partially measured.
- Held-out expense alias evidence is limited to 5/5 exact matches plus one ambiguous review. It **does not** support a 95% generalization claim.
- `node scripts/check-compose.js`: configuration passed. `DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke`: freshly built container passed health, homepage, policy/catalog loading and financial-ledger API smoke without keys; smoke project/volumes were cleaned up. The default context remained `colima-swe-bench-x86`.
- Manual local browser checks verified the legacy policy evidence/unknowns display, Hindi and English record-backed Q&A, and the approval checkbox gate. No approval or export was performed. A complete browser end-to-end approval/export regression and fresh hosted SIE baseline-vs-semantic evaluation were not run.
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
- No fresh online SIE baseline-vs-semantic-vs-hybrid evaluation, latency/cost comparison, or clause-recall@5 measurement. Prior M2 evidence belongs to another six-example benchmark.
- Neither real-patient privacy/security/regulatory certification nor insurer form redistribution permission is established.
- Synthetic records only. Plain local files are not a safe production patient datastore.

## Required next domain gates
1. Independent reviewer checks archived wording hash, document dates, policy schedule and endorsement applicability.
2. Nine preliminary rule input contracts have been inventoried and source-checked; a qualified reviewer must now approve applicability and ordering and independent monetary oracles before any financial adjudication implementation.
3. Build a larger held-out, independently labeled bill-line corpus and evaluate actual SIE calls separately from offline safeguards.
4. Docker build and synthetic ledger API smoke passed; real-browser approval/export and any consented hosted SIE regression are still required.
5. Conduct insurer-domain, privacy, security and regulatory review before real-patient use.

No P2 insurer integration, automated submission or real-patient onboarding has been implemented.
