# ClaimSathi — Infer-a-Thon Track 1 submission

**Project:** ClaimSathi — Evidence-first Indian health-insurance claim preparation agent
**Track:** Agentic Businesses in India (B2C; also useful for advisors and hospital desks)
**Submission state:** Application and demo evidence prepared. Registration, video upload and organizer submission have **not** been performed.

## The business problem

Families in India assemble reimbursement claims from hospital bill photos, PDF statements, phone recordings, insurance schedules and WhatsApp-style messages in Hindi, English and Hinglish. Hospital abbreviations, mismatched references, policy-version uncertainty, prior settlements and missing paperwork cause repeated manual entry and costly back-and-forth.

ClaimSathi turns **uploaded evidence into a structured claim-preparation package for a person to approve**, without pretending to be an insurer, decide coverage, or move money.

## What the SIE-powered agent does

1. **Ingests** TXT messages, WAV voice notes, PNG bill photos and PDFs. It does not claim to run a live WhatsApp Business integration or connected telephone line; these channels are represented by uploaded message/voice/document files.
2. **Processes** originals using hosted Superlinked SIE OCR, Whisper transcription, typed extraction, embeddings and reranking. It records source IDs and hashes so a human can verify results against the document pixels.
3. **Normalizes** typed fields (dates, invoice references, bill/reimbursement amounts as integer paise), preserves unknowns, and proposes catalogue terminology matches with transparent match status.
4. **Reasons over rules and history:** missing policy identity means a clarification, and a potentially repeated settlement means a hold. It does not invent eligibility or payable amounts.
5. **Replies in the user's language** only after a safe SIE Qwen3Guard verdict for that message and intended recipient. No guard, failed consent, invalid verdict or timeout means a fixed review hold. Separate human confirmation is mandatory before local package export.
6. **Emits JSON and guarded messages** together. No automatic submission to the insurer or payment occurs.

## Verified five-case hosted demo

**Evidence run:** `work/hackathon-final-evidence/run-2026-11-30T18-02-49-352Z/` (Nov 30, 2026). The offline verifier rechecked source hashes, case JSON, recorded Qwen guard verdicts and acceptance results. **47/47 historically recorded acceptance checks passed** across 15 fictional inputs, 4 formats (PDF, PNG, TXT, WAV) and 3 language modes (Hindi, English, Hinglish).

| Case | Formats / language | Observed outcome | Checks |
|---|---|---|---|
| 1 — Complete Hindi | PDFs + WAV, Hindi | Typed extraction and guarded Hindi message; ready for human review | 9/9 |
| 2 — Messy reference | PNG + TXT, English | `RMO VIS CHG` matched to `resident_medical_officer_visits`; exact verified terminology alias, **not** a numerical probability or insurance coverage | 11/11 |
| 3 — Ambiguous policy | PDF + WAV, Hindi | Missing policy schedule/UIN → clarification rather than unsupported guess | 9/9 |
| 4 — History-based hold | Two PDFs, English | Possible previously settled claim → hold; not a fraud accusation | 9/9 |
| 5 — Partial settlement | PDFs + WAV, Hinglish | ₹64,000 − ₹58,000 = **₹6,000** difference (600000 paise); guarded claimant explanation and preparation for human insurer query | 9/9 |

**Important historical qualification:** The original run recorded safe **claimant** messages, but did not independently guard the insurer-directed draft in Case 5. Current code now checks each insurer draft separately. The packaged shareable preview deliberately **withholds** that older insurer message rather than implying a guard verdict it never obtained. The 47/47 figure is **historical evidence**, not a new hosted test of the modified code.

**Safe shareable preview:** `work/hackathon-submission-final-20261201/five-case-evidence-public-preview.json`, generated with `node scripts/prepare-hackathon-submission.js`. No private patient records or key values are copied. Review the fictional output before publishing.

## Fully connected historical-SIE-OCR → current policy decision (latest)

