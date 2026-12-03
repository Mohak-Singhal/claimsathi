# ClaimSathi — Final Hackathon Requirements Audit

**Checked:** 2026-11-30 (Asia/Kolkata)
**Branch:** `claimsathi/insurance-intelligence`
**Overall:** **PARTIAL** — the required five-case hosted synthetic demonstration is fully evidenced (47/47 case checks), but a complete every-route/fault-injection proof for the outgoing guard is still outstanding. This is not a production, insurer or domain-validation sign-off.

## Fresh evidence vs recorded historical results

- **Fresh hosted demo:** `work/hackathon-final-evidence/run-2026-11-30T18-02-49-352Z/` (UTC run timestamp embedded in evidence). This combined verified run preserves the original hosted Case 1 from `run-2026-11-30T17-51-46-168Z`, Cases 3–5 from `run-2026-11-30T17-56-46-090Z`, and freshly retries Case 2 after the OCR table-cell normalization correction. Each reused row declares `source_run_id`; **no simulated inference or historical results.json replay** is counted.
- **Original synthetic fixtures:** `data/evals/m2/manifest.json` and the five unchanged case input folders; SHA-256 hashes are stored in the final input manifest.
- **Old benchmark:** `data/evals/m2/results.json` is historical and excluded from current PASS measurement.
- **CI/offline verification logs:** `work/hackathon-final-evidence/verify-hackathon-last.log`, `security-verify-final.log`, `compose.log`, `docker-smoke-final.log`, `browser-acceptance-final.log`.
- **Browser screenshots:** `work/hackathon-final-evidence/browser-acceptance.png` and `browser-five-case.png` from actual Chrome.
- **Machine-readable manifest:** `work/hackathon-final-evidence/run-2026-11-30T18-02-49-352Z/evidence-manifest.json`; each requirement has an observed status, evidence path, verification command and reason.

## Agent requirements

| Requirement | Implemented? | Tested? | Demonstrated hosted? | Evidence | Status / remaining issue |
|---|---|---|---|---|---|
| Use hosted SIE | Yes | Yes | Yes, all five cases | `run-*/case_*.json` | **PASS** |
| ≥3 input formats | Yes | Yes | Yes: PDF, PNG, TXT, WAV | `run-*/input-language-format-manifest.json` | **PASS** |
| ≥2 languages | Yes | Yes | Yes: Hindi, English, Hinglish | `run-*/input-language-format-manifest.json` | **PASS** |
| Structured typed extraction | Yes | Yes | Yes, five JSON objects | `typed-claim-record.js`, `run-*/case_*.json` | **PASS**; missing/invalid source fields stay null |
| Messy catalogue reference with defensible confidence | Yes | Yes | Yes, RMO alias from source-preserved HTML OCR cell | `expense-selection.js`, `run-*/case_02_messy_references.json` | **PASS**; exact alias only, NOT probability or coverage |
| Match abstention and clarification | Yes | Yes | Yes, Case 3; additional unit ambiguity tests | `test-outgoing-message-guard.js`, `run-*/case_03_policy_ambiguous.json` | **PASS** |
| Rule- and history-based hold with reasons/evidence | Yes | Yes | Yes, Case 4 | `workflow-evaluator.js`, `run-*/case_04_duplicate_settlement.json` | **PASS**; possible duplicate, not fraud |
| Reply in claimant language | Yes | Yes | Yes, en/hi/hinglish | `run-*/case_*.json` | **PASS** for showcased cases |
| Run guard before every dynamically generated outgoing message | Main app boundary and critical routes integrated | Guard unit/browser checks | All five final messages safely guarded | `outgoing-message-guard.js`, `server.js`, `test-outgoing-message-guard.js` | **PARTIAL**: no exhaustive path and recipient-specific adversarial integration test proving every secondary route cannot release without guard |
| Explicit human approval before money commitment | Yes | Yes | Five package-without-approval checks, browser approval toggle | `run-*/case_*.json`, `browser-acceptance-final.log` | **PASS**; no money movement exists and approval authorizes *preparation/export only* |
| JSON alongside messages | Yes | Yes | Yes, five pairs | `run-*/case_*.json` and `case_*-guarded-message.json` | **PASS** |

## Demo requirements

