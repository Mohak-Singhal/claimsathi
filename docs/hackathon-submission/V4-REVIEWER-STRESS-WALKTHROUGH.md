# ClaimSathi v4 — continuous reviewer-and-unseen-input walkthrough

**New v4 release demo:** `claimsathi-review-stress-continuous-v4.mp4` · **140.5 seconds** · H.264/AAC · 1440 × 810. It is one programmatically operated real Chrome session, captured from a single `Page.startScreencast` stream. It is **not** a screenshot slideshow, and the video track was not spliced. Locally synthesized speech was added afterward at adjusted playback speed; no spoken content was trimmed.

[Machine-readable recording proof](continuous-review-stress-proof.json), including the video SHA-256 and interaction timestamps.

## What the 26 UI scenes show

The recording starts with the original source-hashed fictional PNG that was processed by **hosted Superlinked SIE in a prior synthetic run**. Current deterministic code parses that authentic previous OCR transcript into six invoice charges totalling ₹28,000 and applies an invented, exact-version policy to derive an illustrative-only ₹19,710 figure. The model provenance and fictional policy wording are visible, including strict ambiguity/duplicate/policy-version holds.

**New reviewer workflow:** A human explicitly attests an uncertain `OR / PROC` category under an invented policy clause, the engine recomputes financial rules with a new review digest, and a second explicit human click downloads a *local-only* corrected synthetic JSON. The unchanged original hosted SIE OCR and source image hashes remain part of the review audit. A proposed OCR amount correction, without independent source evidence, causes a **hold** rather than silent financial adjustment.

**New OCR-text stress workflow:** Newly authored fictional OCR transcripts exercise three table layouts and Devanagari digits. The browser shows a valid Hindi-numbered invoice and then holds a malicious HTML row rather than attempting to interpret it. The full **16/16** authored expected-case outcome set is published at [unseen-synthetic-ocr-stress.json](unseen-synthetic-ocr-stress.json). **This measures local parsing and safety, not new hosted-SIE OCR accuracy**.

The video concludes with the original five historically hosted SIE cases across four formats and three language modes (47/47 historical checks), including the insurer-directed draft that remains withheld without a separate Guard receipt.

## Actual recorded integrity facts

| Verification | Result |
| --- | --- |
| Continuous browser recording | 1 tab, 1 Chrome DevTools screencast |
| Verified UI steps | **26** |
| Video duration | **140.5 seconds** |
| Captured encoded frame samples | **1,124** |
| Distinct Chrome screencast source updates | **251** |
| Local original synthetic JSON download | **Verified** |
| Local reviewer-corrected synthetic JSON download | **Verified** |
| Observed off-site Chrome page HTTP requests | **0** |
| New hosted Superlinked SIE inference calls | **0** |
| External insurer submission or money movement | **None** |
| New outbound claimant/insurer messages | **None** |

The HTTP monitoring covers the Chrome page-target requests in this isolated test, **not** all system-wide networking. The synthetic local app is started without SIE credentials, the historical original OCR is hash-pinned, and the human-corrected fictional package is revalidated before local download.

## How to reproduce without spending SIE credits

```sh
npm ci
npm run verify
npm run hackathon:browser:review

# Dry run, no Chrome or inference:
npm run hackathon:video:v4:preflight

# On a Mac with Chrome, ffmpeg and say:
npm run hackathon:video:v4:record
```

The `hackathon:video:v4:record` script runs 26 scripted interactions against an isolated random-port synthetic server, monitors outgoing Chrome page requests and asserts both actual local JSON downloads. It then encodes an uninterrupted screen video and attaches locally generated narration. No real patient records should be introduced, and an approved SIE credit budget is **not** implied by running the recording.

## Scope

This is not a real insurance adjudication service. It does not validate actual hospital clinical care, actual insurer exclusions, cashless/TPA approval, WhatsApp Business functionality, or the independent accuracy of hosted SIE on new photographs. Human category attestation is not a model prediction or medical-policy proof. A true new hosted SIE-to-new-Guard end-to-end run remains separately budget-gated and has **not** been performed.

This video supplements, rather than alters or deletes, the [v3 continuous source-to-policy demonstration](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v3).
