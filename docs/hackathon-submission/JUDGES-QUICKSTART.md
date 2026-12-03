# ClaimSathi — 2-minute judges' guide

**Track 1 · Agentic Businesses in India · Infer-a-Thon 2026**
**Project:** [ClaimSathi](https://github.com/Mohak-Singhal/claimsathi)
**Problem:** Families preparing Indian health-insurance claims receive bills and policy information as phone audio, photographs, PDF documents and mixed-language text. Re-entering claims into forms is slow; coverage decisions are error-prone and should not be guessed.

## 1. New v5: measured image OCR and exact-source policy evidence

Open `http://localhost:3000/hackathon-demo.html` and scroll to **Previously unseen fictional bill images and conflicting policy evidence**. This panel compares an actual generated PNG with offline Apple Vision OCR results, including **one real OCR failure that is held** rather than silently corrected, and shows exact source-page citations for deliberately conflicting fictional policy editions.

- **Held-out rendered invoice images:** **11/12** fully exact, **51/57** exact item/amount pairs; **1 detected financial reconciliation hold**. This is local Apple Vision, not new Superlinked SIE performance or real hospital bills.
- **Independently transcribed public-language OCR baseline:** 20 CC BY 4.0 IndicDLP English/Hindi text crops, **4.83% CER / 14.98% WER**, local Tesseract; **not medical bills**.
- **Authored fictional policy retrieval:** **15/15** expected evidence-status outcomes, **0** invalid citations, **0** wrong-version passages, and an explicit conflicting home-oxygen wording hold. Not real coverage/legal accuracy.
- **Paid inference/insurer actions:** **zero**. The original five hosted SIE cases are still historic, separate evidence.

[Full v5 first-pass results and limitations](PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md) · [12-image held-out report](prospective-local-vision-image-results.json) · [policy evidence results](prospective-fictional-policy-results.json) · [independent public-text baseline](independent-public-indic-ocr-baseline.json).

## Previous v4: continuous reviewer-and-stress walkthrough

**[Watch v4: 26 real Chrome browser scenes](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v4).** This adds visible reviewer category corrections, new SHA-256 digests and local corrected JSON export, a held unsupported OCR amount change, new fictional Devanagari OCR-text parsing, hostile HTML rejection, and the five historical hosted-SIE cases. The recording is one programmatically operated browser session with no new paid SIE calls.

[Reviewer correction and 16-case synthetic stress explanation](REVIEW-AND-UNSEEN-INTAKE.md) · [Machine-readable new fictional OCR outcomes](unseen-synthetic-ocr-stress.json). These new inputs measure local parsing and policy-rule safety—not new model OCR accuracy.

## Previous v3: single-session source-to-policy walkthrough

**[Watch the continuous 111.5-second Chrome walkthrough](https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v3/claimsathi-continuous-real-browser.mp4).** This is one uninterrupted, programmatically operated Chrome browser session, not a stitched screenshot video. It shows a previously hosted, source-hashed SIE OCR result flowing into freshly executed local fictional policy reasoning; ambiguous/duplicate/policy holds; Hindi review; an actual human-acknowledged local JSON download; and five historical hosted-SIE cases.

The screen recording includes **no fresh paid hosted SIE inference**. Locally synthesized narration was added afterward without video cuts. A [detailed browser-capture audit](CONTINUOUS-BROWSER-WALKTHROUGH.md) and [machine-readable interaction proof](continuous-browser-proof.json) confirm the 20 scenes, 892 video frames, downloaded synthetic JSON and zero observed off-site browser-page HTTP requests. A [118-second screenshot-based historical-evidence replay](claimsathi-five-case-demo.mp4) remains as a shorter alternative.

## 2. The connected source-to-policy agent (start here)

Open `http://localhost:3000/hackathon-demo.html`. The **top panel** now:
- Verifies the original source SHA-256 and the hosted SIE OCR transcript from recorded Case 02, and parses all six invoice rows without retyping.
- Links ₹28,000 in fictional invoice charges to six invented policy clauses; displays exact OCR row excerpts, missing fields and source hashes.
- Computes an entirely fictional ₹19,710 illustrative review amount after caps, deductible and 10% copay; **actual insurer payable is unknown**.
- Asks rather than guesses when the `OR / PROC` alias is removed, the policy version is unverified, or a hash-linked fictional prior settlement is supplied.
- Requires a human click and current evidence digest for **local synthetic JSON export only**. Any new claimant/insurer messages remain unsent because they have not received fresh recipient-specific SIE Guard verdicts.

The hosted OCR in this new panel is **previously recorded**, while parsing and policy decisions execute **afresh on every click**. Do not describe the page as making a new SIE call. [Exact bridge contract and limitations](SIE-TO-POLICY-BRIDGE.md) · [12 scenario/language results](source-to-policy-proof.json).

## 3. Run the app without an API key

```bash
git clone https://github.com/Mohak-Singhal/claimsathi.git
cd claimsathi
npm ci
npm start
# open http://localhost:3000/hackathon-demo.html
```

The page shows historical, source-hashed SIE evaluation evidence and provides four clickable **fresh local rule-execution** cases. It never sends synthetic messages to any insurer or authorizes payments.

The fictional rule execution is available at `/api/demo/fictional-policy?variant=complete&locale=hi`. Change `variant` to `unmatched`, `unclear`, or `duplicate` for documented fail-closed decisions. Change `locale` to `en`, `hi`, or `hinglish`.

## 4. Five hosted-SIE cases judges requested

| Case | Inputs and languages | Agent behavior and evidence |
| --- | --- | --- |
| 01 | PDFs + WAV · Hindi | Parses bill/policy and produces typed JSON, guarded claimant-language draft; human approval required |
| 02 | PNG + TXT · English | Matches messy invoice shorthand `RMO VIS CHG` to a specific category, displaying the exact-alias basis and ranker evidence |
| 03 | PDF + WAV · Hindi | No matching policy version: asks for the schedule rather than selecting a random one |
| 04 | PDFs · English | Suspected duplicate settlement triggers a review hold |
| 05 | PDFs + WAV · Hinglish | Verifies ₹64,000 minus ₹58,000 = ₹6,000 exactly; holds an insurer-directed historical draft with no independent guard receipt |

All five are from a **previously executed synthetic hosted SIE run (47/47 recorded acceptance checks)**, not a new model run initiated by opening this page. They cover four formats and three language modes.

## 5. Live, executable fictional rule case

The app computes a review-only illustration under an explicitly invented `DEMO-SHIELD-2026` policy, not any real insurer contract. The invoice has five typed rows totaling **₹24,600**. It maps five expense categories to exact fictional clauses, applies room/day and per-category caps, excludes fictional attendant food, subtracts a ₹1,000 deductible, then a 10% copay to reach an **illustrative ₹16,740**. Every line has the invoice SHA-256, clause SHA-256, category and rule text.

No actual insurer payable is inferred. The case is held instead if the policy version, expense category or settlement history is uncertain. Draft wording remains for review only: it has **not** received a fresh SIE guard verdict, and is **not sent**.

## 6. Evidence that SIE changes performance

On one **frozen synthetic 42-case terminology held-out set**:

| Comparator | Correct / 42 | Observed accuracy |
| --- | ---: | ---: |
| Exact normalized alias | 0 | 0.0% |
| Lexical top-one candidate | 25 | 59.5% |
| Hosted SIE dense top-one | 36 | 85.7% |
| Hosted SIE reranker top-one | 37 | 88.1% |

**Observed SIE-reranker improvement over lexical: +28.6 percentage points**, on the same 42 cases. This is an inspected synthetic test, not independent unseen medical-bill validation. The 5 wrong top-one SIE predictions and the source benchmark SHA-256 appear in [matching-ablation.json](matching-ablation.json). **Raw model scores are not probabilities.**

## 7. Verify the claims independently

```bash
npm run verify
# Expected in public release: 136/136 tests + 47/47 frozen
# historical evidence-integrity checks + offline matching ablation.
npm run hackathon:ablation
npm run hackathon:package
```

The upstream private source tree previously passed **643/643** automated tests and 229 insurance-intelligence assertions, but not all of that private/regulated work is distributed in the submission. The **public release has its own independently runnable test suite and passing GitHub Actions**.

## 8. Existing product and differentiation

**Closest publicly described comparison:** [ClaimBuddy](https://www.claimbuddy.in/), an Indian claim-assistance service. We demonstrate a specific source-hashed multilingual SIE-to-JSON workflow, abstention, per-recipient guard policy, human approval locks and executable fictional policy calculations. We **do not know** which internal capabilities ClaimBuddy does or does not use, so we do not claim it lacks AI or document processing.

**This project does NOT:** process real patient files in production; decide eligibility under actual insurance contracts; connect to a real WhatsApp Business number; make payments; file claims with insurers; or demonstrate a new billable hosted SIE run after the latest security changes.

**Submission status:** Public GitHub published; **team registration and formal organizer submission must be completed separately**. The official Google Doc states **December 7, 2026** is the project-submission deadline. The [event page](https://www.geekroom.co.in/event/infer-a-thon) separately states **December 5, 2026** as the registration deadline.
