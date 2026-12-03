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
  EVIDENCE: first-party price pages rechecked 2026-11-30. Closest public observations include ClaimSeva ₹199/claim incl. GST, BimaHaq ₹999 fixed before filing (vendor says no GST registration), Susasthya ₹1,180/claim incl. GST, fairClaims ₹2,999+GST plus conditional 3–8% success fee, and Legal Space from ₹3,500 for broader non-health-only claim documentation. These differ in coverage, human-service scope and fee model; further prices include grievance-only, monthly subscription, hourly collection, bundled and quote-based models. Ten genuinely comparable, fully specified paid prices could not be verified. See `.relay/specs/2026-11-30-claimsathi/landscape.md`; do not present mixed observations as a ten-price comparison.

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
  EVIDENCE: Integrated run passed 2026-11-30: 153/153 tests; syntax checks; 16-spec deliverable validation; 229 assertions across 38 synthetic cases. No hosted SIE credential was used in `npm run verify`.

- [x] G20: browser review screen exposes policy evidence and bounded claim Q&A
  EVIDENCE: Manual local browser checks on 2026-11-30 showed the legacy HDFC UIN/version, exact source hash, two supported checks, unknown conditions, and Hindi Q&A returning the confirmed INR 48,500 bill total without a payable estimate. A separate English case with no bill total returned that no payable estimate could be calculated. The approval button stayed disabled until the checkbox was selected and disabled again when cleared. No approval or export was performed.

- [x] G21: updated no-key image builds and smoke-tests on Kiri
  CHECK: DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 env -u SIE_API_KEY -u SIE_BASE_URL npm run docker:smoke && node -e "console.log('G21_KIRI_SMOKE_PASS')"
  EXPECT: G21_KIRI_SMOKE_PASS
  EVIDENCE: Final fresh build/smoke passed 2026-11-30 with Kiri server 27.5.1, Compose v5.8.0 and buildx. Latest host port 3317 image additionally included invoice framing and source-bound clause retrieval and passed health/home, policy/catalog, ledger, source-evidence and arithmetic checks. Manifest-list digest: `sha256:46c8946bad60cb5b8b7a1fef9a13fd35aa66030b404d9d5db4af6c1e02f9df63`. Port 3000 was occupied by the existing local server. Smoke resources were cleaned up; default context remained `colima-swe-bench-x86`. No SIE key was used.

## Insurance intelligence continuation — 2026-11-30

- [x] II-1: `npm run verify` exits 0: 199/199 automated tests and 229 offline assertions across 38 registered synthetic scenarios.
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
- [x] II-14: Phase 3 source-evidence workflow: exact UIN and SHA-kind-matched uploaded source text; literal quote and value anchor; distinct claimant acknowledgment and self-declared reviewer crosscheck/dispute; stale/invalid source holds; no qualified review or payable. Latest integrated `npm run verify`: 105/105 tests, syntax and deliverable checks, plus 229 offline assertions passed; the no-key Kiri HTTP smoke passed after pulling the missing public base image. UI source review forms added; actual Chrome export journey is verified under II-6B-browser. See `phase3-evidence-review.md`.
- [x] II-15: corrected D.1.24 co-payment source page reference to include printed pages 40–41; the Tier 2 residence/Tier 1 treatment exception is on printed page 41. Contract remains non-executable pending qualified policy review.
- [x] II-16: hosted SIE held-out source-linked rule-contract retrieval run completed 2026-11-30: 36/36 relevant rule IDs in reranker top five (100%), top-1 32/36 (88.9%), zero request failures; this is retrieval of paraphrased candidate contracts only and is not a coverage or qualified clause interpretation result. See `phase4b-clause-retrieval.md`.
- [x] II-17: invoice-framing normalization and conservative dense/reranker disagreement holds are implemented in the expense workflow; new source-only development tests and provenance checks pass. Historical 42-case expense benchmark errors were examined before this selector was finalized, so replay is **post-hoc**, not a blind test: 34/37 suggestions correct with five holds (34/42 all-case success). Unbiased ≥95% expense top-one remains OPEN. See `phase4b-expense-selection.md`.

Evidence and unresolved constraints: `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/limitations.md`. The prior G6, G13 and G14 gates remain open; do not consider the prototype production-ready.

## Phases 5A, 5B, 7A and 8A — current engineering gates

Verification date: 2026-11-30. These gates are separate from insurance-domain approval; test success does not mean independent validation or production readiness.

