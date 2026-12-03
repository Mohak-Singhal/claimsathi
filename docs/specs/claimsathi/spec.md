# ClaimSathi functional and non-functional specification

## Functional requirements
| ID | Requirement | Priority | Acceptance criterion | Evidence |
|---|---|---|---|---|
| FR-01 | Start and progress reimbursement claim by voice with accessible text alternative | P0 | Given supported browser, user can record or type intake and see transcript/text persisted to the case | voice workflow manual check |
| FR-02 | Upload PDF, image, audio and text within configured limits | P0 | Accepted types persist to one case; invalid type/oversize receives actionable error | ingestion tests |
| FR-03 | Extract typed claim facts and preserve source/page references; unknown stays null | P0 | Fixture extraction shows values with citations; conflicting values remain flagged | extraction tests |
| FR-04 | Ask targeted clarification and present source-backed findings, missing checklist and localized summary | P0 | Ambiguous policy yields a targeted question; material findings link source/page; user can hear or read a Hindi/English summary | abstention and workflow checks |
| FR-05 | Deterministic versioned rules evaluate only reviewed conditions using paise | P0 | The supported UIN profile compares claimant-confirmed period and member names with source schedule references; conflicts/unsupported terms hold without a coverage decision | policy-rule tests |
| FR-07 | Require explicit user approval before package export | P0 | Export endpoint refuses an unapproved case and records approval actor/time | approval test |
| FR-08 | Export a version-matched insurer form draft, evidence index, report, JSON and manual submission instructions; no forged certification | P0 | Approved synthetic case produces downloadable outputs; unknown values, signatures and hospital certifications stay blank | package test |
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
