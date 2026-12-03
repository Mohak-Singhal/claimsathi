# ClaimSathi — final technical verification handoff (hackathon only)

**December 1, 2026 · Track 1: Agentic Businesses in India**
**Status:** Synthetic hackathon app/evidence/submission packet prepared. **Not registered or submitted.**
**Real medical-record production status:** Still blocked, outside the hackathon scope.

## Frozen hosted Superlinked SIE evidence

- Previously executed hosted five-case run on November 30, 2026: `run-2026-11-30T18-02-49-352Z`.
- Original historical report: 47/47 recorded acceptance checks (9+11+9+9+9).
- Formats: PDF, PNG, TXT and WAV; languages/modes: English, Hindi and Hinglish.
- 15 fictional source file hashes independently rechecked against tracked `data/evals/m2` fixture bytes.
- Historical claimant-facing messages all have recorded safe `Qwen/Qwen3Guard-Gen-4B` verdicts.
- One historical insurer-directed query from Case 5 **did not** have its own recipient-specific guard receipt and is **withheld** in the shareable preview. The new route explicitly guards claimant and insurer drafts separately.
- Public bundle SHA256: `ec7bc85be13777de2b4f69822e9b2cb309d3928a15435a87af5da23def061f47`, same for `public/hackathon-recorded-evidence.json` and `docs/hackathon-submission/verified-recorded-demo-sample.json`.
- A clean checkout loads the public snapshot in the actual `/hackathon-demo.html` UI without external inference. The offline verifier distinguishes original-hosted-record verification from a **pinned snapshot/fictional fixture-only** check when original ignored data is missing.

## Safety and software checks

| Check | Observed outcome |
|---|---|
| Full `npm run verify`, including executable fictional policy | **PASS: 643/643 tests**, deliverables PASS, 229 insurance-intelligence assertions across 38 scenarios |
| Final focused outgoing guard + source hash + clean checkout + live negative-route tests | **PASS: 32/32 tests** after the public snapshot modifications |
| `npm run security:verify` | **PASS: 59/59 tests** on final application source |
| Actual Chrome `npm run browser:acceptance` | **PASS**: five-case guided demo, Hindi/Hinglish, consent, human approval, four local file downloads, reload/lock and incompleteness checks |
| `npm run compose:check` | **PASS** |
| Final touched JS syntax, eslint and Git whitespace diff checks | **PASS** (two existing nonblocking `server.js` eslint warnings for unused symbols) |
| Historical hosted run rerun with paid SIE after latest guard changes | **NOT PERFORMED**; no new budget authorized |
| WhatsApp Business/PSTN, insurer API, bank transfer and real patient production | **NOT IMPLEMENTED/AUTHORIZED**; not required for mocked/synthetic demo |

The full original source verification completed after the historic SIE OCR-to-fictional-policy bridge tests were added: **643/643 automated tests passed**, including the 19 new bridge and operator-gate tests, followed by 229 insurance-intelligence assertions across 38 registered scenarios. The separate curated public release verifies 136/136 tests, the historical five-case evidence and 12 local scenario/language combinations. None of these constitute a fresh billable hosted-SIE inference or production medical authorization.

## Generated presentation artifact

- Screenshot-based five-case video with offline macOS narration, **118.228 seconds**, H.264 1280×720 with AAC audio. This is not an uncut live hosted inference recording.
- Video path: `work/hackathon-submission-final-20261201/claimsathi-five-case-synthetic-walkthrough.mp4`
- Video SHA256: `42dc63cc3f1f480263f820382aacf1ceba5009171eb27975e5d6d7847e25e585`
- Capture script: `scripts/capture-hackathon-video.sh`; repeat with `npm run hackathon:video` on a configured macOS machine (Chrome + local `say` + FFmpeg). The synthetic app process runs without SIE keys and never sends patient data.
- Submission packet: `work/hackathon-submission-final-20261201/claimsathi-hackathon-application-packet.zip`. Contains project description, companion/competitor comparison, narration outline, submission checklist, verified synthetic JSON and narrated MP4. Validated by ZIP integrity check.
- Key/secret scan over the relevant published app UI, evidence and submission docs: **no existing SIE API key appears**; the original private `.env.local`, `work/production-sie-secrets`, and private medical-corpus work directories are Git-ignored.

## Outstanding actions outside engineering

1. **Register** for Infer-a-Thon and verify team/reuse eligibility with the organizer. The final Google Doc specifies **December 7, 2026** as the project submission deadline.
2. Confirm team eligibility, allowed source licenses and required form fields and demo duration.
3. **Public GitHub published and verified:** https://github.com/Mohak-Singhal/claimsathi. Sanitized snapshot is separate from the private local Git history.
4. Watch the generated 118-second video before submitting; if an uncut live interaction demo is required, record that instead.
5. Submit the GitHub link, demo video, project description and any required file references through the official submission route. **Public Git push completed. Organizer registration, video submission and formal event submission are still NOT done.**