- [~] **Phase 5A — bounded claimant review engineering VERIFIED; synthetic full-population OCR accuracy BELOW threshold; independent production validity NOT VERIFIED.** Latest sixth frozen synthetic hosted holdout SHA-256 f35a1f48b289a1c3a7588d1aae20fbb7f52419abcc4c09cdfa37cf2887d6d8ef: 3 hosted responses, 1 pre-inference low-resolution rescan hold, zero transport failures; all-strata exact line/field P=100%, R=75%, F1=85.7%, exact monetary totals 3/4, reviewer holds 4/4. Eligible 3/3 OCR results exact but only 75% coverage, not a substitute for full-population 95% field/line and 99% financial targets. Full npm verify 258/258 PASS using serialized tests and canonical TMPDIR; 229 offline insurance assertions PASS, real Chrome acceptance PASS; OrbStack smoke separately logged. External expert-labelled representative data, independent adjudication, lawful processing and security/product signoff remain required. See docs/phase5a-document-intelligence.md and docs/phase5a-independent-validation-protocol.md.
- [~] **Phase 5B — synthetic ingestion, persistent corpus and live exact-version route implemented; production corpus and independent recall gate blocked.** Poppler page extraction retains separate PDF-byte, extracted-text and page hashes plus revision/page mapping; `server.js` performs verified persistent lookup and reports evidence gaps on integrity failure. Synthetic generated-PDF and actual HTTP route/restart suite: **4/4 passed**. No licensed policy corpus/source-rights evidence, robust OCR/layout review, or independently reviewed clause labels exist. The >=95% recall target is unmeasured. See `phase5b-fulltext-policy-intelligence.md`.
- [~] **Phase 7A — partially implemented; production security remains blocked.** OIDC Authorization Code + PKCE, opaque secure sessions/CSRF, configured role/tenant/owner authorization, external-key AES-GCM storage, purpose-specific consent with withdrawal, owner-only export/deletion, reviewed configurable retention with lazy expiry purge, and external-key HMAC audit integrity are implemented. Mock OIDC and security tests pass. Local-demo APIs remain unauthenticated but bind loopback by default and are synthetic-only. Real IdP, counsel-reviewed consent/retention, deployed IdP/browser checks, shared session/audit operations, key rotation/backups and independent professional review remain blockers. See `phase7a-security-assessment.md`.
- [~] **Phase 8A — accessibility/UX improvements implemented; cross-browser and assistive-technology validation open.** Keyboard skip link, upload-stage live status, accessible button names and small-screen/focus/touch-target styling are present. Static UI tests: **3/3 passed**. Actual headless Chrome synthetic acceptance passed; four local export files, reload persistence, incomplete-case rejection and locked-case editing hold were verified. Firefox, WebKit, screen-reader and rendered mobile viewport checks and screenshots remain outstanding. See `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase8a-ux-accessibility.md`.

- [~] **Phase 6 — controlled review UI implemented; domain approval blocked.** The offline artifact binds nine rule contracts and a separate frozen arithmetic oracle. The UI consumes authenticated prepare/assign/submit/audit and reviewer-profile routes, with owner/admin/assigned-reviewer views, exact source/hash/revision context, separate arithmetic review and redacted audit history. Static UI tests pass **5/5**; backend-owned route tests and authenticated browser QA remain pending. Identity, qualifications and independence are unverified; assertions remain ineffective and cannot enable coverage, rule execution or payable decisions. See `phase6-controlled-expert-review.md` and `docs/phase6-reviewer-admin-ui-qa.md`.

- **Integrated verification:** `npm run verify` passed with **199/199 automated tests**, syntax checks, deliverable validation and 229 deterministic assertions across 38 synthetic scenarios. Phase5A/5B focused suites passed **41/41**. In the previous integration snapshot the separate Phase 5A OCR runner was not executed; `SIE_API_KEY`, `SIE_BASE_URL`, and pinned PDF/image model variables were absent. Verification made no hosted SIE call and used no real claimant data.

These status markers mean **engineering implemented or partially implemented**, not independently validated. No automatic coverage, rejection or payable decision is enabled; no compliance claim is made. Full limitations and next reviewer steps are in `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/limitations.md`.

Phase 5A follow-up 2026-11-30: hosted inference subsequently ran on two synthetic corpora; numeric OCR acceptance FAILED. Standard offline verification uses no hosted SIE and no real patient data. See Phase 5A documentation for current results.

