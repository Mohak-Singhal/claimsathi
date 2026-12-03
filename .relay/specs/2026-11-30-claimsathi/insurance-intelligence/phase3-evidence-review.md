# Phase 3 — source-linked financial input review and acceptance evidence

Date: 2026-11-30. Status: **engineering implementation**, not qualified insurance approval, source authenticity certification, or production patient-data processing.

## Outstanding Phase 1 changes reviewed (not merged automatically)

The working tree before Phase 3 contained uncommitted modifications to:
- `data/policies/financial-rules-legacy.json`: extra Tier 1/Tier 2 location inputs and a distinct exclusion/wording/qualified-review evidence contract.
- `financial-rule-definitions.js`: accepts multiple source kinds and rejects false qualified-review evidence.
- `test-financial-rule-definitions.js`: new tests for those changes.
- `phase1-rule-audit.md`: updated clause rationale.
- `data/evals/insurance-intelligence/results.json`: regenerated timestamp.
- During the implementation, separate untracked expense and SIE evaluation files also appeared. They are not Phase 3 deliverables.

The legacy HDFC my: Optima Secure PDF was fetched from its official manifest URL again; its SHA-256 matched `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`. The co-pay exception **is present** in D.1.24; the section heading and explanatory introduction appear on printed page 40, and the exact exception sentence (Tier 2 person treated in Tier 1, no co-payment) appears on **printed page 41**. The registry now cites pages [3, 40, 41]. No affected financial rule is executable; the exception must not automatically waive any actual charge. The exclusion edits distinguish source kinds and have defensive tests, but their applicability remains an expert-review question.

This Phase 3 commit does **not** include any of those independently modified Phase 1 or SIE files.

## Implementation

- `source-evidence.js`: validates fact names against the active Phase 1 financial contracts. Requires the exact supported legacy UIN and a single schedule with matching claimant confirmation, no unresolved endorsement or conflicting schedule. Rejects all interpretative `review.*` input contracts and any special `qualified_review` kind because this app cannot validate reviewer credentials or declare policy applicability.
- Each recorded entry requires claimant acknowledgment, short claimed value and supporting exact excerpt, matching uploaded document kind, ID and SHA-256, a fresh server-side SHA-256 computed from the actual persisted uploaded file bytes, and presence of *both the excerpt and the claimed value* in saved source text. The human crosscheck rechecks those bytes. Missing or modified files hold.
- For `text/plain`, the match is against claimant-uploaded text; the source is explicitly marked `CLAIMANT_UPLOADED_PLAIN_TEXT`. For previously extracted text from an image or PDF, the record states `MODEL_EXTRACTED_TEXT_UNVERIFIED`; it is not accepted as independently verified OCR. Scans without text return `READABLE_TEXT_REQUIRED`. No OCR call is invoked by the new endpoints.
- Recorded facts enter `AWAITING_HUMAN_CROSSCHECK`. A second explicit API request records `matches_source` or `disputed`, a meaningful note and a *self-declared* role. Source text is rechecked before the action. Reviewer credentials are always `false`; an alleged credential in the request is ignored. A disputed record cannot be accepted without new source entry. Stale record revisions are rejected.
- The two new routes are `POST /api/claims/:id/source-evidence` and `POST /api/claims/:id/source-evidence-review`. A held input returns HTTP 422; an approved case is immutable (409).
- The API records structured audit entries and shows `source_evidence_review` on the claim. The browser insurance panel contains source-input and human-crosscheck forms, source-kind/quote states, and strong reminders that all claim/insurer decisions are unknown. XSS-sensitive content is escaped in display.
- Changing the claimant-confirmed UIN invalidates the earlier `financial_context` entries, and uploaded documents or updated claimant data refresh the readiness and evidence panel. Any successful source edit invalidates a previously recorded *hypothetical* financial scenario. Existing M1 approval/export behavior is unchanged.
- No service claims to authenticate the original document or detect alterations before upload; SHA-256 checks only preserve the exact bytes of the already-uploaded file. Claimant uploads are not authoritative clinical/insurance evidence. The reviewer field is not authenticated and is not a professional signature.

## Test and operational boundaries

- Unit tests cover source quote containment and value-in-quote, document kind and hash mismatch, unreadable scan hold, OCR source origin, stale revision, explicit human crosscheck/dispute, unsupported UINs and endorsements, unqualified reviewer claim, and null payable fields.
- API tests cover end-to-end source record, reviewer acknowledgment, audit persistence, document matching, UIN collision, tampered hashes and approved-claim immutability.
- Docker smoke uses a synthetic bill excerpt plus a self-declared crosscheck and confirms no payable or professional sign-off.
- The latest `npm run verify` passed 105/105 tests, syntax and deliverable checks, and 229 offline assertions across 38 synthetic scenarios. The no-key Kiri Docker rebuild and HTTP smoke passed on host port 3317 after the missing public `node:22-alpine` base image was pulled. The default Docker context stayed `colima-swe-bench-x86`.
- A separate hosted SIE terminology pilot was run on synthetic text: held-out expense top-1 was 37/42 (88.1%) with 42/42 recall@5; it fails the 95% top-1 gate. No clause recall@5 was measured. No real insurer adjudication, source authentication, professional review, payment estimate, claim submission, or privacy/regulatory approval has been performed.

## Safe next work

1. Obtain independent qualified approval of the source-kind changes and non-executable rule contracts.
2. Add secure reviewer authentication and authorization with an externally validated insurance-domain review process before any qualified review can be marked complete.
3. Verify schedule terms, hospital billing and prior settlements against authoritative documents in a controlled, consented workflow; independent OCR accuracy and clinical validation still need evaluation.
4. Develop policy-adjudication monetary oracles only after external insurance-domain interpretation and endorsement validation.
5. Complete actual browser approval/export E2E and expanded real SIE evaluations separately.

**Invariant:** `qualified_insurance_signoff=false`, `policy_adjudication_allowed=false`, `verified_admissible_paise=null`, `estimated_payable_paise=null`, `insurer_approved_settlement_paise=null`.

## Source-text matching and source-drift review hardening — 2026-12-01

The existing Phase 3 source-ID, file-byte SHA-256 and claimant acknowledgment controls were retained. The literal-value check now rejects partial numeric/word substrings rather than admitting a claimed `400` from a printed `1400` or `400.00`. A later crosscheck revalidates the stored literal quote and claimed value against the same current document kind/hash and original text provenance. The record summary exposes `source_anchor_state`, counts stale records and keeps qualified insurance signoff/payable fields unavailable. The claimant UI surfaces stale status, uses the actual stored self-declared reviewer role and withholds crosscheck action on stale records. This is **text-anchoring integrity**, not source authentication, professional credential verification, insurance coverage validation or release approval. Regression: `test-source-evidence.js`, `test-phase2-scenario-ui.js`; details `docs/phase3-4-engineering-and-acceptance-2026-12-01.md`.
