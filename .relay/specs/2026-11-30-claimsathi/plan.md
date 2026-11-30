# ClaimSathi implementation plan (existing project)

Repository evidence and the exact first task/verification pair are recorded in `recon.md`. Planning mode ended before implementation began; the current task state is recorded in `execution.md` and `tasks.json`.

## Architecture and trust boundaries
```text
Browser (audio/text, upload, review, approval)
  | same-origin HTTP; untrusted inputs
vanilla browser UI -> Node.js built-in HTTP monolith -> JSON case records + private local files
                                |-- deterministic extraction adapters (local/fixture)
                                |-- versioned policy/rules/evidence engine
                                |-- package exporter
                                `-- optional SIE adapter (explicit external-processing consent)
```

Browser owns presentation and capture, never policy decisions. API owns validation, lifecycle, persistence and access checks. Extraction adapters propose facts but cannot decide eligibility. Rules engine owns deterministic arithmetic, never diagnoses or fills unknowns. Exporter owns document output, never signs or submits. Local storage is demo-only and must not be exposed as production storage. SIE is optional and receives data only after explicit consent; provider failure results in a hold, not fabricated output.

Not building: microservices, Kubernetes, queue, insurer connector, account system, medical diagnosis, external submission, payment movement, arbitrary-policy interpretation.

## Stack decisions
| Layer | Choice | Free/OSS? | Why | Rejected alternative |
|---|---|---|---|---|
| UI | Plain HTML, CSS and JavaScript (M1) | Yes | No build/dependency step; works offline | React/Vite deferred until a typed multi-module UI is justified |
| UI style | CSS tokens / accessible components | Yes | Minimal setup | Large component framework adds weight |
| API | Node.js built-in `http` and filesystem modules (M1) | Yes | Zero dependency install; no-key startup | FastAPI/Pydantic deferred; would improve typed service structure but adds runtime setup |
| M1 store | JSON records + private local files | Yes | Avoids database service and supports isolated demo cases | SQLite preferred before multi-user or production use |
| Files | Private local case-scoped directory | Yes | Offline demonstration | Public/static web directory unsafe |
| Search | None in M1 | Yes | No policy retrieval is enabled | Add alias retrieval only after reviewed policy content exists |
| SIE | Optional provider adapter; local server or configured endpoint | OSS core; hosting may cost | M2 meaningful inference path | Hosted model API not no-key |
| Voice | Browser MediaRecorder + consented Web Speech recognition when supported | Browser dependent | Audio capture is local; browser transcription may use its provider | Unsupported transcription falls back to editable text |
| Document processing | Type/signature validation and plain-text extraction only (M1) | Yes | Explicit no-key fallback, no guessed OCR | pypdf/OCR deferred until source-linked extraction can be tested |
| Tests | Node built-in `node:test` API integration checks | Yes | No install step, exercise lifecycle and safety gates | Add browser E2E suite when runner dependency is approved |
| Deploy | Docker Compose | Yes | One-command local run | Cloud is not M1 requirement |
| CI | GitHub Actions | Hosted free limits vary | Reproducible checks | — |
| Monitoring | Structured redacted logs | Yes | Local demo adequate | External telemetry sends sensitive metadata |

## Future relational data model (SQLite; not used by M1)
```sql
CREATE TABLE claims (id TEXT PRIMARY KEY, status TEXT NOT NULL, locale TEXT NOT NULL,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, approved_at TEXT, version INTEGER NOT NULL DEFAULT 1);
CREATE INDEX claims_status_updated ON claims(status, updated_at);
CREATE TABLE documents (id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
 kind TEXT NOT NULL, original_name TEXT NOT NULL, storage_key TEXT NOT NULL UNIQUE, sha256 TEXT NOT NULL,
 mime TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes > 0), created_at TEXT NOT NULL);
CREATE INDEX documents_claim_kind ON documents(claim_id, kind);
CREATE TABLE facts (id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
 field TEXT NOT NULL, value_json TEXT, source_document_id TEXT REFERENCES documents(id), page INTEGER,
 confidence REAL, state TEXT NOT NULL, UNIQUE(claim_id, field, source_document_id, page));
CREATE INDEX facts_claim_field ON facts(claim_id, field);
CREATE TABLE policy_versions (id TEXT PRIMARY KEY, insurer TEXT NOT NULL, product TEXT NOT NULL, uin TEXT NOT NULL,
 version TEXT NOT NULL, effective_from TEXT, effective_to TEXT, source_url TEXT NOT NULL,
 sha256 TEXT NOT NULL, reviewed INTEGER NOT NULL DEFAULT 0, UNIQUE(uin, version, sha256));