Phase 5A final verification follow-up (2026-11-30): 24/24 focused tests, 209/209 npm verification tests, Chrome acceptance PASS, OrbStack smoke PASS on retry (one earlier transient waiting-period assertion failure retained in ignored work/phase5a/final-orbstack.log). These engineering checks do not close the FAILED synthetic hosted-OCR accuracy gate.

**Phase 5A final update after additional parser change (2026-11-30, supersedes preceding synthetic OCR headline):** A second newly generated unseen holdout (SHA-256 2cef5d7ad1e69755c28627117b637f648dc11d93ddbc6e00d27a6f19faed8663) used real pinned hosted models. Line detection precision 83.3%, recall 62.5%, F1 71.4%; field F1 description 57.1%, quantity 61.5%, unit price 61.5%, discount 76.9%, tax 61.5%, line total 57.1%; item sums 2/4, stated totals 2/4, page count 4/4, review holds 4/4. Synthetic accuracy gate remains **OPEN/FAILED**. Engineering verification after changes: focused 25/25, npm run verify 210/210, browser PASS, OrbStack smoke PASS. Independent annotation/formal production validity still OPEN.


## Hackathon final acceptance gate — 2026-11-30

- [~] A reusable, server-side fail-closed outgoing guard now mediates Claim Q&A, speech responses, principal claim/workflow endpoints and reconciliation drafts, but the **every dynamic message** requirement remains **PARTIAL** until all endpoints, exports, and security fault paths have end-to-end integration proof.
- [~] Normalized catalogue matching records uncalibrated scores, explicit abstention and ranker disagreement; typed records store exact integer-paise strings and null missing values. Final focused tests passed (20/20 outgoing-guard/matching/typed/localized Q&A + 17/17 original matching/workflow); full verification 261/261 tests and 229 insurance assertions. Five live SIE cases passed 47/47 checks, evidence under the audit link.
- [~] Actual five-case synthetic hosted HTTP runner and guided review page implemented; the runner is `npm run demo:hackathon`, evidence under ignored `work/hackathon-final-evidence/`. Do **not** equate one successful case or historical `data/evals/m2/results.json` with complete five-case live demonstration.
- [~] Review-only claim package export and no insurer settlement commitment are preserved; browser exercise records screenshots. Security and overall verification outcomes are maintained in `docs/hackathon-final-requirements-audit.md`.

**Audit rule:** Only a completed run and its real guard/inference/evidence records can close the hackathon gate. Unverified checklist items remain PARTIAL/BLOCKED; Phase 5A synthetic hosted OCR accuracy and professional/production approval gaps continue to apply.

**Phase 5/6 follow-up, 2026-12-01 — local software gates:** the missing syntax-check test is now present and repository verification passed 518/518 tests (including the new API retry/preflight tests) with 229 insurance-intelligence assertions. OrbStack was started and Docker smoke passed, including a real native Sharp PNG crop and Poppler page-specific PDF raster/crop inside Alpine. A newly added synthetic end-to-end HTTP retry test proves correct last-page targeting, source-hash preservation and exactly one mocked alternative-model dispatch under concurrent requests; an offline, zero-credit configuration preflight documents the absent operator-pinned SIE model, endpoint and credit budget. The previous hosted-OCR **accuracy gate remains FAILED/UNVERIFIED for the new retry path**; no live inference or independent patient-data evaluation was run. See `docs/ocr-phase5-6-engineering-report-2026-12-01.md`.

**Clean-checkout CI-equivalent follow-up:** `npm run test:portable` passed **500/500** tests across 82 files, omitting 3 historical restricted-evidence replays. The offline configuration preflight correctly returned `NOT_READY` because no endpoint, model pin or credit cap was supplied; this does not alter the unchanged hosted production-validation gate.

## Hackathon targeted guard remediation — 2026-12-02 (local)

- [x] The `sie-enrich` route now guards optional translated working-copy text before persistence and response. Stored and legacy translations are checked on claimant reads; rejected text is held with corrected counts and original OCR lines stay intact. Async translation adapter handling and provider-error note redaction are verified.
- [x] Focused synthetic guard/enrichment tests 49/49, security tests 60/60, portable clean-checkout tests 690/690 and lint all passed with SIE credentials removed. See `docs/hackathon-guard-remediation-2026-12-02.md`.
- [ ] **Overall outgoing-message coverage remains PARTIAL.** Every-route and export fault-injection proof, independent hosted quality evaluations, actual deployment/security approval, professional insurance and privacy reviews, and organizer eligibility still remain open. No paid inference or external deployment occurred.

