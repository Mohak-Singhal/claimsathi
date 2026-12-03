# Phase 6 reviewer/admin UI — contract and QA checklist

**Status (updated 2026-12-03):** Reviewer UI and backend routes are integrated. The current full offline suite exercises synthetic review API, assignment, revision/audit integrity, browser authentication, and role boundaries. This does not authenticate real professional credentials or validate a customer's operations workflow. The Phase 6 interface consumes server-returned data only; it must not fabricate a review list, assignment, approval, credential status, or review-history entry.

## Required screens and behavior

### Assigned review queue

- Show only reviews returned by the authenticated server for the current reviewer; never enumerate arbitrary case IDs or trust a client-supplied reviewer ID.
- Display assignment status and the exact current artifact revision/hash.
- Keep identity, qualification, and independence labels **Unverified** until the server returns an external verification reference and verified state.
- Do not let a reviewer see another reviewer’s private submission before the server permits that stage.
- If there is no assignment, show an honest empty state; do not synthesize a sample assignment.

### Evidence-bound policy review

- Display the exact policy profile, UIN, wording version and SHA-256 bound to the review artifact.
- Display the single matched policy schedule and claimant-confirmed schedule identity, each source ID/hash, and endorsements/prior-settlement status with their cited source references or explicit unresolved state.
- Present each registered financial-rule contract separately with its clause/page/source hash, required fact bindings, evidence gaps and revision identity.
- Accept only the backend contract’s review actions and rationale. Every submission must include the exact artifact hash and revision; stale submissions must be rejected by the server and shown as stale in the UI.
- Never convert an expert’s assertion into a coverage or payable decision. Keep coverage/payable fields absent and decision controls disabled.

### Independent arithmetic review

- Keep calculation-oracle review separate from policy-rule review and assign it only to an authenticated reviewer whose server assignment has the calculation-review role.
- Display the frozen oracle ID/version, source/fixture/expected-output hashes, case count, arithmetic convention and independent worksheet link.
- Keep an arithmetic assertion distinct from insurance interpretation. It cannot authorize rule execution or populate an insurer payable amount.

### Revision and history

- Render server-provided review events in order with actor reference, assigned role, action, timestamp, artifact revision/hash and prior-event integrity state.
- Mark earlier submissions stale after artifact revision changes; require a new server-issued artifact revision before resubmission.
- Treat an invalid/missing audit-chain result as a blocking integrity error.
- Do not allow UI-only editing of reviewer identity, qualification state, assignment, timestamps or chain fields.
- Self-reported reviewer profiles remain explicitly unverified. An administrator may record an external reference, but the UI states that this records no verification and the backend keeps all states pending until a trusted verifier is configured.

## Automated contract coverage and remaining acceptance

- Contract tests must cover anonymous users, claimant role, unassigned reviewers, wrong reviewer role, cross-tenant access, revoked sessions, CSRF failures, stale artifact hashes/revisions and invalid audit chains.
- Verify that an assigned reviewer cannot upload evidence, edit claim facts, approve a claim, change a policy rule, or enter coverage/payable values through either UI or direct API calls.
- Verify that only the assigned insurance reviewer can submit policy/evidence assertions and only the assigned calculation reviewer can submit the oracle assertion.
- Verify that credential state remains unverified when external verification is absent or pending, regardless of entered profile text.
- Verify no review assertion changes claim status or enables financial-rule execution, coverage decisions, rejection, or payable calculation.
- Existing full verification includes synthetic API/reviewer, OIDC/browser, UI accessibility and authorization tests. Do not use real claimant or reviewer data in these checks.
- Remaining external acceptance: configure the customer's IdP and reviewer roles; verify reviewer credentials through a trusted process; observe customer reviewers using the queue and evidence panels; confirm customer assignment, escalation, SLA, export and claims-system integration requirements.

## Contract dependency

The implementation is bound to the backend endpoints, schemas, assignment visibility rules, revision/conflict semantics, audit-integrity response and reviewer-verification fields. Future UI changes must preserve those contracts; the backend remains the authorization boundary, and UI hiding is not access control.