The main demo now has a new **single continuous evidence-backed journey**: the exact photographed fictional bill previously OCRed with hosted SIE is SHA-256 verified and **reparsed from the actual recorded model transcript** into six typed invoice rows (₹28,000), without manual re-entry. Current executable fictional policy clauses match each row, including the messy `OR / PROC` abbreviation only when an explicit local alias exists in the same versioned invented policy. Six caps, a fictional ₹1,000 deductible and 10% copay produce **₹19,710 illustrative only**, with per-row model provenance, OCR quotes and policy clause digests. Invoice date and room nights remain unknown rather than fabricated.

The four current decision states—complete review, missing policy-defined alias, potential duplicate based on an independently hash-linked fictional settlement, and unverified policy schedule—are exercised in English, Hindi and Hinglish: **12 deterministic local runs**, all with no outgoing messages or payments. A human explicitly acknowledges a review-state digest before a **local JSON export**, not before insurer filing. The new OCR-to-rule bridge does **not** rerun paid SIE inference or borrow a historical guard verdict for fresh claimant wording. The existing five-case hosted SIE acceptance remains separately verified as 47/47 historical checks, not a new run.

See [the integration and exact limitations](SIE-TO-POLICY-BRIDGE.md) and [source-to-policy machine proof](source-to-policy-proof.json). The optional `npm run hackathon:sie:preflight` command is zero-call dry-run; a future fresh hosted OCR call is strictly operator- and quote-cap-gated and has **not** been executed.

## Stronger live executable decision and matching proof (new)

The five-case historical SIE record remains unchanged. The public `/hackathon-demo.html` page now also runs a NEW **local, executable fictional policy assessment** over five line items and seven invented policy rule clauses. Room/day cap, category caps, excluded meals, ₹1,000 deductible and a 10% copay produce a fictional, human-review-only ₹16,740 calculation. Each step shows both invoice and policy-clause source hashes. Change the scenario to missing policy, ambiguous medical item, or prior settlement and the engine **abstains**. It never represents an actual insured person's eligibility or a real insurer's payable amount. This local execution is **not a newly paid SIE call** and its draft messages are not externally released without the guard.

On the frozen synthetic 42-case held-out terminology benchmark, the observed **lexical top-one was 25/42 (59.5%)** while **SIE reranking was 37/42 (88.1%)**, a 28.6 percentage-point improvement on the exact same cases. Five reranker errors, uncalibrated scores, dataset exposure and the separate absence of independent labels remain explicit in `matching-ablation.json`. The new test suite deliberately forces model disagreement to abstain rather than inventing a confidence probability.

## Why SIE is essential

The recorded hosted run used SIE model families including `docling:ocr`, `lightonai/LightOnOCR-2-1B` (historical use), `openai/whisper-large-v3-turbo`, `fastino/gliner2-base-v1`, `BAAI/bge-m3`, `Qwen/Qwen3-Reranker-0.6B`, and `Qwen/Qwen3Guard-Gen-4B`. Plain TXT parsing can remain local; we never count it as a hosted model. SIE does document/voice understanding, model-assisted candidate retrieval and guard checks; deterministic code controls money arithmetic, versioned references, holds and human approval.

```text
PDF / PNG / WAV / TXT -> consent and source hashes
   -> Superlinked SIE OCR / transcription / typed extraction
   -> SIE embeddings + rerank -> catalogue and policy evidence candidates
   -> source-linked JSON + exact paise + rules and prior settlement checks
   -> localized claimant response + optional separate insurer query draft
   -> recipient-specific SIE guard -> human approval -> local package/export
                                          (NO insurer dispatch or payout)
```

## What already exists — closest competitor