## Hackathon release engineering recheck — 2026-12-02 (synthetic only)

- [x] Outgoing guard metadata hardening: fixed unsafe verdict reason codes, sanitized provider model IDs, and pinned guard-model mismatch abstention. Synthetic live-route integration now includes the owner privacy export of older stored translations and hostile provider text. Focused guard/UI suite **40/40 PASS**.
- [x] Full repository no-credential `npm run verify` **711/711 PASS**, plus explicit `npm run security:verify` **62/62 PASS**, 229 insurance intelligence assertions, 16/16 authored intake challenges and four pinned prospective evidence stages. No hosted model calls.
- [x] Real Chrome claimant, reviewer/stress and prospective evidence/browser checks PASS, including 390px mobile judge quick-navigation verification, local downloads and zero observed off-site page requests.
- [x] Local Kiri Docker build and smoke PASS (synthetic API, Sharp image and Poppler PDF crops, source evidence and financial holds); Compose config PASS; temporary smoke resources cleaned.
- [x] Five-case historical hosted SIE evidence offline verified 47/47, four formats and three language modes. Historical insurer-directed message without a separate recipient guard remains withheld. Existing 140.5-second video digest independently matches its proof metadata, but is not newly recorded SIE inference.
- [ ] Actual deployed public synthetic demo, new authorized hosted SIE quality run and independent exhaustive every-route failure/recipient proof still open. Production preflight v9 against frozen gate v8 remains `PRODUCTION_DEPLOYMENT_BLOCKED` with 15 blocks, despite a running local Docker engine.
- [ ] Team registration, eligibility of independently developed/pre-existing and previously showcased work, official final deadline and organizer submission still require direct confirmation. See `docs/hackathon-submission/ELIGIBILITY-AND-DEADLINES-2026-12-02.md`.

Evidence handoff: `docs/hackathon-submission/READINESS-RECHECK-2026-12-02.md`. No payments, insurer submissions, real-patient processing, new public Git push or chargeable inference occurred.

## Fresh hosted SIE hackathon acceptance — 2026-12-02 (new paid synthetic calls)

- [x] Hosted SIE Qwen3Guard passed **6/6** actual safe/unsafe synthetic multilingual tests (English, Hindi, Hinglish), with independent provider request IDs. This tests six chosen messages, not every possible unsafe statement.
- [x] Reproduced default provider integration failure: initial fresh five-case run **40/47 BLOCKED**. SIE quoted **18,566 credits** for a one-page fictional PDF document against the application's 200-credit safety cap; no unquoted PDF inference occurred. Default PNG OCR also produced an unparseable flattened row in Case 2. Failed evidence retained.
- [x] Implemented opt-in **synthetic/local-demo-only** full-page Poppler raster PDF → official hosted image OCR, using pinned `zai-org/GLM-OCR` (25-credit quote on sampled page), per-page and all-pages quote limits, immutable source/page IDs, no automatic retry, and human review. Default production path is unchanged and does not enable raster-primary mode.
- [x] Fresh actual hosted five-case pipeline passed **47/47**, then a stronger new check exposed that the Case 5 insurer query text equaled the claimant text. Repaired with different recipient-appropriate messages and verification of exact saved SHA-256 inputs, intended recipients, unique Qwen guard receipt IDs and safe verdicts.
- [x] **Newest full live five-case acceptance: 48/48 PASS**, five synthetic cases, no blocker, including independent insurer-recipient guard. Source evidence: `work/hackathon-final-evidence/run-2026-12-02T09-07-30-267Z/` (ignored/private). No insurer submission, payment, or new public Git push. `Dockerfile` includes the optional raster-primary runtime module.
- [x] Fresh hosted `zai-org/GLM-OCR` prospective run over 12 source-hash-verified held-out **generated fictional** PNG bills: **12/12** strict exact invoices and **57/57** exact line-amount pairs; 12 individual provider receipts each reported **25 credits debited** (300 total for this benchmark). Gold labels were never sent to SIE. This is not independent real-bill accuracy evidence; see `docs/hackathon-submission/LIVE-SIE-RECHECK-2026-12-02.md`.
- [x] Full offline repository `npm run verify` after raster and recipient fixes **720/720 PASS**, zero failures, along with 229 insurance-intelligence assertions across 38 scenarios, 16/16 fictional intake challenges, deliverables and all four pinned prospective verification stages. The 3 new optional held-out benchmark-unit tests were separately run **3/3 PASS** and registered in `package.json` while the original full run was already underway. Dedicated security suite **62/62 PASS**; rebuilt local Kiri container smoke **PASS** including Sharp and Poppler page crop. No live paid calls were initiated by these regression suites.
- [ ] No real-patient production approval, independently labeled real hospital OCR benchmark, production TLS/OIDC deployment, organizer final registration/submission, or independent exhaustive every-route adversarial guard audit. The newly passing rubric does not waive these gates.

