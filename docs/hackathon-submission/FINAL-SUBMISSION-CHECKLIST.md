# ClaimSathi — hackathon readiness and outstanding owner tasks

**Updated:** December 2, 2026, v4 engineering release. **Track:** Agentic Businesses in India. **Scope:** fictional-data demonstration, not real-patient production.

**Owner status update (December 3, 2026):** The team reports that hackathon registration is complete. This updates the registration row below; it does not independently verify event eligibility, organizer acceptance, or final project submission. Other dated verification reports remain historical snapshots.

**Judge UX and release handoff (December 2):** The five-step claimant journey, source-backed AI activity timeline, actionable uncertainty guidance and Hindi/Hinglish onboarding have been implemented and passed actual Chrome. A new **26-scene continuous narrated video** (v5) and SHA-256-verified **standalone static judge bundle** are prepared locally, and the static-only page passed Chrome desktop and 390px tests with **zero backend requests**, **zero off-site requests** and the historic insurer draft withheld. See [judge changes](JUDGE-UX-AND-SIX-DAY-PLAN-2026-12-02.md), [static deployment handoff](DEPLOY-STATIC-JUDGE-AND-SAFETY.md) and [blank usability testing sheet](USABILITY-TEST-TEMPLATE.md). Public HTTPS upload and real three-person usability interviews are **not yet performed**.

**December 2 verification addendum:** See [readiness recheck](READINESS-RECHECK-2026-12-02.md) for local Docker/Chrome/security results, [fresh live SIE acceptance](LIVE-SIE-RECHECK-2026-12-02.md) for independently executed five-case hosted inference (**48/48 checks including separate hashed insurer guard receipts**) and [eligibility/deadlines](ELIGIBILITY-AND-DEADLINES-2026-12-02.md) for conflicting official timeline statements. The fresh hosted results are new synthetic evidence; the frozen public demo JSON/video still depicts the historical recording. Source rights, historical work reuse, public demo distribution, and final submission still require team/organizer decisions. Registration is reported complete; organizer eligibility remains unverified.

