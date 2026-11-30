# ClaimSathi functional and non-functional specification

## Functional requirements
| ID | Requirement | Priority | Acceptance criterion | Evidence |
|---|---|---|---|---|
| FR-01 | Start and progress reimbursement claim by voice with accessible text alternative | P0 | Given supported browser, user can record or type intake and see transcript/text persisted to the case | voice workflow manual check |
| FR-02 | Upload PDF, image, audio and text within configured limits | P0 | Accepted types persist to one case; invalid type/oversize receives actionable error | ingestion tests |
| FR-03 | Extract typed claim facts and preserve source/page references; unknown stays null | P0 | Fixture extraction shows values with citations; conflicting values remain flagged | extraction tests |
| FR-04 | Ask targeted clarification for missing/ambiguous policy or facts | P0 | Ambiguous policy fixture yields question and no selected arbitrary policy | abstention test |
| FR-05 | Deterministic versioned rules evaluate only supported conditions using paise | P0 | Rule results include inputs, clauses, arithmetic and uncertainty; unsupported condition holds review | rules tests |
| FR-06 | Show evidence, missing checklist, preliminary findings and localized summary | P0 | Every material finding links source/page; user can hear or read Hindi/English summary | workflow check |
| FR-07 | Require explicit user approval before package export | P0 | Export endpoint refuses an unapproved case and records approval actor/time | approval test |
| FR-08 | Export usable claim form, evidence index, report and JSON; no forged certification | P0 | Synthetic case produces downloadable files; required hospital/claimant certifications stay blank | package test |
| FR-09 | Keep persistent lifecycle, audit trail and case isolation | P0 | Restart preserves case; request for another case cannot read its files | persistence/isolation tests |
| FR-10 | Optional live SIE adapter for M2 | P1 | Real configured SIE call records model, latency and status; missing key is visibly local mode | adapter smoke test |
| FR-11 | Settlement reconciliation and human-reviewed query draft | P1 | Supported statement matches are cited and unexplained deductions are labeled unresolved | M2 eval |
| FR-12 | Insurer submission and payment | P2 | Deferred; no simulated external submission | N/A |

## Non-functional requirements
| ID | Category | Requirement | Target | How measured |
|---|---|---|---|---|
| NFR-01 | Performance | Local UI/API response | p95 under 1 s excluding OCR/model work on reference laptop | request timing |
| NFR-02 | Security | File handling | 20 MB/file; allowlist MIME + signature check; random storage IDs | ingestion tests/review |
| NFR-03 | Privacy | Logs | zero patient names, policy IDs, document text or raw transcripts | synthetic log scan |
| NFR-04 | Cost | M1 | $0 external service required | clean no-key startup |
| NFR-05 | Accessibility | Main workflow | keyboard-only completion; WCAG AA contrast; labeled controls | axe/manual review |
| NFR-06 | Reliability | Startup | Compose app healthy and usable after one command, no `.env` | clean startup check |
| NFR-07 | Observability | Inference | Record operation/model/duration/status without payload or PII | event inspection |
| NFR-08 | Accuracy | Financial | integer paise; deterministic rule tests all pass | test suite |

## Out of scope (v1)
Live insurer/TPA submission, real patient accounts, clinical judgment, production regulatory assurance, broad policy coverage, automated grievance sending.
