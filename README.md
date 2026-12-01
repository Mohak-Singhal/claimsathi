Workflow: Indian families and claim advisors prepare health-insurance reimbursement requests from paper bills, voice notes and WhatsApp-style text.
Input: Synthetic TXT, WAV, PDF and PNG in Hindi, English and Hinglish, plus fictional policy and payment histories.
Action: Hosted Superlinked SIE extraction, speech/OCR, embeddings and guard are demonstrated by recorded evidence; an executable fictional rule engine creates a line-linked JSON review package.
Proof: Five historical hosted synthetic SIE cases (47/47 recorded acceptance checks); 42-case SIE-vs-lexical benchmark; new clause/cap/deductible/coplay HTTP cases and guard tests.

# ClaimSathi — Superlinked × GeekRoom Infer-a-Thon, Track 1

Superlinked has permission to republish this project as an example.

A multilingual, multimodal insurance-claim *preparation* assistant. **Not an insurer or TPA. No real policy coverage, claim approval, payment or real-patient processing.**

## Run from a clean checkout

```sh
npm ci
npm start
# http://localhost:3000/hackathon-demo.html
npm run verify
```

The app starts in a local, synthetic-only mode without any SIE key.
The page presents **5 frozen, genuine historical hosted SIE case outcomes** (4 formats, 3 language modes, 47/47 recorded checks). These are clearly labeled *historical* and do not call the SIE provider again. A separate panel performs **fresh live executable LOCAL fictional-policy rule calculations** on source-hashed example files. It does not pretend this is new SIE inference.

## What is new in the live fictional downstream decision

Use the demo page or `/api/demo/fictional-policy?variant=complete&locale=hi`.

The fictional invoice is INR 24,600 across five charges. Invented, locally versioned policy clauses:
- Room cap INR 3,000/day × 2 days; consultation, diagnostics and medicine caps.
- Attendant meals excluded in the synthetic plan.
- INR 1,000 deductible and 10% copay after caps/exclusion.

The exact-paise illustrative result is **INR 16,740**, with per-line wording, original source SHA-256, clause identity and calculation trail. **Real insurer payable remains null.** Select *unmatched*, *unclear* or *duplicate* to see fail-closed human-review holds. Localized draft previews are **not externally sent**, since no fresh live SIE guard has checked them.

## Measured SIE value, not just an API wrapper

On the **same frozen, previously inspected synthetic 42-case held-out set**, lexical top-one correctly matched 25/42 (59.5%), while SIE reranking matched 37/42 (88.1%). This is a **28.6 percentage-point lift**, but 5/42 remain wrong. This is NOT independent production accuracy, calibrated confidence or an insurer decision. Inspect `docs/hackathon-submission/matching-ablation.json` for all negative examples; `npm run hackathon:ablation` regenerates the comparison offline, without billed calls.

## Historical hosted SIE integration

Recorded providers included SIE image/document OCR, Whisper audio transcription, typed extraction, embeddings/reranking and Qwen3Guard. Five historical synthetic cases are in `public/hackathon-recorded-evidence.json` and `docs/hackathon-submission/verified-recorded-demo-sample.json`. The original ignored runtime evidence stays private. The package verifier checks the pinned snapshot SHA-256 and all 15 tracked fictional source hashes on a clean checkout.

**An important limitation:** the historical run guards the claimant message but did not separately guard one insurer-directed draft. That draft is withheld. The latest application code checks both recipients, but this was validated with synthetic, mocked provider failure tests rather than a freshly billable SIE run.

To re-run paid hosted inference from new fictional uploads, configure an account key only in an untracked local .env file, obtain a **separate explicit SIE credit budget**, and use the existing `npm run demo:hackathon` runner. Do not reuse the previous conditional real-patient two-crop pilot budget or upload real medical files.

## Closest product and the differentiation

**[ClaimBuddy](https://www.claimbuddy.in/)** publicly offers hospital/patient insurance-claim assistance. **[Medi Assist](https://www.mediassist.in/benefits-administration/)** offers reimbursement upload, settlement initiation and claim support through its member service. We do **not** claim either lacks OCR, WhatsApp support or AI internally.

What we *publicly demonstrate*: a reproducible SIE multimodal pipeline, traceable SHA-256/typed output, measured multilingual guard behavior, exact-alias/semantic matching with fail-closed disagreements, historical duplicate holds, and executable clearly fictional source-linked policy arithmetic with human review. Neither this demo nor our comparison establishes an actual claim-approval capability.

## Documentation and evidence

- [Start here: two-minute judges' guide](docs/hackathon-submission/JUDGES-QUICKSTART.md)
- [Full submission text](docs/hackathon-submission/CLAIMSATHI-SUBMISSION.md)
- [Five-case JSON and guard evidence](docs/hackathon-submission/verified-recorded-demo-sample.json)
- [Measured matching ablation with failures](docs/hackathon-submission/matching-ablation.json)
- [Narrated screenshot preview video](docs/hackathon-submission/claimsathi-five-case-demo.mp4)
- [Demo-script and walkthrough instructions](docs/hackathon-submission/DEMO-SCRIPT.md)

## Licensing

MIT — see [LICENSE](LICENSE). The published repository contains original synthetic fixtures and code, not the locally held medical records or unauthorized insurer PDF originals.