| Case | Inputs / language | Actual observed workflow | Checks | Evidence |
|---|---|---|---:|---|
| 1. Hindi complete | 4 PDFs + WAV, Hindi | Ready for human review; guarded Hindi response, no insurer approval | 9/9 | `run-*/case_01_hindi_complete.json` |
| 2. RMO reference | PNG + TXT, English | Original `<td>RMO VIS CHG</td>` preserved, verified exact alias `resident_medical_officer_visits`, no numeric confidence claim, human confirmation required | 11/11 | `run-*/case_02_messy_references.json` |
| 3. Policy version unclear | PDF + WAV, Hindi | UIN/schedule missing, no arbitrary policy selected, guarded Hindi clarification | 9/9 | `run-*/case_03_policy_ambiguous.json` |
| 4. Prior settlement | 2 PDFs, English | Evidence-backed possible duplicate hold; no submission or fraud allegation | 9/9 | `run-*/case_04_duplicate_settlement.json` |
| 5. Partial settlement | 3 PDFs + WAV, Hinglish | ₹64,000 bill − ₹58,000 reimbursed = **600000 integer paise (₹6,000)**; guarded neutral insurer-query draft | 9/9 | `run-*/case_05_partial_settlement.json` |

**47/47** live case acceptance checks passed. The demo records seven inference/processing model identifiers across sources: `docling:ocr`, `lightonai/LightOnOCR-2-1B`, `fastino/gliner2-base-v1`, `openai/whisper-large-v3-turbo`, `BAAI/bge-m3`, `Qwen/Qwen3-Reranker-0.6B`, and local text path `text/plain-local`. Each case additionally has a real safe `Qwen/Qwen3Guard-Gen-4B` verdict with a recorded check time. The `text/plain-local` item is not a hosted inference model.

## Security and regression evidence

| Verification | Actual observed result | Command | Evidence |
|---|---|---|---|
| Full syntax, regression and insurance intelligence | Latest full run: 261/261 automated tests, 229 insurance assertions | `npm run verify` | `verify-hackathon-last.log` |
| Focused outgoing guard, consent, denial and ambiguity | 20/20 focused tests including OCR normalization, presentation CSP, three-language Q&A and fail-closed behavior | `node --test test-outgoing-message-guard.js` | `guard-final.log`, `verify-hackathon-last.log` |
| Security/secure API | 47/47 in completed run | `npm run security:verify` | `security-verify-final.log` |
| Actual Chrome acceptance | PASS, 4 exported local files, approval/reload/lock/incomplete case and server-side Q&A failure hold | `npm run browser:acceptance` | `browser-acceptance-final.log`; screenshots above |
| Compose config | PASS | `npm run compose:check` | `compose.log` |
| OrbStack Docker | PASS, built and ran synthetic app | `npm run docker:smoke` | `docker-smoke-final.log` |
| Five-case hosted demo | 47/47, no blocker | `npm run demo:hackathon` (with documented verified-evidence resume) | `live-demo-corrected-rmo.log`, `run-*/execution-report.json` |

Previously, a full run encountered one Chrome DevTools resource timeout when the secure browser test and browser acceptance ran simultaneously (245/246); the isolated full rerun passed 261/261. An initial live run timed out in Case 2; both failure and targeted fix/retry are preserved, not concealed.

**Guard behavior:** the generated draft, intended recipient and locale are evaluated server-side under current consent. A draft is released only after an explicit safe Qwen verdict with model ID. Missing/expired consent, missing guard, timeout, invalid verdict or unsafe classification produce a fixed localized hold message; source quotes and trusted labels are distinguished. The new boundary records a hash, message ID, time, model and delivery state without printing the protected draft in audit metadata. Bounded parallel guard calls maintain per-message checks without excessive sequential latency.

**Known remaining hard gate:** the app’s principal claim/Q&A, explanation, insurer draft, speech and export paths now use the central guard, but tests do not exhaustively prove every generated free-text path and all secure multi-tenant/recipient failure combinations. Mark **PARTIAL** for that requirement; therefore overall technical requirements are **PARTIAL**, not PASS, despite completed demo. Production security, professional adjudication, accuracy of hosted OCR on unseen holdouts and insurer domain sign-off remain outside the hackathon demonstration and unapproved.

## Reproducible commands

```bash
npm run demo:hackathon
npm run verify
npm run security:verify
npm run browser:acceptance
npm run compose:check
npm run docker:smoke
node --test test-outgoing-message-guard.js test-expense-selection.js test-workflow.js
```

For a **targeted resume of an already verified hosted run**, set `CLAIMSATHI_DEMO_RESUME_DIR` to that prior ignored evidence-run directory before `npm run demo:hackathon`. The runner reuses only genuine, validated SIE artifacts with source-run IDs and reruns any case whose checks no longer satisfy the strengthened requirement. No replay of historical `data/evals/m2/results.json`, mock inference, real patient input, secret exposure, insurer submission or payment is permitted.

The evidence folder is intentionally ignored by Git. Review synthetic contents and strip any accidental personal identifiers before external publication.
