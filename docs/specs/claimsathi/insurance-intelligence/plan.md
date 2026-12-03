# Delta execution plan

1. Bind policy profiles to official source identity and fail closed on schedule/version/endorsement ambiguity.
2. Build source-labeled terminology catalog and deterministic/lexical normalization; retain optional SIE as a candidate only.
3. Add isolated synthetic dev/held-out data and independent offline scorer.
4. Integrate SIE discovery with version filtering; render evidence-backed assessment and gaps in existing UI.
5. Complete pitch/documentation cleanup; update GATES and README without changing the M1 tag.
6. Run existing verification and newly added deterministic offline checks; inspect actual outputs; preserve synthetic-only and no-publish/no-submit constraints.

Parallel file ownership: policy agent (`policy-rules.js`, `test-policy-rules.js`, `data/policies/**`); expense agent (`workflow-evaluator.js`, `test-workflow.js`, `data/expense-catalog/**`); evaluation agent (`scripts/evaluate-insurance-intelligence.js`, `data/evals/insurance-intelligence/**`, `package.json`). Integrator owns server/UI/docs/pitch. Shared docs are integrator-only.

## Phase 5A–8A roadmap and current status (2026-11-30)

The integrated verification and focused phase checks pass, but each phase below remains an engineering foundation or partial implementation until its named external or product gate is met.

| Workstream | Current state | Next required milestone | Gate still open |
|---|---|---|---|
| Phase 5A — document intelligence | Hosted OCR with pinned docling:ocr primary PDF, opt-in GLM-OCR raster review, LightOnOCR image; source hashes and competing raw OCR retained; explicit low-resolution rescan holds; claimant corrections/audit preserved; current cross-phase plain npm verify 261/261 pass with test serialization and automatic canonical temp. | Sixth frozen synthetic all-strata P=100%, R=75%, F1=85.7%, exact totals 3/4; 3/3 eligible high-quality documents accepted with 75% coverage; numeric threshold FAILED. | Independent verified production representative benchmark, lawful medical processing authority, qualified annotator adjudication, privacy/security and owner approval OPEN. |
| Phase 5B — full-text policy retrieval | Synthetic Poppler PDF ingest, persistent hash-bound corpus, restart-safe exact-version lookup, live HTTP route and citation validation implemented. | Obtain source rights/key for authorized corpus; review complex layouts/OCR; qualify independent held-out annotations. | No licensed corpus or independent clause annotations; provisional synthetic benchmark is engineering-only and >=95% recall@5 remains blocked. |
| Phase 7A — security/privacy | Response headers, process-local rate limits and tested authorization/path/audit/cookie helpers implemented; 7 helper tests plus integrated response-header coverage. | Choose identity/session approach, define tenant/ownership model, and authorize every case/document/export route. | Authentication, route authorization, privacy/security review, encryption/retention/deletion, and deployment controls. |
| Phase 8A — UX/accessibility | Keyboard, upload announcements, labels and responsive/focus/touch-target improvements; 3 static tests and real headless Chrome acceptance pass. | Render and inspect mobile viewports and run Firefox/WebKit/screen-reader checks; capture screenshots. | Cross-browser and assistive-technology validation; no accessibility conformance claim. |

Verified in the current integration pass: `npm run verify` passed **199/199 tests**, syntax and deliverable checks, plus 229 offline assertions across 38 synthetic scenarios; Phase 5A/5B focused suites passed **41/41**. No hosted OCR call or real claimant data was used. `SIE_API_KEY`, `SIE_BASE_URL` and pinned PDF/image OCR model variables were absent. These results do not establish insurance-domain validity, security compliance or production readiness. Detailed evidence: `docs/phase5a-document-intelligence.md`, `phase5b-fulltext-policy-intelligence.md`, `phase7a-security-assessment.md`, and `phase8a-ux-accessibility.md`. Later 2026-11-30 follow-up: real hosted synthetic OCR was run; this earlier no-hosted statement refers only to the previous integration pass. Holdout numerical gate failed (see Phase 5A documentation).

Final Phase 5A 2026-11-30 status amendment: strict OCR HTML-table normalization was added and re-evaluated on a second fresh unseen corpus. Real hosted final line recall 62.5%, exact stated totals 2/4; accuracy acceptance still fails. Focused 25/25, full 210/210, browser and OrbStack PASS. See latest appended measurement section in docs/phase5a-document-intelligence.md.