**[ClaimBuddy](https://www.claimbuddy.in/)** is the closest publicly described consumer-facing claim-assistance service in India. It advertises helping patients and hospitals collect the right documents, understand claim eligibility and navigate filing; see its [official FAQs](https://www.claimbuddy.in/faqs.html).

**ClaimSathi's demonstrated difference** is an inspectable SIE-powered agent pipeline turning Hindi/Hinglish voice, bill photos, PDFs and text into typed, source-hashed machine records. It measures SIE reranking at 37/42 against lexical 25/42 on the same exposed fictional held-out set (including five misses), stops on model disagreement or unresolved policy identity, and now executes completely invented source-linked policy cap/exclusion/deductible/coplay rules to produce a human-review-only JSON illustration. The recorded claimant responses have per-message SIE guard evidence; the historical insurer-directed draft is withheld until it has its own receipt. We do not claim real insurer decision, payment, clinical accuracy or live WhatsApp integration. **We do not claim ClaimBuddy lacks these features internally**—only that our public evidence demonstrates this particular pipeline rather than a service-assistance proposition.

A related TPA platform is [Medi Assist](https://www.mediassist.in/benefits-administration/), which publicly documents mobile/portal hospital-document upload to initiate reimbursement settlement and member assistance (including digital communication). We do not assert that Medi Assist lacks a WhatsApp bot, document-processing AI or other unpublicized capabilities. **ClaimSathi is not a TPA** and does not submit or settle an insurance claim.

## How judges can inspect it

```sh
npm install
npm start
# http://localhost:3000/hackathon-demo.html
# http://localhost:3000/ for the synthetic interactive local workflow
node scripts/prepare-hackathon-submission.js
node --test test-hackathon-outgoing-coverage.js test-outgoing-message-guard.js
npm run verify
```

Opening the five-case page prefers the genuine historical hosted run when the ignored local `work/hackathon-final-evidence` folder is present. On a clean public Git checkout, it loads the bundled **verified synthetic snapshot** at `public/hackathon-recorded-evidence.json`, preserving the same five recorded claimant messages, source hashes and 47 checks without fresh inference. The page labels this as historical, not a new hosted run. The unguarded historical insurer draft remains withheld. The verifier uses the original hosted run when available on the authorized evaluation machine; on a clean checkout it verifies the **pinned SHA-256 public snapshot plus the 15 fictional source-file hashes**, and labels the outcome as frozen-preview verification rather than a live hosted rerun. New hosted inference would be billable and needs a fresh explicit test budget; an older 1,000-credit approval is reserved for a separate conditional private two-excerpt pilot.

## Limitations / responsible scope

No live WhatsApp or PSTN gateway, real insurer APIs, policy coverage decisions, payouts or independent clinical/insurance professional signoff. The five-case acceptance suite is not statistical production OCR or policy-accuracy proof. The original hosted result and new route-guard tests have **different timestamps and purposes**. Real patient records are prohibited in this hackathon demo without independent lawful-processing approvals.

## Submission dependencies outside the code

The [official published Infer-a-Thon problem statement](https://docs.google.com/document/d/1WWQrRUKV_aTIXQmEFK6JAyJlaMu_EO0FhKWhgwlS-L8/edit) specifies **December 7, 2026** as the submission deadline, with shortlisting after December 7, mentoring on December 12, and the final round on December 20 (five teams per track). Check the official organizer portal for registration and submission fields; these external steps are not completed by code. Register the team, perform secret/privacy review on a clean public GitHub commit, and submit the required links. A **118-second narrated screenshot-based demo preview** with the newly executable fictional rule-engine segment now exists at `work/hackathon-submission-final-20261201/claimsathi-five-case-synthetic-walkthrough.mp4`, created from actual Chrome screenshots with **local speech synthesis**, not a new live hosted SIE run. Review/upload that video, or record an uncut interactive demonstration if the event requires it. Public GitHub release **has been completed** in a separately sanitized source snapshot at https://github.com/Mohak-Singhal/claimsathi; registration, demo-video upload to the organizer and formal event submission **have not been performed**.
