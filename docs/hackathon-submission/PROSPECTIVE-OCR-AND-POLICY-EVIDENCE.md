# ClaimSathi — prospective image OCR and source-versioned policy checks

**December 2, 2026 — Infer-a-Thon engineering checkpoint v5.**

This round deliberately measures **actual offline OCR on image bytes**, separately from (1) previously hosted Superlinked SIE evidence, (2) authored OCR-text parser fixtures and (3) independent public-language OCR. It also tests exact-policy-version retrieval against conflicting, source-quoted **fictional** wording. No new paid hosted SIE inference, Guard, real patient data, insurer claim submission or payment occurred.

## Evaluation A — new fictional hospital-bill images read by Apple Vision

**Input:** 16 newly rendered, explicitly fictional PNG bills, with seeded reference labels frozen before OCR. Four development cases were used to check the parser. The **12 held-out** images were run with the fixed parser. Rendering styles: clean monospaced invoices, two-column printed bills, blurred/rotated scans and low-resolution copies. These are *generated documents*, not independently captured medical-bill photographs.

Each actual PNG has a SHA-256 in [reference-labels.json](../../data/evals/prospective-fictional-vision/reference-labels.json), alongside its exact invoice reference, description/amount pairs, and total. The local `VNRecognizeTextRequest` Swift adapter reads the image. No reference labels are passed to OCR. Strict text parsing separately reconciles every recognized money row and the grand total. The label scorer only runs **after** OCR and parsing.

| First-pass held-out measurement | Result |
| --- | ---: |
| Previously unseen generated PNG invoices | **12** |
| Fully exact invoices (ID + all line pairs + total) | **11/12 = 91.7%** |
| Exact description-and-amount pairs across all invoices | **51/57 = 89.5%** |
| Original image SHA-256 verified | **12/12** |
| Structured for *human* review | **11/12** |
| Structured despite wrong reference labels | **0** |
| Automatic external claim approvals or insurer exports | **0** |

**One real observed OCR failure (heldout-01-clean-mono):** the original fictional bill contains `LAB TESTS 1518.00`, but offline Apple Vision returned `LAB TESTS  1518 .00`. The amount is **not** silently repaired. The strict parser fails bill-total reconciliation with `IMAGE_OCR_TOTAL_MISMATCH` and holds the entire image. This negative case is shown in the browser next to its original PNG. All raw synthetic OCR transcripts and source hashes remain in [the full first-pass report](prospective-local-vision-image-results.json).

**Scope:** the 91.7% is an engineering statistic on 12 synthetic image renderings in local Apple Vision. It is **not** hosted SIE accuracy, real Indian hospital-bill accuracy, a confidence interval, a production quality gate, or verified medical-payment eligibility.

## Evaluation B — independent public OCR text crops

To avoid relying only on our generated examples, we also executed **local Tesseract OCR** against 20 independently transcribed, public English/Hindi text-block images from [IndicDLP Block-Level OCR Eval Set (Sample)](https://huggingface.co/datasets/onath/indicdlp-eval-set-22-sample).

The publicly hosted source dataset has **CC BY 4.0** licensing, with dataset revision `a290507d248c6fab61fcf64bbd9f7a7f3c3384f7` pinned; attribution belongs to **onath / IndicDLP**. Its public sample includes ground-truth transcriptions for cropped Indian-language text-block images. Our local evaluator downloads images transiently, processes each by passing bytes to the local Tesseract process via stdin, and publishes hashes and metrics without republishing the original images or transcriptions.

| Independent public baseline measurement | Result |
| --- | ---: |
| Public English text crops | 10 |
| Public Hindi text crops | 10 |
| Character errors / reference characters | **238/4,924** |
| Character error rate (CER) | **4.83%** |
| Word errors / reference words | **132/881** |
| Word error rate (WER) | **14.98%** |
| Fully exact text crops | 3/20 |
| OCR engine | Local Tesseract, not SIE |
| Images or raw reference text retained | No |

These independently sourced crops are **not hospital bills**. CER and WER are Levenshtein-edit metrics after NFC normalization and whitespace collapsing; insertions can produce error rates above 100% on individual short samples. The dataset is not a medical-claims benchmark. See [all per-sample hashes and errors](independent-public-indic-ocr-baseline.json).

## Evaluation C — exact-versioned, source-cited fictional policy evidence

Two new **deliberately invented** policy editions (`2026-A`, `2026-B`) have different room and diagnostic limits. Edition B intentionally includes **contradictory home oxygen equipment clauses** on two different source pages. Their page text, edition and document hashes are bound into the existing `policy-fulltext.js` retrieval engine.

**15 newly authored expected-result questions** cover room caps, CT diagnostics, exclusions, clinic/ambulance rules, a waiting-period clause, missing language, unknown versions, forged document hashes and contradictory wording.

| Fictional policy evidence check | First-pass result |
| --- | ---: |
| Authored expected outcomes | **15/15** |
| Query-level recall@5 of authored relevant pages | **100% (small fictional set)** |
| Page-text citation verification errors | **0** |
| Wrong-edition retrieved passages | **0** |
| Contradictory edition-B home-oxygen cases held | **1** |
| Real insurer coverage decisions or payable amounts generated | **0** |

The contradiction check uses **conservative lexical positive/negative wording** for an explicitly specified topic, and always requests human policy-expert clarification. It is **not a legal contradiction detector for actual policies**. The query labels are authored by the project, not independently reviewed by an insurer or lawyer. See [the policy query report and exact cited excerpts](prospective-fictional-policy-results.json).

## Browser and source verification

Start `npm start` and open `http://localhost:3000/hackathon-demo.html`. The **prospective evidence** panel displays:
- A source-hashed synthetic failed image with the original OCR text showing the `1518 .00` problem and a mandatory hold.
- An exactly extracted new synthetic image, still marked **human review required**.
- The invented edition-B conflicting home-oxygen passages, with exact page numbers, source SHA-256 digests and quoted text.
- The forged-edition evidence-gap example and separate public IndicDLP baseline.

No hospital/insurer message, payout or payment can be dispatched through this panel. The displayed OCR output is a stored, hash-audited local evaluation, **not inference started by viewing the page**.

## Reproduce with transparent limitations

```sh
npm ci
npm run verify
npm run eval:prospective:verify

# UI checks, on a Mac with Google Chrome:
npm run hackathon:browser:prospective

# New macOS Vision OCR rerun, requires Xcode Swift and generated PNG images:
npm run eval:prospective:image:mac

# Independent generic public OCR rerun, requires local Tesseract,
# internet access and appropriately installed en/hin traineddata:
INDIC_TESSDATA_DIR=/path/to/tessdata npm run eval:prospective:indic:run
```

The bundled 16 synthetic PNGs and labels make the image evaluation inspectable without requiring Pillow in CI. The generator script requires Python Pillow and the stated macOS font. The pinned first-pass report is checked offline by `npm run eval:prospective:verify`; re-running OCR with another macOS version or Tesseract model may yield different predictions, and such results must be reported separately rather than overwriting or relabeling the first pass.

**Next acceptance gap:** independent, properly licensed/deidentified real hospital-bill photographs and policy-legal annotations. These must be evaluated with a genuinely blind reviewer, source-quality strata, and consent/privacy controls. A new Superlinked hosted OCR/Guard call still requires explicit operator spending authorization and individual recipient-specific Guard evidence. Until then, none of these three benchmarks satisfies a production accuracy or coverage decision gate.