**Bottom line:** Hackathon technical package complete for local review and submission preparation; actual event enrollment/public release remains for the accountable team. The previous conditional 1,000-credit real-bill OCR pilot was not used.

## Continuous browser recording improvement (December 2, 2026)

- **One uninterrupted real Chrome browser session** filmed with a single Page.startScreencast source, 111.5 seconds, 892 frame samples and 202 distinct source updates. Narration was added after capture with the video stream unchanged.
- **20 automated UI scenes verified**: actual source image, historical hosted SIE OCR transcript, currently executed fictional policy clauses, unknown-alias/policy/duplicate holds, Hindi review, local human-acknowledged JSON export and all five previously hosted SIE acceptance cases.
- The capture monitored 17 HTTP(S) page requests: **0 off-site host requests observed**. The downloaded source-linked fictional JSON was re-read and verified, with no money or insurer action.
- [Evidence and integrity digest](continuous-browser-proof.json) · [Method and limitations](CONTINUOUS-BROWSER-WALKTHROUGH.md). This is **not new paid hosted SIE inference**.
- Curated public checkout verification with four additional continuous-browser tests: **136/136 passing**, plus 47/47 frozen historical SIE acceptance and 12 locally executed policy/language scenarios. The private upstream baseline previously passed **643/643** tests before these four new media-script tests were added.

## December 2 — human corrections, 16 synthetic OCR-text challenges and v4 video

- **Original private engineering suite: 675/675 tests**, 0 failures, plus **229 insurance-intelligence assertions across 38 scenarios**; lint and deliverable checks passed.
- **Sanitized public checkout: 168/168 tests**, 0 failures, 47/47 frozen historical SIE checks and 16/16 expected synthetic OCR-text challenge outcomes (4 valid illustrations, 12 deliberate holds).
- New reviewer workflow: human-attested category edits create source-preserving revisions and fresh approval hashes; unsupported amount changes remain held. No new SIE model or guard calls.
- Real Chrome reviewer/stress acceptance: 7 actions, synthetic corrected JSON downloaded, 0 observed off-site Chrome page requests.
- v4 [continuous browser capture proof](continuous-review-stress-proof.json): **26 scenes**, **140.5 seconds**, **1,124 frame samples**, **251 distinct Chrome updates**, original and corrected local JSON exports verified, no video splices, narration added afterward, **0 new paid hosted SIE calls**.
- New fake input cases are authored offline. Their perfect 16/16 expectation coverage is **NOT** model OCR accuracy, unseen independent hospital-bill validation, or medical insurance eligibility precision.

## December 2 — v5 prospective actual-image OCR and public-language baseline

- **Actual offline Apple Vision on new images:** 16 newly generated fictional PNG hospital bills, 4 development and 12 held-out. The first held-out pass produced **11/12 fully exact invoices**, **51/57 exact description/amount pairs**, **1 held total-reconciliation failure** due to OCR `LAB TESTS 1518 .00`; 0 automatic claim or payment exports. The image files and frozen OCR transcripts are SHA-256 pinned. Not real patient bills or hosted SIE inference.
- **Independent public-language baseline:** 20 published, independently transcribed IndicDLP English/Hindi text crops under CC BY 4.0, local Tesseract. **238/4,924 character errors (CER 4.83%)** and **132/881 word errors (WER 14.98%)**; **3/20 exact**. These are generic document text blocks, not hospital bills or SIE model accuracy. No source images or raw transcriptions rehosted.
- **Versioned fictional policy wording:** 2 invented editions, **15/15 authored expected review outcomes**, 100% authored relevant-page recall@5 on a small set, **0** invalid source offsets, **0** wrong-edition leaks, **1** intentional contradiction held. No real legal coverage decision.
- **Clean public checkout verification:** **194/194 tests passed**, plus frozen historic SIE acceptance 47/47, v4 local synthetic OCR-text 16/16, and `npm run eval:prospective:verify`. Mac Chrome acceptance **6/6 interactions**, no observed off-site page requests, no paid provider calls.
- The **original private suite is checked separately** and must not be represented as a clean Git checkout. All measured datasets and blind/external source limitations are in [the v5 evaluation note](PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md).

## Final private v5 regression signoff (December 2, 2026)

- The complete original working-tree project passed **705/705 tests**, 0 failures, plus **229** insurance-intelligence assertions, lint, deliverables, the authored synthetic stress checks and all four pinned v5 prospective verification stages.
- Separately, `npm run security:verify` passed **59/59** tests and `npm run compose:check` passed.
- The independently curated **public** repository passed **194/194 tests**, is clean at commit `9ca0689`, and GitHub Actions passed; it is *not* a copy of all uncommitted private project files.
- The official organizer registration/project submission and fresh paid Superlinked SIE inference with new recipient-specific guard receipts are still **not done**.
