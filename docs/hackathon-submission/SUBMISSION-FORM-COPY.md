# ClaimSathi — paste-ready Infer-a-Thon entry

This file is a **submission draft**. It has not been sent to the organizer. Fill team/participant and any required form-specific fields yourself. All facts below apply to the **synthetic public hackathon release**, not to real insurer approval or paid production deployment.

## Project name

ClaimSathi

## Track

Track 1 — Agentic Businesses in India

## One-line pitch

A multilingual SIE-powered claim-preparation agent that turns photographed hospital bills, voice messages, PDFs and text into source-linked structured JSON, safely reasoned review decisions and claimant-language updates without retyping.

## The problem

In India, families assembling health-insurance reimbursement claims face inconsistent hospital invoices, missing policy schedules, Hindi/Hinglish voice requests, and prior settlement records. Manual re-entry is slow and error-prone. ClaimSathi prepares the transaction for a person to approve, explicitly holds ambiguous evidence and does not invent insurer coverage.

## What we built (long description, ~180 words)

ClaimSathi accepts four real-world input formats—PDF, photographed bills (PNG), audio (WAV), and text—in Hindi, English and Hinglish. Recorded real hosted Superlinked Inference Engine (SIE) calls perform document OCR, speech transcription, structured extraction, semantic matching and guard checks. The agent then composes typed, source-hashed records, matches invoice terms against an expense catalogue, checks history for duplicate reimbursement and asks for clarification when policy identity is missing.

The public demonstration contains five previously hosted synthetic cases with 47/47 recorded acceptance checks, including a correct messy reference match, a missing-policy abstention, a history-based hold and a multilingual partial-settlement explanation. The historical insurer-directed draft without a separate recipient-specific guard receipt is withheld.

A new, locally executing fictional-policy engine demonstrates source-linked line-item clauses, room caps, category limits, exclusions, deductibles and copay. It calculates a clearly fictional ₹16,740 illustration from ₹24,600 billed and holds unsupported cases. **This local computation does not call SIE or determine a real insurer payout**. All financial commitments require human approval.

On a frozen 42-example synthetic held-out set, hosted SIE reranking correctly matched 37/42 versus 25/42 using a lexical baseline (28.6 percentage-point lift), with all five failures disclosed. The curated public repository passes 194/194 tests; the complete local engineering suite passed 705/705 tests and 229 additional insurance-intelligence assertions.

## New connected technical evidence

The updated public demo consumes the **exact source-hashed OCR transcript of a genuine previously hosted SIE synthetic PNG bill**, re-parses six charge lines totalling ₹28,000, then runs six fictional policy clauses, a ₹1,000 deductible and a 10% copay to generate **₹19,710 illustrative for human review**, with the original image and line-level clause citations shown side by side. It refuses missing aliases, policy identity and possible duplicates. The approval button is an explicit digest-confirmed **local synthetic JSON export**—not an insurer decision, submission or money movement. The current bridge has **12 offline scenario/language variations**; this is not 12 new hosted model calls. New claimant wording remains unsent without its own SIE Guard.

## New: human correction and previously untested fictional OCR text

The current prototype now allows a human to attest the `OR / PROC` fictional category under a specific, exact-version invented policy clause. The original hosted SIE OCR remains immutable, the revision has a SHA-256 digest, and a separate human confirmation downloads a reviewed **local JSON only**. Unsupported amount edits remain held. An authored 16-case offline OCR-text suite tests Indian/Hindi numerals, three bill layouts and malformed totals/rows with **16/16 expected outcomes**, including 12 deliberate holds. This does **not** measure the accuracy of a new hosted SIE OCR model. The v4 26-scene continuous Chrome recording demonstrates both changes, **not a new paid SIE run**.

## v5: actual image OCR and newly authored source-versioned policy evidence

A new first-pass offline Apple Vision evaluation read **12 held-out fictional hospital-bill PNG images**: **11/12 invoices were exact** and **51/57 item/amount pairs matched**. One actual OCR error (`1518 .00`) caused a financial reconciliation **hold**, not an unverified submission. This is generated-image testing with local Apple Vision, **not newly hosted SIE inference or real hospital-bill accuracy**. Separately, 20 public, independently transcribed IndicDLP English/Hindi text crops (CC BY 4.0) were measured with local Tesseract at **4.83% CER / 14.98% WER**; these are **not medical bills**. Two newly authored fictional policy editions and 15 evidence queries returned **15/15 expected review/gap/conflict outcomes**, verified all source citations, leaked zero wrong-edition passages, and held a deliberately contradictory home-oxygen section. No real policy/coverage decision was attempted.

