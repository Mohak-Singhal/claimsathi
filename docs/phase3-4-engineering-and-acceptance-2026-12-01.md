# ClaimSathi — Phases 3 and 4 engineering and acceptance

Date: 2026-12-01. Branch: claimsathi/insurance-intelligence.

## Scope and decision

Phase 3 source-evidence quotation capture, uploaded-file SHA-256 checks, claimant acknowledgment, independent self-declared crosscheck/dispute, revision checks and approval locks already existed. Phase 4A actual Chrome approval/export, Phase 4B SIE source-linked policy clause candidate retrieval and expense-category suggestions, and Phase 4C/D prospective blind benchmark/reviewer-workflow scaffolding also already existed. This work extends them rather than rebuilding them.

**Phase 3 engineering: implemented and hardened. Phase 4 engineering: implemented and hardened; formal Phase 4 acceptance still BLOCKED.** Phase 1 genuine-invoice production approval is a separate open gate. No payable or insurer benefit outcome is inferred.

## Phase 3 hardening

- In `source-evidence.js`, the source value must match a complete textual value in its quotation, not a substring of a larger number or word. For example, '400' inside '1400' or '400.00' is rejected, whereas '400.00' within 'INR 400.00' is allowed. This proves only text anchoring, not document authenticity.
- A later crosscheck revalidates the original source quote, current document ID/kind/hash, source text origin and full asserted value before recording the human decision. Changed provenance is held.
- `summarizeEvidence` now exposes per-record `source_anchor_state` and `stale_source_record_count` so a previously matched, now missing or mismatched excerpt is not presented as current review evidence.
- The claimant UI visibly displays that status, uses the actual stored self-declared reviewer role, and hides the crosscheck form for stale source records. Affected facts require re-entry or source review.
- New tests cover partial monetary/word tokens, stale source text, changed source SHA-256 and review-only rendering.

## Phase 4 hardening

- `policy-clause-retrieval.js` filters a candidate's multiple source refs to the selected **exact policy edition, official URL and source SHA-256**. An unrelated first ref cannot be included in a generated citation or candidate label.
- `public/app.js` hides previously saved SIE clause candidates unless the currently selected policy identity is verified and the candidate matches exact UIN, version, URL and SHA-256. The UI explains when stale suggestions were hidden. Raw model scores are labeled **not probabilities**.
- Added tests for mixed-source candidates, wrong-edition-only refs, stale saved policy rankings, and continued review-only/no-payable status.

## Existing Phase 4 benchmarks and what remains open

- **Phase 4A:** actual Chrome synthetic evidence/approval/export flow existed and is tested. No insurer submission or authorization implied.
- **Phase 4B expense terminology:** earlier saved hosted SIE reranker top-1 **37/42 (88.1%)**, below the 95% gate. Post-hoc selection diagnostics do not constitute a new held-out benchmark.
- **Phase 4B rule-contract retrieval:** saved hosted SIE recall@5 **36/36**, top-1 **32/36** on synthetic source-mapped paraphrased clauses. This is candidate ranking, not full policy wording/applicability or insurance coverage.
- **Phase 4C/D:** an unlabeled synthetic 84-query prospective manifest and offline dual-review/reviewer-token/adjudication scaffolding already exist. There are no authenticated independent reviewers, professionally verified gold labels, new blind hosted inference or qualified release signoff. Local tokens do not prove identity.
- The independent Phase 4 gate stays **BLOCKED** until verified annotators, a frozen novel test corpus, independent labels and adjudication, live held-out SIE predictions, >=95% true top-1 terminology accuracy and signed release review are supplied. A fabricated perfect score never clears the gate.
- Phase 1 production acceptance remains blocked independently. No new hosted SIE inference, patient uploads or paid credits were used during this Phase 3/4 hardening pass.

## Reproduction and reports

- Source: `source-evidence.js`, `policy-clause-retrieval.js`, `public/app.js`.
- Tests: `test-source-evidence.js`, `test-policy-clause-retrieval.js`, `test-phase2-scenario-ui.js`, and existing phase4/source/API tests.
- `npm run verify`, `npm run security:verify`, `npm run test:portable`, `npm run browser:acceptance`.
- Phase 4 acceptance command: `npm run phase4:gate -- --manifest work/prospective-expense/unlabeled.json`; exit code 2 indicates correct fail-closed acceptance hold.
- Previous Phase 1 real-patient release gate: `work/ocr-upgrade/phase1-production-gate-v8.json` — NOT approved.

**Engineering completion is not independently qualified insurance rule certification, patient production deployment, insurer payable adjudication, or external submission.**

## Verified results for this implementation pass

Full local `npm run verify`: **417/417 tests passed**, deliverable check passed, and 229 insurance-intelligence assertions across 38 scenarios passed. `npm run security:verify`: **47/47 passed**. The targeted source-evidence, clause retrieval, expense, browser-UI and Phase 4 fail-closed suite passed **43/43** after a test-fixture correction. Frozen historical OCR and other user files were not modified. A create-only offline `npm run phase4:gate` report was saved as `work/phase3-4/phase4-acceptance-v1.json` with **84 unlabeled synthetic cases, 37/42 previous expense results**, false independent-review/accuracy/freeze gates, and `phase4_closed=false`; the CLI exited 2 by design. No new hosted SIE calls or patient document uploads were performed.
