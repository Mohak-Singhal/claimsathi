# ClaimSathi — judge-ready experience, December 2, 2026

**Scope:** synthetic-only hackathon demonstration. Team registration: owner says **completed**. Public deployment, final portal submission, insurer integration, real-patient data, independent insurance-domain approval and external usability interviews: **not completed**. This work changes presentation, guidance and evidence packaging, not the policy/financial authorization rules.

## What has actually changed

1. **A five-stage claimant journey** on `/`: Story → Documents → Check → Review → Export, with real progress based on saved claim status. The prominent action scrolls to the relevant part of the screen. Export remains locked until the original review and consent/approval rules allow it.
2. **Choice of Hindi, Hinglish or English before starting**; localized prompt hints, optional microphone consent and typed fallback. Language can be selected before claim creation without silently changing a saved claim's locale afterward.
3. **Observable, not invented agent activity**: a collapsible record distinguishes actual model runs, locally evaluated evidence, source files, safety guard holds, claimant-review events, and completed local preparation. No hidden model chain-of-thought or raw patient data is shown in this timeline; lack of inference is never labeled as AI.
4. **Actionable recovery guidance** for unclear scanned images, unavailable AI, missing policy schedule, possible duplicate settlement, unexplained settlement differences, and unsafe/unavailable output guards. Every path requires verifying original source documents; none automatically grants eligibility, payout or insurer submission.
5. **Judge landing experience** on `/hackathon-demo.html`: 60-second path, four-stage overview, interactive six-checkpoint recorded action trace, four uncertainty challenge shortcuts, full evidence inspection, and the historical SIE data disclosures.
6. **Continuous 26-scene narrated Chrome video (v5)** plus a **static standalone judge bundle** suitable for a standard HTTPS static host. The independent static bundle uses only a verified historical fictional snapshot, video, CSS and JS; it does not contain or call the backend, SIE API or private data. New 48/48 hosted acceptance and 12/12 fictional SIE OCR measurements are *documented separately* and are not misrepresented as the frozen historical 47/47 demo.

## Reproduce locally

```sh
npm run hackathon:judge:preflight
npm run browser:acceptance
npm run hackathon:judge:static:browser
npm run hackathon:video:v5:preflight

# Optional: record again on the authorized Mac using local synthetic evidence.
# Never include real patient input.
npm run hackathon:video:v5:record

# Produce a separate SHA-256 manifest and static ZIP; does NOT publish.
npm run hackathon:judge:static:package
```

New local video: `work/hackathon-review-stress-demo/claimsathi-judge-journey-continuous-v5.mp4`.
SHA-256: `ec670b2f0649fad564e675f72a16a20cfd7405472c0298c22449bb5ed2c1fa95`.

**Recorded video disclosure:** **138.75 seconds**, H.264 1440×810 + AAC audio, **26 browser scenes**, **1,110 captured frames** from one uninterrupted screencast stream, narration added after capture; historical hosted SIE OCR evidence and fresh *local* synthetic rule execution. Final SHA-256 and size independently match the recording proof, which reports two digest-bound local JSON downloads and **zero off-site requests**. No chargeable SIE inference is initiated by the recording. The original v4 recording is preserved.

**Static bundle:** `work/judge-static-https-ready-2026-12-02T09-49-11-767Z.zip` (about 6 MB). The bundle is prepared but not uploaded. See deployment notes for supported options and limitations.

## Suggested 150-second judge pitch (not actually submitted)

| Screen / time | What the judge sees | The point |
|---|---|---|
| 0–20 s | Hindi/Hinglish claimant journey, choose voice or type | Indian accessibility with consent |
| 20–50 s | OCR bill and typed evidence linked to original source | SIE extracts; source stays reviewable |
| 50–85 s | Abbreviation mapping, missing policy, duplicate hold | The agent checks and abstains, not just summarizes |
| 85–115 s | Settlement arithmetic and separate insurer/claimant guard | Distinct recipients, safe drafts, no auto-send |
| 115–140 s | Human correction and digest-bound local download | Source-preserving corrections and approval |
| 140–150 s | Historical vs fresh evaluation evidence, limitations | Honest, reproducible engineering results |

**Claim to avoid:** "100% OCR accuracy". Correct: "**12/12 exact on our held-out generated fictional bills** with hosted GLM-OCR", alongside separate real-world validation caveats.

## Six-day action order

Day 1 UX + language controls: **implemented and browser-tested**.
Day 2 visible model/rule actions and holds: **implemented and browser-tested**.
Day 3 uncertainty demos: **implemented and browser-tested** using recorded cases; not a real-world clinical benchmark.
Day 4 static deployment alternative: **local bundle ready; independent public HTTPS hosting pending user/team choice**. No SIE credentials in static bundle.
Day 5 fresh continuous demo: **captured and SHA-verified**. Three independent human user sessions are **NOT completed**; the blank test worksheet is available.
Day 6 release freeze and submission: **local preflight and technical package prepared; owner still chooses final commit, host, organizer portal and upload**.

The judge-ready static package should be reviewed for third-party licenses and rights. Keep `.env.local`, private `work/` raw inference receipts, and actual patient/source bytes out of any shared artifact. The bundle is synthetic-only and does not create actual eligibility or benefit determinations.
