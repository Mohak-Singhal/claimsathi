# Phase 6 — controlled expert-review workflow

**Status: ENGINEERING IMPLEMENTED; DOMAIN REVIEW BLOCKED.** This isolated, offline workflow records evidence references and external review assertions. It does not authenticate a person or professional qualification, establish policy applicability, execute a policy rule, decide coverage, approve a claim, or calculate payable amounts.

## Human review handoff

- Qualified insurance wording and applicability review: [Phase 6A qualified insurance reviewer packet](docs/phase6a-qualified-insurance-reviewer-packet.md). Status remains **PENDING** actual qualified reviewers, independent identity/credential verification, source-byte/hash verification, and completion of the blank disposition/signature fields. The packet's browser PDF cross-check is limited to visible identity labels and printed page references; it is not a professional validation or source-byte authentication.
- Separate arithmetic-only review: [Phase 6B independent arithmetic worksheet](phase6-independent-arithmetic-worksheet.md). Internal recomputation is complete for the listed fixtures; qualified external arithmetic sign-off remains pending.

These artifacts are review aids only. Neither creates approval or enables a policy, coverage, or payable decision.

## Implemented

- `phase6-expert-review.js` creates a versioned review artifact bound to the registered legacy HDFC ERGO policy profile, exact UIN, wording version and source SHA-256.
- A plan requires exactly one schedule reference with a matching schedule/claimant UIN; exact schedule ID/hash; the exact policy wording source; and a hospital-bill source reference. Endorsements and prior settlements must be attached with matching IDs/hashes, explicitly declared absent, or marked unknown with a reason. References are structurally checked; this does not authenticate source bytes or claimant facts.
- The plan must enumerate all nine registered financial-rule contracts, their exact clauses/pages/source hash, and an explicit present/missing binding for every required fact. A source-present binding must resolve to a source of the allowed kind and exact hash. Qualified-review facts remain missing until a future authenticated review system exists.
- The independent calculation oracle must have frozen source, fixture and expected-output hashes plus a positive case count. Its review status is pinned to `pending_external_review`; the prototype cannot self-mark it complete.
- Reviewer roster entries distinguish insurance-domain, independent-calculation and adjudicator roles. Identity, qualification and independence verification references are present but null; all statuses must remain `pending_external_verification`.
- Review assertions bind to the current artifact hash, artifact revision, reviewer role and rule/source target. Entries form a SHA-256 hash chain. A reviewer may record `approve_rule_contract`, `request_changes` or `defer`, but every approval has `approval_effective: false` and the artifact remains blocked.
- The artifact and every review are guarded against coverage/payable fields. `rule_execution_enabled` and `claim_decision_enabled` remain false; payable and coverage fields remain null.

## Reviewer/admin UI handoff

The read-only review inventory is represented in the qualified reviewer packet: nine separate rule IDs, clause/page locations, source hashes, and required-fact keys, plus exact policy/UIN/version, one schedule, endorsement/prior-settlement evidence status, and the separate frozen calculation oracle. Identity, qualification and independence remain unverified; no acceptance or signature has been entered.

The Phase 6 reviewer/admin UI now uses the integrated route contract: administrator prepare/assign, owner summary, assignment-scoped reviewer submissions, reviewer profile self-report, administrator evidence-reference recording (which remains pending), and redacted audit history. It binds writes to the backend revision and artifact hash, renders the nine returned rule contracts and distinct arithmetic oracle, and treats invalid audit integrity as a hold. Backend route tests and authenticated browser acceptance are pending. No UI path sets credential verification or an effective claim decision. Acceptance criteria are listed in [Phase 6 reviewer/admin UI QA](docs/phase6-reviewer-admin-ui-qa.md).

## Verification

Run:

```sh
node --check phase6-expert-review.js
node --check test-phase6-expert-review.js
node --test test-phase6-expert-review.js
```

The five targeted tests cover exact policy/version binding, nine rule checklists, oracle commitments, schedule identity, endorsement/prior-settlement source checks, reviewer verification blockers, role-restricted review assertions, hash/revision mismatches, audit-chain tampering and attempts to inject payable/coverage outcomes. Results: **5/5 passed**.

The Phase 6 UI regression suite (test-phase6-ui.js) passes **5/5 static tests** for role-separated views, confirmed route wiring, revision/hash-bound submissions, pending credential language, ineffective assertions, source-bound rule/oracle display and review-history integrity. Backend route integration and authenticated browser interaction have not yet been tested because the backend implementation is still in progress.

## External actions required

1. A qualified insurance professional must review the exact official wording, schedule options, endorsements, prior settlements and relevant claim evidence for every rule.
2. A separate qualified calculator or auditor must review the frozen arithmetic oracle and its expected outputs.
3. An independent verifier must check reviewers' identity, current credentials, scope and independence using an approved external record. This repository has no identity provider or secure reviewer account system, so no verification reference or approval is currently present.
4. Source documents and extracted facts must be reviewed against original bytes by authorized people; matching a SHA-256 reference only detects later byte changes when bytes are available.
5. Complete synthetic backend route tests, then run authenticated synthetic browser QA for all role views, denial cases, stale revisions and audit integrity. The review workflow must not be used to approve claims.

Phase 6 is not approved. The app's existing financial scenarios remain explicitly counterfactual, and no coverage, rejection or payable decision has been enabled.