## Previous v3: an uninterrupted browser recording

The 111.5-second recorded demonstration is a **single continuous real Chrome session**, not screenshot slides. It verifies and visibly follows 20 UI interactions, including **Hindi review, all three hold reasons and a successful digest-checked local synthetic JSON download**, plus all five recorded hosted-SIE acceptance cases. It captured 892 video frames and observed no offsite browser-page requests. **No new hosted SIE inference occurred**; the previous SIE transcript is replayed and locally reprocessed for the fictional policy. Narration was added after filming without cutting the browser video.

## What makes the SIE integration meaningful?

The hosted SIE evidence uses audio transcription, OCR, typed extraction, embeddings/reranking and message guard, not a single embeddings-only call. SIE reranking improves observed catalogue-matching top-one results on a fixed synthetic benchmark. Deterministic, auditable code separately controls insurance arithmetic, uncertainty and human approval.

## Closest existing product

ClaimBuddy — https://www.claimbuddy.in/ — offers Indian claim-assistance services. Our **publicly demonstrated difference** is an inspectable SIE pipeline from multilingual unstructured source bytes to hashed typed JSON, model disagreement/abstention, human approval and fictional source-linked policy-rule execution. This is a comparison of disclosed evidence, not a claim that ClaimBuddy lacks AI or these functions.

## Public submission links

**GitHub:** https://github.com/Mohak-Singhal/claimsathi

**Latest v5 prospective evidence checkpoint:** https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v5

**v5 evidence methodology and first-pass failures:** https://github.com/Mohak-Singhal/claimsathi/blob/main/docs/hackathon-submission/PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md

**v5 actual image OCR results:** https://github.com/Mohak-Singhal/claimsathi/blob/main/docs/hackathon-submission/prospective-local-vision-image-results.json

**v5 policy source-citation checks:** https://github.com/Mohak-Singhal/claimsathi/blob/main/docs/hackathon-submission/prospective-fictional-policy-results.json

**v5 independently labeled public text OCR baseline:** https://github.com/Mohak-Singhal/claimsathi/blob/main/docs/hackathon-submission/independent-public-indic-ocr-baseline.json

**Previous v4 tagged video release:** https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v4

**Primary v4 demo video (140.5-second uninterrupted Chrome session; human correction and synthetic OCR stress):** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/claimsathi-review-stress-continuous-v4.mp4

**Previous v3 continuous video:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v3/claimsathi-continuous-real-browser.mp4

**Backup narration (118-second screenshot-based replay):** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v2/claimsathi-five-case-demo.mp4

**v4 continuous video proof:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/continuous-review-stress-proof.json

**Newly authored OCR-text stress benchmark:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/unseen-synthetic-ocr-stress.json

**Judges' guide:** https://github.com/Mohak-Singhal/claimsathi/blob/main/docs/hackathon-submission/JUDGES-QUICKSTART.md

**Source-to-policy 12-case proof:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/source-to-policy-proof.json

**Machine-readable benchmark/errors:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/matching-ablation.json

**Machine-readable five-case demo evidence:** https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v4/verified-recorded-demo-sample.json

## Technical stack

Node.js 22, JavaScript, Superlinked SIE hosted OCR/audio/extraction/embeddings/reranking/guard models (historical evaluations), rule-based exact integer-paise financial engine, synthetic fixture sources, source hashes, GitHub Actions, Chrome browser demo.

## Validation and limitations (must not omit)

Public checkout tests: 168/168; frozen historical synthetic hosted run: 47/47 checks; original local engineering suite: 675/675, plus 229 insurance-intelligence assertions. Historical SIE data and newer deterministic policy implementation have different timestamps. No recent paid SIE inference, real-world policy admissibility, insurer claim submission, WhatsApp Business/PSTN integration, real patient handling or clinical/insurance signoff is claimed.

## Manual fields and unresolved organizer steps

- **Team name:** [enter the registered name]
- **Team lead:** [enter on organizer's platform]
- **Participant identities/emails:** [enter privately in official portal only; do not add to the public repository]
- **Registration:** [confirm individually for each team member]
- **Submission form:** [official organizer link not independently located as of December 2, 2026]
- **Formal project submission:** NOT SENT
- **Detailed problem Google Doc previously specified project submission:** December 7, 2026; confirm with the organizer because the public event page describes a December 5–11 build period.
- **Registration deadline shown on Geek Room event page:** December 5, 2026

Important: The event page and the newly released detailed Google Doc give different build-window descriptions; the Google Doc explicitly says project submission by December 7. Check directly with the organizer if the portal provides a conflicting cutoff.
