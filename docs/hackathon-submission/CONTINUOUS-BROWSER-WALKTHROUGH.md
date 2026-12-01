# ClaimSathi — one-session continuous browser walkthrough

**New hackathon video:** `claimsathi-continuous-real-browser-v2.mp4` · **111.5 seconds** · H.264/AAC · 1440×810 · **single uninterrupted Chrome capture**.

This is a programmatically operated, **real Chrome user-interface session**, captured using the Chrome DevTools `Page.startScreencast` stream. The resulting video was encoded directly from that **one session**, not assembled from still images. Narration was synthesized and paced after filming; **the video stream was never cut or spliced**. It is neither a human-operated recording nor a newly executed paid hosted-SIE inference demonstration.

The [machine-readable video evidence](continuous-browser-proof.json) is deliberately explicit about these distinctions.

## What the uninterrupted video actually shows

1. A synthetic, source-hashed PNG hospital bill and its authentic **previously hosted Superlinked SIE OCR transcript**.
2. The **current** local engine parsing six OCR rows into typed JSON without anyone retyping the bill, reconciling the total to **₹28,000**.
3. Exact versioned **fictional** policy clause matches. The abbreviation `OR / PROC` matches only when a fictional policy explicitly defines its alias; it is not a probability of real insurance reimbursement.
4. Room/expense caps, fictional deductible and copay producing a **₹19,710 illustration for human review**, not a real insurer payment or eligibility decision.
5. A previously unrecognized alias, a source-hashed fictional earlier settlement, and an unverified policy version each causing the agent to **hold/ask** rather than invent coverage.
6. A switch to **Hindi**, original document/line evidence inspection, and a source-linked fictional policy explanation.
7. A real browser click acknowledging the current evidence digest. The application downloads **local synthetic JSON**. The capture checks the download and its data, while confirming it **does not file a claim, approve insurer payment, or release a new unguarded claimant/insurer message**.
8. All five **previously hosted** SIE case snapshots, across PDF/PNG/WAV/TXT and Hindi/English/Hinglish, including a policy ambiguity, matching, settlement history and ₹6,000 exact balance.

## Captured technical evidence

| Assertion | Observed |
| --- | ---: |
| Single Chrome page and continuous screencast session | Yes |
| Recorded scenes | 20 |
| Encoded video frames | 892 |
| Distinct Chrome screencast updates | 202 |
| Duration | 111.5 seconds |
| Chrome page-target HTTP(S) requests | 17 |
| Off-site HTTP(S) requests in the Chrome page target | **0** |
| Local fictional JSON download | **Verified** |
| Actual insurer submission/payment | **None** |
| New Superlinked SIE inference | **None** |
| Recipient-specific fresh SIE Guard on current new wording | **Not run; new outward wording withheld** |

An HTTP(S) request monitor was attached to the browser page target; it is **not** a system-wide network monitor. Synthetic-only mode is explicitly configured with no SIE API credentials, and the public page uses a prerecorded, hash-verified SIE OCR transcript.

The original hosted five-case evaluation still has **47/47 historical acceptance checks**, but those checks predate this browser capture. The 20 browser scenes and the 12 local scenario/language combinations **are not additional hosted-SIE calls**.

## Reproduce it on a local Mac

```bash
npm ci
npm run verify

# Harmless preflight only; does not launch Chrome or charge SIE:
npm run hackathon:video:continuous

# One real Chrome tab, local synthetic server, captured UI interactions:
npm run hackathon:video:continuous:record
```

The recording command requires macOS, Google Chrome, Node.js 22+, `ffmpeg`, `ffprobe` and built-in `say`. It starts the synthetic application on a local random port with SIE credentials removed from its environment, opens an isolated temporary Chrome profile, asserts each UI interaction, checks the real browser download, refuses any observed offsite browser requests, and records an uninterrupted browser video. Audio is generated locally with macOS speech synthesis and adjusted to fit the continuous video; no external TTS service is used. Artifacts are saved under ignored `work/hackathon-continuous-demo/`.

The generated recording may differ in exact compression checksum and timing on another machine. The recorded video for this release is pinned by SHA-256 in `continuous-browser-proof.json`.

## Claims deliberately **not** made

- This is **not fresh paid hosted SIE OCR, Guard or translation** triggered during recording. Hosted model outputs are earlier real, synthetic evaluation results.
- No insurer coverage, payout entitlement, clinical assessment or real patient approval is claimed.
- No actual WhatsApp Business integration, insurer portal, payment connector or person-to-person transmission occurs.
- "Approve" means a fictional reviewer acknowledges a **local JSON preparation export**, never that an insurer or hospital approves a medical claim.
- This is a browser session automated for repeatable judging evidence, not a manually driven human operator session. It contains no edits to the recorded video track, but narration was added after recording.