CREATE TABLE findings (id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
 rule_id TEXT NOT NULL, status TEXT NOT NULL, amount_paise INTEGER, evidence_json TEXT NOT NULL,
 uncertainty TEXT, created_at TEXT NOT NULL);
CREATE INDEX findings_claim_created ON findings(claim_id, created_at);
CREATE TABLE audit_events (id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
 action TEXT NOT NULL, actor TEXT NOT NULL, idempotency_key TEXT, detail_json TEXT NOT NULL, created_at TEXT NOT NULL,
 UNIQUE(claim_id, action, idempotency_key));
```
M1 writes synthetic demo fields to per-claim JSON and documents to per-claim directories with restrictive local permissions; there is no per-case delete endpoint. Remove the Compose volume to purge all cases. Do not store real patient data. The SQL model is a future migration target. Before real use: encrypt storage, identity/authorization, retention/deletion and backup/restore plan.

## API contract
| Method | Path | Auth | Request | Response | Errors |
|---|---|---|---|---|---|
| POST | /api/claims | local demo | locale, intake text | claim/status | 422 |
| GET | /api/claims | local demo | — | items | — |
| GET | /api/claims/{id} | local-only UUID access | — | claim and attached metadata | 404 |
| POST | /api/claims/{id}/documents | local-only UUID access | JSON base64 file + type/name/kind | document | 413/415/422 |
| POST | /api/claims/{id}/process | local-only UUID access | empty JSON body | status, questions, findings | 409 |
| POST | /api/claims/{id}/approval | local demo | explicit confirmed=true | idempotent approval receipt | 409/422 |
| GET | /api/claims/{id}/package | local demo | — | approved case JSON | 409 until approved |

Errors: `{ "error": {"code": "...", "message": "...", "request_id": "..."} }`; messages are safe and non-sensitive. The local claim list returns all cases (no pagination in M1). API version starts `/api`; breaking contract increments `/api/v2`. There is no user authentication/authorization in M1; UUIDs and local-only use are demonstration measures, not production access control. Approval and export retries return the same recorded state. Other mutations are not idempotency-keyed in M1.

## Project tree
```text
claimsathi/
  server.js          built-in HTTP API, lifecycle and local file validation
  public/            HTML/CSS/JS UI and browser-only voice adapters
  test-e2e.js        Node API integration tests
  scripts/            deliverable validation scripts
  data/demo/         synthetic fixture description only
  .relay/specs/       product specification and contracts
  docker-compose.yml
  .env.example
```

## UX pattern references and screen decisions
| Screen | Pattern | Reference | Detail | Source |
|---|---|---|---|---|
| Home | One clear route into an unfinished claim | ClaimSeva | Its policyholder journey is organized by claim stage; ClaimSathi keeps the next action visible and shows synthetic case history. | https://www.d3code.health/claimseva |
| Intake | Staged reimbursement registration | HDFC ERGO | Claim registration precedes evidence upload, query response and status tracking. | https://www.hdfcergo.com/claim/register-health-insurance-claim/reimbursement |
| Documents | Required-document checklist | HDFC ERGO | Keep the insurer's document categories visible during upload and flag claimant confirmation. | https://www.hdfcergo.com/claim/register-health-insurance-claim/document-check-list |
| Review | Specialist checks forms and documents before filing | BimaHaq | Put the policy, source files, missing items and uncertainty before the approval action. | https://bimahaq.com/pricing |
| Approval/export | Form separates insured and hospital-completed parts | HDFC ERGO official claim form | Use a user-downloaded official form; verify exact hash and UIN before draft overlay; leave certifications and signatures to their owners. | https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/claim-forms/myoptima-secure---cf-58675432702.pdf |

Screen skeleton and states: (1) Home: synthetic claim list, one primary “Start by voice” action, local/hosted mode, empty/loading/error/success/offline. (2) Intake: recording controls, editable transcript, language choice, text alternative, partial/error/success/offline. (3) Case workspace: step status, upload/checklist, questions, confirmed facts, empty/uploading/partial/error/success/offline. (4) Review: findings, policy profile checks, source links, missing items and uncertainty, empty/loading/partial/error/success/offline. (5) Approval/export: package contents, explicit confirmation, PDF/JSON/evidence/submission-guide downloads, locked/unavailable/error/success/offline. Empty and error states always keep a text path; no decorative inactive control.

Keyboard: Tab/Shift-Tab focus; Enter activate; Space toggle/record; Escape close drawer; Ctrl/Cmd+Enter submit answer; arrow keys navigate transcript only. Typography system font with Noto Sans Devanagari fallback; 4/8/12/16/24/32 spacing; one teal accent for primary action; light theme M1. Accessibility: visible focus, 4.5:1 text contrast, labels and status announcements, reduced-motion support, logical order.