| Item | Result | Evidence or remaining action |
|---|---|---|
| Historical SIE OCR to current executable policy integration | **DONE, reproducible offline** | Six actual historically hosted OCR rows from source-hashed fictional PNG feed six invented policy clauses, exact arithmetic and human-review JSON; new paid SIE calls = zero |
| New local OCR-to-rule evidence/stress tests | **DONE** | 12 synthetic scenario/language variations, four distinct states, independently hashed fictional settlement and no outbound messages |
| Fresh authorized paid hosted SIE rerun | **DONE, 48/48 PASS on five fictional cases** | Explicit quote-first, locally rasterized GLM-OCR pathway plus live extraction, voice and Qwen safety checks; new Case 5 independently verifies distinct claimant and insurer recipient/hash/receipt IDs. Details in `LIVE-SIE-RECHECK-2026-12-02.md`. No patient records or real insurer submissions. |
| New hosted SIE OCR on held-out fictional bill images | **DONE, 12/12 exact invoices, 57/57 line/amount pairs** | 12 new live GLM-OCR calls with original source hash verification and 12 provider debit receipts (25 credits each); generated fictional images, not independently sourced hospital bills. Reference labels withheld during inference; human confirmation still required. |
| SIE actually used | **Done, historical recorded demo** | Recorded model calls and Qwen guard timestamps in `work/hackathon-final-evidence/run-2026-11-30T18-02-49-352Z/` |
| ≥3 formats and ≥2 languages | **Done** | 4 formats: PDF, PNG, TXT, WAV; Hindi, English and Hinglish |
| Typed structured JSON | **Done** | Five source-linked typed records, integer paise and date references |
| Messy reference and confidence interpretation | **Done** | Case 2 RMO VIS CHG → exact catalogue alias; no calibrated probability claimed |
| Clarification instead of guessing | **Done** | Case 3 missing policy version/schedule |
| Rule/history hold | **Done** | Case 4 possible duplicate settlement |
| Guarded claimant messages | **Done in historical five cases** | Five recorded safe Qwen3Guard claimant-message verdicts |
| Outgoing-message guard engineering and fresh five-case validation | **Hardened; synthetic live checks PASS** | New live five-case run 48/48, and separate new Qwen safe/unsafe tests 6/6 across English/Hindi/Hinglish. Insurer and claimant drafts have distinct model receipts and exact hashes. Exhaustive independent every-route and real-patient release assurance are still open. |
| Historical insurer query draft | **Withheld** | Original Case 5 lacks separate insurer-recipient guard receipt; suppressed from shareable preview |
| Human approval / no payment | **Done in demo** | Preparation/export requires approval; no insurer submission or payment exists |
| Source-hashed synthetic evidence | **Done, offline verified** | Run `node scripts/prepare-hackathon-submission.js` |
| Closest real competitor | **Done** | ClaimBuddy official website and scoped evidence-based comparison in `CLAIMSATHI-SUBMISSION.md` |
| Polished browser walkthrough | **Available on a clean checkout** | `http://localhost:3000/hackathon-demo.html` works with the versioned, fictional public evidence snapshot; individual five-case URL deep-links are supported |
| Registration and eligibility | **Registration reported complete by team; eligibility unverified** | Confirm team/track and reuse eligibility with the organizer |
| Final organizer deadline reconciliation | **Organizer/user required — unresolved** | Event page says registration closes December 5 and build runs December 5–11; the previously supplied detailed problem Google Doc specified submission December 7. Confirm the actual upload cutoff with the organizer. |
| v5 actual offline image OCR evaluation | **DONE, generated fictional images only** | Apple Vision read 12 new held-out PNG images: 11/12 exact invoices, 51/57 line/amount pairs; the failed amount mismatch is held, not silently repaired. These are NOT independently acquired real hospital bills or hosted SIE inference. |
| v5 licensed external language OCR sample | **DONE, nonmedical only** | 20 independently labeled CC BY 4.0 IndicDLP English/Hindi generic text crops; local Tesseract CER 4.83%, WER 14.98%; not medical bills. |
| v5 exact-versioned fictional policy evidence | **DONE, authored fixture only** | 15/15 authored expected statuses, 0 invalid page offsets or cross-version leakage, explicit contradictory home-oxygen hold; NOT legal insurer validation. |
| Real hospital photo benchmark with external expert labels | **NOT done** | Needs permissioned/deidentified documents and independent annotation, with appropriate patient privacy controls. |
| Real browser reviewer and synthetic intake stress | **DONE, synthetic local test** | 7 verified Chrome interactions, digest-confirmed corrected JSON, unsafe amount correction held, 16/16 authored OCR-text challenges; no paid provider calls |
| Explicit grouped category cap & unknown unit handling | **DONE for fictional policy engine** | Unverified OCR room-night counts held; grouped caps execute only with explicit source-order allocation rule |
| Continuous v4 judging walkthrough | **DONE, GitHub release v4** | 26 real Chrome scenes, 140.5s uncut video, two verified local JSON downloads, exact source hashes and no off-site page requests observed |
| One-session browser walkthrough | **DONE; GitHub release v3** | A continuous 111.5-second programmatically operated real Chrome session demonstrates 20 UI scenes, holds, source citations and a downloaded synthetic review package. No video splices or new paid SIE inference; see `continuous-browser-proof.json`. |
| Older screenshot narration | **DONE; GitHub release v2** | The 118-second screenshot-based historical hosted-SIE replay remains available as a fallback. |
| Video submitted to organizer | **NOT done** | Continuous v4 video is publicly accessible in the GitHub release, not in the organizer portal. Review it and submit the official video URL through the organizer's final form. |
| Public repository URL | **DONE — sanitized, separate-history snapshot** | https://github.com/Mohak-Singhal/claimsathi. Public CI passed; local original 279+ dirty changes/history remain private and were not pushed. |
| Actual submission | **NOT done** | Form/email/event-platform action required after final instructions |

## Minimal offline reproducibility

```sh
node scripts/prepare-hackathon-submission.js
node --test test-hackathon-outgoing-coverage.js test-outgoing-message-guard.js
npm run verify
npm run browser:acceptance
npm run compose:check
# only if Docker engine is operational:
npm run docker:smoke
```

The historical five-case demonstration now loads from the bundled and verified `public/hackathon-recorded-evidence.json` on a clean checkout, even though the ignored original hosted evidence folder is not included. `npm run hackathon:package` automatically distinguishes the two situations: full original-run verification when private evidence exists, or pinned snapshot + fictional-fixture verification when it does not. Use the original evidence on an authorized demo machine for deeper audit. Do not commit private corpora, `.env.local` or production secrets.

## Launch and rules

- Organizer event: https://www.geekroom.co.in/event/infer-a-thon
- Luma: https://luma.com/f7ef30j2
- Public source: https://github.com/Mohak-Singhal/claimsathi (a carefully curated **new-history public synthetic snapshot**, not a push of the private original branch). Original local branch remains `claimsathi/insurance-intelligence`.
- Final problem statement Google Doc says **December 7, 2026 is the submission deadline**; the shortlist follows, mentoring is December 12 and final judging is December 20. Registration and upload fields must still be checked in the organizer's portal.
- The application is a **claim-preparation assistant**, not a TPA/insurer and not approved for real patient documents.
- Historic 1,000 SIE credits apply only to a separate **conditional two-excerpt private OCR pilot**; no hackathon rerun should spend them.
