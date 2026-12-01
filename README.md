Workflow: Indian families and claim advisors prepare health-insurance reimbursement requests from paper bills, voice notes and WhatsApp-style text.
Input: Synthetic TXT, WAV, PDF and PNG in Hindi, English and Hinglish, plus fictional policy and payment histories.
Action: Hosted Superlinked SIE extraction, speech/OCR, embeddings and guard are demonstrated by recorded evidence; an executable fictional rule engine creates a line-linked JSON review package.
Proof: Five historical hosted synthetic SIE cases (47/47 recorded acceptance checks); 42-case SIE-vs-lexical benchmark; new clause/cap/deductible/coplay HTTP cases and guard tests.

# ClaimSathi — Superlinked × GeekRoom Infer-a-Thon, Track 1

Superlinked has permission to republish this project as an example.

A multilingual, multimodal insurance-claim *preparation* assistant. **Not an insurer or TPA. No real policy coverage, claim approval, payment or real-patient processing.**

## New v5: measured image OCR and exact-edition policy evidence

The [new prospective evidence lab](docs/hackathon-submission/PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md) extends ClaimSathi beyond OCR text fixtures. **Actual macOS Apple Vision ran on 16 newly generated fictional PNG invoices**, including 12 held-out images. The fixed parser reconstructed **11/12** held-out invoices exactly (**51/57** source description/amount pairs); the remaining invoice contained the actual OCR error `LAB TESTS 1518 .00`, failed total reconciliation and was **held**, not silently repaired or exported. This is generated-image Apple Vision engineering evidence, **not Superlinked SIE OCR performance** or independent hospital-bill accuracy.

Separately, **20 independently transcribed public English/Hindi IndicDLP text-block images** (onath; CC BY 4.0) were measured with offline Tesseract: **4.83% CER / 14.98% WER**. These are generic text crops, **not hospital bills**, and no source images/transcriptions were republished.

The existing source-quoted retrieval engine was also challenged with **two new, invented policy editions and 15 authored questions**. All **15/15** produced the expected review/gap/conflict classification; exact source citations had **0** invalid offsets and **0** wrong-edition leaks. The intentionally contradictory home-oxygen clauses generate a human-review hold. No real policy was adjudicated.

At `http://localhost:3000/hackathon-demo.html`, the **prospective evidence** panel shows a hashed original failed image beside its real OCR output and a positive synthetic comparison, plus both conflicting fictional policy clauses and the missing-edition hold. The data is recorded and source verified, not inference triggered by opening the page.

```sh
npm run eval:prospective:verify      # zero network/provider calls, verifies stored source receipts
npm run hackathon:browser:prospective # Chrome-only acceptance on macOS
```

[Full first-pass image/policy/public-language results, limits and reproduction](docs/hackathon-submission/PROSPECTIVE-OCR-AND-POLICY-EVIDENCE.md). The earlier [v4 continuous real-browser release](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v4) is preserved as the previous development checkpoint. No new paid Superlinked calls, real patients, insurer submissions or transfers were used.

## Previous v4: reviewer corrections, unseen fictional OCR stress and judging walkthrough

The current iteration adds a **source-preserving human review workbench**, newly authored fictional OCR-text challenges and safer policy cap allocation. At `http://localhost:3000/hackathon-demo.html`:

- **Reviewer edits:** Resolve the unknown `OR / PROC` fictional clause only with an explicit human evidence note. The original hosted SIE OCR remains unchanged, the revision has a fresh SHA-256 digest, and a second reviewer confirmation is required for a local synthetic JSON download. Human attestations are **not model confidence**.
- **Hold unsupported amounts:** A proposed OCR monetary correction is displayed, but **cannot be approved or exported** without independently verified source evidence. Unknown policies and fictional duplicate settlements likewise stay held.
- **New fictional stress set:** Sixteen independent synthetic OCR text samples exercise HTML, Markdown and tab layouts, Indian comma grouping, Devanagari digits, missing totals, hostile input and repeated category caps. The local harness passes **16/16 explicitly authored expected outcomes**, with twelve deliberate holds. These tests are **not new SIE OCR inference or independent real medical-bill accuracy measurements**.
- **Policy precision:** Per-unit caps hold if OCR lacks confirmed quantities; repeated category caps require an explicit fictional source-order allocation rule before any deterministic allocation.
- **Browser acceptance:** a real Chrome test verifies category corrections, unsafe amount rejection, Indic parsing, hostile input holds and the source-linked revised local JSON download, without external page requests.