Full engineering/run documentation: `docs/hackathon-submission/LIVE-SIE-RECHECK-2026-12-02.md`.

## Six-day hackathon judge UX and release-preparation pass — December 2, 2026

**Scope:** claimant experience, demo storytelling, safe synthetic evidence distribution and release preflight. These changes do not lift any real-patient, payment, legal/policy or deployment sign-off gates.

- [x] Five claim stages (**Story → Documents → Check → Review → Local package**) now reflect actual persisted claim status. Keyboard/motion-conscious next action, live progress, true saved model/rule activity, separate claimant/insurer guard outcomes, and actionable holds are displayed; no fabricated inference and no raw OCR/patient text is echoed in the journey timeline.
- [x] Hindi/Hinglish/English starter choice, clear optional microphone consent and typed fallback. Language selection is made **before** claim creation, with localized prompts and no silent edit to an existing claim's locale.
- [x] Judge page has a 60-second route, truthful *recorded* agent action checkpoints and direct uncertainty-challenge shortcuts. Actual Chrome end-to-end claim acceptance, local downloads and **390px mobile judge layout PASS** without hosted SIE spend (log `work/judge-ux-2026-12-02-browser-v3.log`).
- [x] A **new single-session 26-scene v5 Chrome screencast with post-added narration** shows source review, failure holds, human corrections, synthetic local JSON downloads and historical SIE cases. Video `work/hackathon-review-stress-demo/claimsathi-judge-journey-continuous-v5.mp4` and proof `judge-journey-continuous-v5-proof.json` carry SHA-256 **ec670b2f0649fad564e675f72a16a20cfd7405472c0298c22449bb5ed2c1fa95**. Recording makes **zero new hosted SIE calls** and labels historical inference.
- [x] A minimal, API-free **static judge evidence ZIP** (6.05 MB) was prepared under ignored `work/judge-static-https-ready-2026-12-02T09-49-11-767Z.zip`. Verified static-only Chrome: five cases, six evidence checkpoints, historical insurer draft withheld, zero backend API requests, zero off-site network requests, PASS at **390px**. Separate release preflight `LOCAL_PACKAGE_CHECKS_PASS` + video digest `VERIFIED_LOCAL_VIDEO`; source-hashed frozen historical **47/47** snapshot still withheld unguarded recipient draft. **Static package NOT deployed**.
- [x] Local historical public evidence packager reverified source hashes and frozen 47/47, separate from privately recorded fresh **48/48** hosted SIE end-to-end and **12/12 synthetic bill** benchmark. No source or API key was injected into the static package.
- [x] Judge pitch, architecture, six-day handoff, static HTTPS deployment procedures and **blank** three-participant usability worksheet prepared. No real participant feedback has been claimed or collected.
- [ ] Public HTTPS hosting / final organizer upload **not performed** (registration already completed per team). Final eligibility and submission terms, selected hosting platform, licensing review and owner portal acceptance remain manual.
- [ ] Independent blinded real-patient/real-bill OCR accuracy, domain/expert sign-off, production consent and security sign-off remain blocked.

See `docs/hackathon-submission/JUDGE-UX-AND-SIX-DAY-PLAN-2026-12-02.md`, `DEPLOY-STATIC-JUDGE-AND-SAFETY.md`, `JUDGE-PITCH-V5.md`, and `USABILITY-TEST-TEMPLATE.md`. Existing unrelated working-tree changes preserved; no commit or push was made.

### Final UX verification addendum

