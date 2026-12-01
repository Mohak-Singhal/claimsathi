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
| Full `npm run verify`, before the final public-snapshot and video polish | **PASS: 609/609 tests**, deliverables PASS, 229 insurance-intelligence assertions across 38 scenarios |
| Final focused outgoing guard + source hash + clean checkout + live negative-route tests | **PASS: 32/32 tests** after the public snapshot modifications |
| `npm run security:verify` | **PASS: 59/59 tests** on final application source |
| Actual Chrome `npm run browser:acceptance` | **PASS**: five-case guided demo, Hindi/Hinglish, consent, human approval, four local file downloads, reload/lock and incompleteness checks |
| `npm run compose:check` | **PASS** |
| Final touched JS syntax, eslint and Git whitespace diff checks | **PASS** (two existing nonblocking `server.js` eslint warnings for unused symbols) |
| Historical hosted run rerun with paid SIE after latest guard changes | **NOT PERFORMED**; no new budget authorized |
| WhatsApp Business/PSTN, insurer API, bank transfer and real patient production | **NOT IMPLEMENTED/AUTHORIZED**; not required for mocked/synthetic demo |

The initial 609-test run completed before a final few static-snapshot and capture-script improvements. Those final changes have been covered by focused, mocked HTTP, browser, source-integrity and security checks; **a second 609-test whole-suite run on the absolutely final source was not claimed**.

## Generated presentation artifact

- Screenshot-based five-case video with offline macOS narration, **75.668 seconds**, H.264 1280×720 with AAC audio. This is not an uncut live hosted inference recording.
- Video path: `work/hackathon-submission-final-20261201/claimsathi-five-case-synthetic-walkthrough.mp4`
- Video SHA256: `7d2420cdedf37595390bb73c0e49583e910eadd932446377cc87d725d77af019`
- Capture script: `scripts/capture-hackathon-video.sh`; repeat with `npm run hackathon:video` on a configured macOS machine (Chrome + local `say` + FFmpeg). The synthetic app process runs without SIE keys and never sends patient data.
- Submission packet: `work/hackathon-submission-final-20261201/claimsathi-hackathon-application-packet.zip`. Contains project description, companion/competitor comparison, narration outline, submission checklist, verified synthetic JSON and narrated MP4. Validated by ZIP integrity check.
- Key/secret scan over the relevant published app UI, evidence and submission docs: **no existing SIE API key appears**; the original private `.env.local`, `work/production-sie-secrets`, and private medical-corpus work directories are Git-ignored.

## Outstanding actions outside engineering

1. **Register** for Infer-a-Thon before the **December 5, 2026** registration close stated by the [organizer](https://www.geekroom.co.in/event/infer-a-thon). Official problem statements go live December 5; check the actual Track 1 brief and whether pre-existing work is eligible.
2. Confirm team eligibility, allowed source licenses and required form fields and demo duration.
3. **Review the public repository** before committing/pushing. Existing working tree contains unrelated changes; do not blindly `git add .` or publish hidden source scans, API secrets, or private hospital bills. Link only the audited public GitHub commit.
4. Watch the generated 76-second video before submitting; if an uncut live interaction demo is required, record that instead.
5. Submit the GitHub link, demo video, project description and any required file references through the official submission route. **No registration, Git push, video upload or formal submission has been performed here.**

**Bottom line:** Hackathon technical package complete for local review and submission preparation; actual event enrollment/public release remains for the accountable team. The previous conditional 1,000-credit real-bill OCR pilot was not used.
