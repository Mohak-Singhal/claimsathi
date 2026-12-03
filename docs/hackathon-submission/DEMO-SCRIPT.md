# ClaimSathi — screen-recording narration (approximately 3 minutes)

**New unified journey:** The top of `/hackathon-demo.html` now combines a previously hosted, hash-verified SIE OCR transcript with freshly executed local fictional rules, click-through original image evidence, an ambiguous alias hold, a prior-settlement hold, and digest-confirmed local JSON export. The previously recorded five-case SIE tab remains separate. A new video recording should show that first panel and must not call it freshly hosted inference.

**Operator-only live OCR option:** `npm run hackathon:sie:preflight` makes zero calls; paid SIE OCR is not authorized without a separate explicit budget and quote cap. Current demo video remains narrated screenshots; do not claim uncut live SIE inference.

A **118-second narrated, screenshot-based preview** with a newly executable fictional-policy screen has now been created locally at `work/hackathon-submission-final-20261201/claimsathi-five-case-synthetic-walkthrough.mp4`, with actual Chrome screenshots and offline macOS narration. It is **not an uncut live demo** and has not been uploaded to the event. Its video and audio codecs were verified as H.264/AAC, 1280×720. To reproduce on macOS with Chrome, `say` and `ffmpeg`, run `npm run hackathon:video`. This command clears any SIE key from the temporary synthetic app process; no paid model calls are made.

**For the longer version, record a live screen walkthrough yourself if organizers require one.** The following is the prepared ~3-minute narration script. Open `http://localhost:3000/hackathon-demo.html`: a clean Git checkout uses the bundled verified synthetic snapshot, while the original evaluation machine can display its ignored source evidence. Both represent the same historical hosted run, not a fresh model invocation. Do not show .env files, API keys, real patient records, or private staging folders.

| Time | Screen / interaction | Suggested spoken narration |
|---|---|---|
| 0:00–0:20 | Hackathon demo landing page and ClaimSathi name | “In India, health reimbursement claims still come as paper bills, multilingual phone recordings and informal messages. ClaimSathi turns those fragmented inputs into a source-linked, structured claim package for a person to approve—not an automatic insurer decision.” |
| 0:20–0:40 | Highlight source files and model status in Case 1 | “This isn't a chatbot wrapper. The recorded run used Superlinked SIE OCR, transcription, entity extraction, embeddings/reranking and a guard model. It produces typed JSON, preserves document hashes and keeps missing policy facts unknown.” |
| 0:40–1:00 | Case 1, Hindi, open typed JSON then guarded message | “Five synthetic examples were previously processed with hosted SIE. Here's a Hindi voice note plus policy and bill PDFs. We get a typed invoice/claim record, the Hindi response, and the recorded Qwen3Guard safety verdict. The result is ready for human review, not approved by an insurer.” |
| 1:00–1:25 | Case 2, photographed RMO bill and match JSON | “Hospital abbreviations are messy. ‘RMO VIS CHG’ is correctly mapped to the catalogue's resident-medical-officer-visits entry. This is an exact verified *terminology* alias, not a 95-percent probability or a claim that the charge is covered. The human confirmation flag stays on.” |
| 1:25–1:45 | Case 3, policy unclear | “If the schedule or correct policy edition is missing, ClaimSathi doesn't choose a random rule. It asks for the missing evidence in Hindi.” |
| 1:45–2:05 | Case 4, previous settlement | “The same invoice may already have been reimbursed. Our history/rule layer stops the workflow with evidence and asks for review. It never labels the family fraudulent.” |
| 2:05–2:30 | Case 5, typed financial record, Hinglish claimant message | “Here's a ₹64,000 bill with ₹58,000 already paid—an exact ₹6,000 reconciliation difference. The system generates a neutral Hinglish claimant reply. A separate insurer query needs its own guard and human approval; the historical query draft is withheld because that older run didn't record its own insurer-specific guard.” |
| 2:30–2:45 | Show “Guard and delivery status”, structured JSON, no transmission | “Each claimant message is checked by SIE Qwen3Guard. No guard, bad verdict or missing consent means a fixed hold. No insurer submission, coverage decision or money movement happens here.” |
| 2:45–3:00 | Finish with “47/47” proof and project link | “Across four file formats and three language modes, the five recorded hosted cases passed 47 out of 47 historical acceptance checks. We separately added guard-failure and route-coverage tests. ClaimSathi is a claimant-side preparation assistant with reproducible evidence.” |

## Required capture checklist

- [ ] Show the app and the explicit **SYNTHETIC DEMO DATA** banner.
- [ ] Show PDF, PNG, WAV and TXT references on the cases.
- [ ] Show Hindi, English and Hinglish responses, with the actual recorded guard verdict.
- [ ] Show the correct RMO exact-alias match and its human-confirmation flag.
- [ ] Show an unclear policy abstention and a duplicate-settlement hold.
- [ ] Show the ₹6,000 exact-paise reconciliation and ready-for-review output.
- [ ] Show the machine-readable JSON in Case 5 alongside the guarded claimant response.
- [ ] Show that the insurer draft is withheld unless separately guarded, and that no insurer or payment submission occurs.
- [ ] Include a source-controlled code view showing `sie-provider.js`, `outgoing-message-guard.js` and the workflow evaluator.
- [ ] Add the Git repository URL only after the public source/privacy review.
- [ ] Export an actual MP4 or screen recording, review it for secrets and human identifiers, then upload to the organizer’s authorized destination.

The five-case page replays **verified previously hosted** evidence. Do **not** describe viewing the page as invoking fresh SIE inference. A new paid live run must have its own budget and is outside the existing conditional two-image pilot.