[Engineering details, limitations and reproduction](docs/hackathon-submission/REVIEW-AND-UNSEEN-INTAKE.md) · [New fictional OCR test results](docs/hackathon-submission/unseen-synthetic-ocr-stress.json). `npm run hackathon:intake:verify` and `npm run hackathon:browser:review` reproduce the evidence (Mac Chrome required for the browser check).

The new recording is not an additional hosted inference: the [v4 26-scene continuous-browser walkthrough](https://github.com/Mohak-Singhal/claimsathi/releases/tag/inferathon-2026-v4) displays both new workflows alongside the previously hosted SIE evidence. No new paid SIE model or Guard calls were made.

## Previous v3: continuous real-browser judging walkthrough

The [111.5-second uninterrupted Chrome walkthrough](https://github.com/Mohak-Singhal/claimsathi/releases/download/inferathon-2026-v3/claimsathi-continuous-real-browser.mp4) demonstrates a **single actual browser session** with 20 UI interactions: historical source-hashed SIE OCR → fresh locally executed fictional policy rules → three explicit refusal paths → Hindi review → human-acknowledged local JSON download → the five historical hosted-SIE acceptance cases.

The recording was **programmatically operated**, not manually performed, and was filmed as a single Chrome DevTools screencast stream (**892 frames, 202 distinct source updates, no splices**). Locally synthesized narration was added afterward, without altering the video track. Its [machine-readable verification](docs/hackathon-submission/continuous-browser-proof.json) confirms the downloaded synthetic JSON, **0 observed off-site page requests, no new hosted SIE inference, no real insurer transaction, and no payment**. This is **not a recording of a fresh hosted SIE run**.

[Walkthrough methodology and caveats](docs/hackathon-submission/CONTINUOUS-BROWSER-WALKTHROUGH.md). Reproduce its harmless preflight with `npm run hackathon:video:continuous` (no browser or SIE calls); on a suitably equipped Mac run `npm run hackathon:video:continuous:record` to create another one-session synthetic video.

## Run from a clean checkout

```sh
npm ci
npm start
# http://localhost:3000/hackathon-demo.html
npm run verify
```

The app starts in a local, synthetic-only mode without any SIE key.
The page presents **5 frozen, genuine historical hosted SIE case outcomes** (4 formats, 3 language modes, 47/47 recorded checks). These are clearly labeled *historical* and do not call the SIE provider again. A separate panel performs **fresh live executable LOCAL fictional-policy rule calculations** on source-hashed example files. It does not pretend this is new SIE inference.

## The new connected SIE OCR → policy rules → human review journey

The **first panel** of `http://localhost:3000/hackathon-demo.html` now feeds the **real OCR transcript previously produced by hosted Superlinked SIE on a photographed fictional PNG invoice**, without typing invoice rows by hand, into an executable fictional rules engine:

- Verify the original synthetic image SHA-256 and original hosted SIE OCR transcript SHA-256 against the previously recorded five-case evidence.
- Parse six invoice lines totaling **₹28,000** from that actual OCR text, retaining the original `AVH/O/26-77` reference. The source date and room-night count were not present and remain unknown.
- Match six rows to exact invented policy clauses, including `OR / PROC` **only if an exact versioned fictional policy alias exists**. Six caps, a fictional ₹1,000 deductible, and 10% copay yield a **₹19,710 illustrative-only result**, never actual insurer payable.
- Click invoice rows to see the original image, SIE OCR excerpt, matching basis, clause wording, and exact integer-paise arithmetic. No fabricated image bounding boxes.
- Remove the alias, mark policy version unverified, or include a hash-linked fictional prior settlement: **the engine abstains and holds**.
- Click **Confirm fictional review & download JSON** for a digest-checked **local-only synthetic export**. Newly generated outgoing messages remain `null` until each recipient-specific message receives a new SIE guard verdict; no paid guard call was performed.

Reproduce **12 offline scenario/language combinations** with `npm run hackathon:bridge:verify` (four decisions × English/Hindi/Hinglish). The output [source-to-policy-proof.json](docs/hackathon-submission/source-to-policy-proof.json) includes original source hashes, policy clauses, hold outcomes, and no provider/payment calls. [Read exact architecture and limitations](docs/hackathon-submission/SIE-TO-POLICY-BRIDGE.md).

A separate operator-only `npm run hackathon:sie:preflight` command defaults to a **zero-call dry run**. An optional *fresh* hosted OCR is not executed here and requires explicit independent SIE credit authorization and a provider-verified quotation cap. Historical hosted SIE evidence must never be passed off as a fresh model invocation.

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
