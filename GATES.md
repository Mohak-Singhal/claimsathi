# Gates: ClaimSathi M1 and M2 delivery

OWNS: server.js, public/**, test-e2e.js, scripts/**, .relay/specs/2026-11-30-claimsathi/**, outputs/**, Dockerfile, docker-compose.yml, README.md, .github/**

Scope: implement and verify a local voice-first reimbursement-preparation demo and its M1 submission package. Status: 12/15 gates passed; G6, G13 and G14 remain open.

- [x] G1: syntax checks and local API/provider/workflow tests pass
  CHECK: env -u SIE_API_KEY -u SIE_BASE_URL npm run verify && node -e "console.log('G1_VERIFY_PASS')"
  EXPECT: G1_VERIFY_PASS
  EVIDENCE: automatic-evidence=v1; definition-sha256=ba503add4f596393a755fb2eb6ed5233863bcecaa5eed4645f370e0155af9e24; exit=0; EXPECT=matched; output-sha256=c981cc3e7e397e88948a5e537be5ecc61cf9009212d877dcb7a3844194af45aa; output-bytes=4108; shell=/bin/sh; cwd=/Users/mohaksinghal/Documents/Codex/2026-11-30/new-chat; path=f07b3162e09f/63 entries

- [x] G2: Docker Compose configuration is valid without a .env file
  CHECK: node scripts/check-compose.js
  EXPECT: compose configuration verification passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=6e9e1ed111b024aea3560d20d7695995b78f0906da2c69c2a458016f8fa1116a; exit=0; EXPECT=matched; output-sha256=3cefe2fb5a31279732b41a140a84ad033777a264eff9aa6e9785d55cbc04b212; output-bytes=42; shell=/bin/sh; cwd=/Users/mohaksinghal/Documents/Codex/2026-11-30/new-chat; path=f07b3162e09f/63 entries

- [x] G3: the visible browser workflow reaches an approved package and downloadable JSON
  EVIDENCE: ego-browser on localhost:3000 showed the synthetic case, completeness-only finding, explicit approval, package-prepared state and downloaded claim JSON.

- [x] G4: Compose builds and serves the application on the required host port 3000
  CHECK: DOCKER_CONTEXT=kiri npm run docker:smoke
  EXPECT: docker smoke verification passed
  EVIDENCE: Passed 2026-11-30 on the exact required host port. Kiri 0.3.0 beta is installed from its official signed/notarized distribution; official requirements are macOS 14 Sonoma or later on Apple silicon or Intel (host: macOS 15.6.1 arm64). Official setup docs: [Install](https://docs.runkiri.com/install/) and [Mac quick start](https://docs.runkiri.com/quick-start/). Setup used `--no-agent --no-domains --no-profiles`. `DOCKER_CONTEXT=kiri docker info` returned `engine=kiri server=27.5.1`; Compose v5.8.0 and buildx v0.37.1. `docker context show` remained `colima-swe-bench-x86` throughout. Fresh builds passed on host ports 3000 and 3001. Latest rebuild including invoice-framing, expense-selection and source-bound clause retrieval changes passed the synthetic HTTP smoke on host port 3317; health/home, exact-UIN policy manifest, catalog, exact-paise ledger, source evidence and non-adjudicative arithmetic checks passed. Latest image manifest-list digest: `sha256:46c8946bad60cb5b8b7a1fef9a13fd35aa66030b404d9d5db4af6c1e02f9df63`. Earlier cache miss for `node:22-alpine` was fixed by pulling the public base image. Compose cleanup returned exit 0. The default context remains `colima-swe-bench-x86`; no publish or submission occurred.

- [x] G5: insurer form export requires user-uploaded, source-hash-matched PDF, exact matching schedule UIN, and approval
  EVIDENCE: Official HDFC ERGO legacy form SHA-256 is recorded in `assets/insurer-forms/README.md`; the PDF itself is not bundled. Export rejects missing or modified uploads, schedule UIN conflicts, mismatched policy UINs and unapproved cases. The actual official 11-page PDF was uploaded to an isolated local synthetic case; export returned HTTP 200 and an 11-page PDF with the verified SHA-256. The temporary case and form copy were removed. No insurer submission or redistribution occurred.

- [ ] G6: market landscape meets the planning skill's verified pricing gate
  EVIDENCE: landscape includes ten candidate rows, fifteen India-focused supplemental price observations, and five separated cross-market/bundled observations, with direct vendor links checked 2026-11-30. The closest India comparison set has five providers (ClaimSeva, BimaHaq, Susasthya, fairClaims and Legal Space Services), but fee bases and service scope vary; Legal Space is not health-only and fairClaims includes a contingent fee. Raksharishtey is recorded separately as a partial blended-fee service with unspecified unit, tax and success-fee basis. U.S. outpatient superbill tools, dispute-only services, broad advisory subscriptions, quote-based providers and conflicting terms remain explicitly separate. Ten genuinely comparable, fully specified paid prices could not be verified. See `.relay/specs/2026-11-30-claimsathi/landscape.md`; do not present the mixed observations as a ten-price comparison.

- [x] G7: hosted SIE PDF, image and audio inference return synthetic source text
  EVIDENCE: Hosted SIE processed 15 synthetic sources including Hindi/Hinglish audio, PDF, image and schedule inputs. OCR, transcription, extraction, retrieval and multilingual Qwen3Guard models are recorded with per-call metadata in `data/evals/m2/results.json`.

- [x] G8: five-case multimodal evaluation and lexical-vs-SIE baseline are complete
  EVIDENCE: Hosted run covered five cases / 15 sources. Exact extraction/date/arithmetic checks passed 21/21 and workflow checks passed 27/27. Deterministic alias mapping matched 6/6 line categories; SIE embedding+reranking matched 5/6. `RMO VIS CHG` was misranked and remains claimant-reviewed. Workflow outcomes are source-linked and abstain from policy decisions; this is not coverage adjudication.

- [x] G9: deterministic settlement difference is surfaced for human review
  EVIDENCE: API validation confirms INR 64,000.00 less INR 58,000.00 is 600,000 paise unexplained and produces `review_required`; a documented INR 6,000 adjustment reconciles to zero. Excess precision and unsupported document references are rejected. Source document IDs are required and the suggested query is neutral; no insurer-fault inference is made.

- [x] G10: all five M2 fixtures produce source-backed workflow outcomes
  CHECK: npm run eval:m2
  EXPECT: M2 workflow evaluation passed
  EVIDENCE: automatic-evidence=v1; definition-sha256=308ce634c3a1b757cbc16f2b98e642f12efed2a8b026c624519131d5de818864; exit=0; EXPECT=matched; output-sha256=a42c96cbae80b9f7b03d7318cb2da7caf8ea7ca7836316afc44ce818587becd6; output-bytes=12999; shell=/bin/sh; cwd=/Users/mohaksinghal/Documents/Codex/2026-11-30/new-chat; path=f07b3162e09f/63 entries

- [x] G11: hosted multilingual response guard blocks unsafe English, Hindi and Hinglish drafts
  EVIDENCE: `data/evals/m2/guard-smoke.json` records six real hosted Qwen3Guard calls, one safe and one unsafe sample per locale. Safe samples passed; unsafe samples were blocked. Reported usage was 13 credits ($0.00013 at the published $0.00001/credit conversion). Five additional benign workflow drafts were safe in `results.json`.

- [x] G12: hosted application API workflow smoke passes with synthetic documents
  EVIDENCE: `npm run sie:app-smoke` passed against the real local API configured with hosted SIE. Five synthetic files produced a source-linked review-ready preview; policy decision remained null, external submission was blocked, the Hindi message guard was safe, and inference/tool runs were recorded.

- [ ] G13: official cross-submission/reused-work eligibility confirmed
  EVIDENCE: Official event pages and Geek Room terms checked 2026-11-30. Luma says the full problem brief, technical requirements and judging criteria will be released Dec 5; it encourages Cookbook exploration but says not to reproduce examples and to make meaningful original improvements. Geek Room terms defer program-specific eligibility to each program's rules and prohibit plagiarized work. No published rule found on continuing one's own pre-existing project/code or cross-submitting the same project to another event. Recheck the Dec 5 rules before entry and disclose M1 reuse if permitted. No organizer was contacted and nothing was submitted. Sources: https://luma.com/f7ef30j2, https://www.geekroom.co.in/event/infer-a-thon, https://spaces.geekroom.co.in/legal/terms-and-conditions

- [ ] G14: written permission to redistribute the insurer PDF is not established
  EVIDENCE: Official HDFC ERGO terms, disclaimer and claim-form download page checked 2026-11-30. General terms permit personal, noncommercial downloads but prohibit copying, redistribution and publication of site materials; the form page supplies no separate reuse license. This does not authorize hosting the PDF in a repository. The form is not bundled in the repository or image; the app links the user to the insurer's download page and accepts a user-provided exact-hash file. No form-specific license or written permission found. Whether blank functional form fields have separate copyright treatment is outside this evidence; do not redistribute the PDF absent permission. No insurer contacted and nothing published. Sources: https://www.hdfcergo.com/terms-conditions, https://www.hdfcergo.com/disclaimer-and-privacy-policy/dpp/, https://www.hdfcergo.com/download/claim-form/health
- [x] G15: source-versioned preliminary policy checks are narrow, evidenced and abstain outside supported facts
  EVIDENCE: two claimant-confirmed checks compare policy dates to entered schedule period and patient/member name equality for exact legacy UIN `HDFHLIP25041V062425`. Each finding contains official wording URL, page/clause, source hash and schedule source reference. Unsupported UIN, conflict or missing facts hold for clarification. This does not determine coverage, eligibility, premium status or claim outcome. `test-policy-rules.js` and workflow tests cover matching and mismatch behavior.

## Insurance intelligence delta gates

- [x] G16: policy identity is exact-UIN and schedule-version bound
  CHECK: node --test test-policy-rules.js && node -e "console.log('G16_POLICY_VERSION_PASS')"
  EXPECT: G16_POLICY_VERSION_PASS
  EVIDENCE: 11 policy tests passed on 2026-11-30. Tests cover source-identified legacy/new HDFC and Star versions, UIN mismatch, forged claimant UIN, missing/multiple UINs, multiple schedules, endorsements, and unsupported policy rules. Only the HDFC legacy period and member-name comparisons execute.

- [x] G17: expense catalog retains source text and requires human confirmation
  CHECK: node --test test-workflow.js && node -e "console.log('G17_EXPENSE_REVIEW_PASS')"
  EXPECT: G17_EXPENSE_REVIEW_PASS
  EVIDENCE: 10 workflow tests passed on 2026-11-30. Exact and lexical catalog candidates cite official terminology sources; RMO VIS CHG is a reviewable resident-medical-officer suggestion; OCR ambiguity stays unresolved. Catalog mappings never determine private-policy coverage.

- [x] G18: synthetic development and held-out evaluation runs independent checks
  CHECK: npm run eval:insurance-intelligence
  EXPECT: Insurance intelligence offline evaluation passed
  EVIDENCE: Latest run recorded 38 synthetic scenarios and 229 assertions (dev 20/120, held-out 18/109); 20 fully measured for declared assertions, 18 partially measured, 0 unmeasured. 5/5 exact aliases and three independent arithmetic oracles passed. SIE was not called; held-out or overall accuracy is not claimed. See `data/evals/insurance-intelligence/results.json`.

- [x] G19: application and deliverable regression suite passes without SIE credentials
  CHECK: env -u SIE_API_KEY -u SIE_BASE_URL npm run verify && node scripts/check-compose.js && node -e "console.log('G19_REGRESSION_PASS')"
  EXPECT: G19_REGRESSION_PASS
  EVIDENCE: Passed 2026-11-30: 78/78 tests; syntax checks; 16-spec deliverable validation; 229 assertions across 38 synthetic cases; Compose configuration check. No SIE credential was used.

- [x] G20: browser review screen exposes policy evidence and bounded claim Q&A
  EVIDENCE: Manual local browser checks on 2026-11-30 showed the legacy HDFC UIN/version, exact source hash, two supported checks, unknown conditions, and Hindi Q&A returning the confirmed INR 48,500 bill total without a payable estimate. A separate English case with no bill total returned that no payable estimate could be calculated. The approval button stayed disabled until the checkbox was selected and disabled again when cleared. No approval or export was performed.

- [x] G21: updated no-key image builds and smoke-tests on Kiri
  CHECK: DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 env -u SIE_API_KEY -u SIE_BASE_URL npm run docker:smoke && node -e "console.log('G21_KIRI_SMOKE_PASS')"
  EXPECT: G21_KIRI_SMOKE_PASS
  EVIDENCE: Final fresh build/smoke passed 2026-11-30 with Kiri server 27.5.1, Compose v5.8.0 and buildx. Latest host port 3317 image additionally included invoice framing and source-bound clause retrieval and passed health/home, policy/catalog, ledger, source-evidence and arithmetic checks. Manifest-list digest: `sha256:46c8946bad60cb5b8b7a1fef9a13fd35aa66030b404d9d5db4af6c1e02f9df63`. Port 3000 was occupied by the existing local server. Smoke resources were cleaned up; default context remained `colima-swe-bench-x86`. No SIE key was used.

## Insurance intelligence continuation — 2026-11-30

- [x] II-1: `npm run verify` exits 0: 104/104 automated tests and 229 offline assertions across 38 registered synthetic scenarios.
- [x] II-2: `node scripts/check-compose.js` passes.
- [x] II-3: expense assessments preserve original descriptions, candidate evidence, explicit clarification/review states, and unknown item amount/policy reference rather than fabricating payable values.
- [ ] II-4: 95% held-out expense top-1 accuracy remains unmet: hosted BAAI/bge-m3 was 36/42 (85.7%) and Qwen3 reranker was 37/42 (88.1%) on 42 synthetic expense phrases; reranker recall@5 was 42/42. The separately measured clause-candidate retrieval reached 36/36 recall@5, but uses synthetic source-mapped labels and paraphrased rule contracts, not full wording or an independent qualified annotation. It does not close expense accuracy or domain-validation gates. Expense pilot: 52 total dev+held-out calls, zero failures, median 895 ms, p95 1640 ms, 52 reported credits. Clause pilot: 36 held-out calls, zero failures, 36 reported credits, median 867 ms, p95 1341 ms. See both result JSON files and `phase4b-clause-retrieval.md`.
- [ ] II-5: verified policy-specific financial calculations beyond identity, dates and member-string comparison: not implemented; requires qualified wording/schedule and calculation-order review.
- [x] II-6A: fresh Docker build and synthetic no-key HTTP smoke pass with Kiri context and host port 3001; verifies health, home, exact-UIN demo and live financial-ledger API, with cleanup.
- [x] II-6B-browser: real Chrome end-to-end synthetic approval/export verified on 2026-11-30. Browser clicked the in-app source evidence and crosscheck forms, toggled the approval checkbox, approved/exported the package, downloaded and inspected four local files, reloaded the case, and verified incomplete-case and post-approval edit holds. No insurer submission or payable estimate. See `phase4a-browser-acceptance.md`.
- [ ] II-6B-hosted: hosted SIE clause retrieval is measured in `phase4b-clause-retrieval.md`; browser speech/cross-browser acceptance and qualified release sign-off remain pending.
- [x] II-7: policy wording official PDF SHA-256 independently verified against the versioned manifest (`79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`).
- [x] II-8: claimant-confirmed itemized ledger reconciles exact paise and never turns arithmetic into an insurer settlement; negative/unsupported amounts and immutable approved cases tested.
- [x] II-9: official legacy UIN Excl03 30-day waiting-period *screen* references printed page 30 and retains unknown accident, continuity and enhanced sum-insured exceptions; it makes no exclusion/coverage decision. Unit, API and Docker smoke coverage added.
- [x] II-10: Phase 1 source-bound financial rule contracts: 9 distinct non-executable legacy HDFC wording clauses; version/hash/UIN/printed-page validation; missing source-input checklist; no financial decisions and no legacy rule leakage to newer HDFC/Star policy, UIN conflict or endorsement. Full unit, API, offline evaluation and Docker smoke verified. See `phase1-rule-audit.md`.
- [ ] II-11: Domain sign-off on financial rule applicability, schedule options, calculation precedence and independent **policy-adjudication** monetary oracles remains outstanding.
- [x] II-12: Phase 2 *hypothetical* arithmetic: exact-paise CAP/DEDUCTIBLE/COPAY scenario with 15 independent, synthetic arithmetic expected outputs; source IDs and hashes enforced, wrong UIN/endorsed schedule held, explicit assumed ordering, audit/invalidation/approved-case locks, never an insurer payable amount. API and container smoke included. See `phase2-arithmetic-verification.md`.
- [ ] II-13: Financial-rule completeness and insurer-validated payable calculations remain blocked on qualified review and independently verified schedule/clinical/benefit history; illustrative numbers are not financial adjudication.
- [x] II-14: Phase 3 source-evidence workflow: exact UIN and SHA-kind-matched uploaded source text; literal quote and value anchor; distinct claimant acknowledgment and self-declared reviewer crosscheck/dispute; stale/invalid source holds; no qualified review or payable. Latest integrated `npm run verify`: 104/104 tests, syntax and deliverable checks, plus 229 offline assertions passed; the no-key Kiri HTTP smoke passed after pulling the missing public base image. UI source review forms added; actual Chrome export journey is verified under II-6B-browser. See `phase3-evidence-review.md`.
- [x] II-15: corrected D.1.24 co-payment source page reference to include printed pages 40–41; the Tier 2 residence/Tier 1 treatment exception is on printed page 41. Contract remains non-executable pending qualified policy review.
- [x] II-16: hosted SIE held-out source-linked rule-contract retrieval run completed 2026-11-30: 36/36 relevant rule IDs in reranker top five (100%), top-1 32/36 (88.9%), zero request failures; this is retrieval of paraphrased candidate contracts only and is not a coverage or qualified clause interpretation result. See `phase4b-clause-retrieval.md`.
- [x] II-17: invoice-framing normalization and conservative dense/reranker disagreement holds are implemented in the expense workflow; new source-only development tests and provenance checks pass. Historical 42-case expense benchmark errors were examined before this selector was finalized, so replay is **post-hoc**, not a blind test: 34/37 suggestions correct with five holds (34/42 all-case success). Unbiased ≥95% expense top-one remains OPEN. See `phase4b-expense-selection.md`.

Evidence and unresolved constraints: `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/limitations.md`. The prior G6, G13 and G14 gates remain open; do not consider the prototype production-ready.