- [x] After the final source and static bundle changes, offline `npm run verify` **734/734 PASS**, zero failures (including type/syntax, lint, new UX/static unit tests, deliverables, 229 insurance-intelligence assertions, 16/16 synthetic intake and pinned prospective evidence).
- [x] Dedicated `npm run security:verify` **62/62 PASS**. Updated offline security test harness confirms the historical static snapshot fallback and missing insurer guard remain held.
- [x] Actual Chrome `npm run browser:acceptance` **PASS**, including claimant-stage 390px fit, judge action-trace 390px fit, Hindi/Hinglish controls, explicit approval, four local downloads, stale-edit prevention and incomplete-case 409.
- [x] Actual **static-only** Chrome `npm run hackathon:judge:static:browser` **PASS**, five SIE historical cases, six source-related trace checkpoints, withheld insurer draft, zero API calls and zero off-site requests.
- [x] `npm run compose:check` **PASS** and historical evidence `npm run hackathon:package` **47/47 original PASS** without new hosted SIE calls.
- [x] New v5 video `ffprobe` confirmed **138.75 s, H.264 1440×810 + AAC, 26 scenes, 1,110 frames**, matching SHA proof; static ZIP `unzip -tq` confirmed no corrupted assets. Static package `LOCAL_PACKAGE_CHECKS_PASS` and `VERIFIED_LOCAL_VIDEO`; **no public HTTPS site was deployed**.
- [x] Final rebuilt Kiri container `npm run docker:smoke`: **PASS, exit 0** on temporary port 3327, including health/API, financial ledger, source evidence, Sharp PNG crop and Poppler PDF page/crop integrity. Temporary smoke containers/volumes were cleaned up; default Docker context was not changed.

## OCR research and bounded preprocessing upgrade — December 2, 2026

- [x] Compared contemporary OCR engines and document parsers against **financial table, Hindi and source-grounding** needs, rather than treating a general OCR leaderboard as a medical claims benchmark. Sources and model-selection caveats in `docs/ocr-research-and-upgrade-2026-12-02.md`.
- [x] Added an **opt-in** PDF `detail` raster profile up to 3,200-pixel longest edge, with 8-million-pixel decoded-image bound, unchanged standard 1,600px default, no original PDF mutation, physical-page/rotation preservation and SHA-256 of source/derived image.
- [x] Only an already selected, independently modeled source-linked **selective PDF retry** may use `CLAIMSATHI_OCR_RETRY_DETAIL_RASTER=1`. The synthetic-only hosted PDF-image primary may use `CLAIMSATHI_OCR_PDF_RASTER_DETAIL=1` **only** in the existing preflight/quote/cap path. No implicit extra SIE request or unquoted paid fallback.
- [x] Added narrow Hindi OCR bill heading and summary-label interpretation, retaining untouched Devanagari source digits, raw quotes, and mandatory human review; unknown values/labels are not invented.
- [x] New `test-ocr-research-improvements.js` exercises Hindi Markdown/HTML tables, injection holds, source values, resolution, cap, rotation, model-quote gates and selective retry provenance. Combined focused OCR tests: **54/54 PASS**; dedicated security suite **62/62 PASS**.
- [x] Local synthetic-only Tesseract sensitivity test: single generated 5.1-point A4 fictional PDF, exact amount strings **6/18** at 1,600px vs **18/18** at 3,200px. This is a controlled **input-resolution experiment**, not an independently validated model/hospital/medical OCR accuracy metric. No hosted SIE dispatch.
- [ ] Independent blind bill/source annotations, representative hospital formats, multi-script model A/B, production data permissions and provider account approval **remain open**. A detail image can increase memory, latency and quoted credits; it must not automatically replace primary OCR or determine eligibility/payment.
- [x] OCR upgrade Docker recheck: `DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3331 npm run docker:smoke` **PASS, exit 0**, including real container build, page-3 Poppler raster, Sharp crop, source digest, API health and financial ledger. Existing default Docker context preserved; synthetic test container and volumes were cleaned.
- [x] Local fictional Tesseract sensitivity repeated after pinning generated PDF metadata: **the same source SHA-256 `6e21b2294625aede6f77476c20472f5287df19daeb3469c1284e818664a84a5c`** and exactly **6/18 vs 18/18** amount-string matches across two independent local runs. This is *not* a real-world OCR accuracy measurement.
- [x] `npm run compose:check` **PASS**; `npm run security:verify` **62/62 PASS**, zero failures. No new paid hosted inference or real patient processing.
- [x] Final `npm run verify`: **741/741 PASS, exit 0, zero failures**, including full code syntax/lint, deliverables, 229 source-bound insurance-intelligence assertions, 16/16 authored fictional intake, 15/15 policy citations, 20 independent *generic* Indic OCR crops, and separately frozen retrospective/prospective OCR reports. Prospective OCR report remains **11/12 exact fictional images and 51/57 line-description/amount pairs**, not falsely promoted to 12/12 nor a real-hospital benchmark. No SIE run or paid hosted inference in this verification.
