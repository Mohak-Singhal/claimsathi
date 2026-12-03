# Fictional OCR benchmark — December 2, 2026

## Scope and provenance

This benchmark contains 40 generated Indian-style hospital invoices across ten challenge strata, with 44 physical page images. It covers clean text, low-resolution pages, rotation, dense columns, mixed Hindi and English labels, multipage documents, repeated items, discount/tax decimals, absent or contradictory totals, and dense financial tables.

The corpus is wholly fictional and generated from a fixed seed. Gold labels live in `data/evals/hackathon-ocr-v1/gold/`; raster inputs live in the separate `inputs/` directory. The generator is create-only and records each page SHA-256. The labels are authored by the same generator, not independently annotated. These results measure software behavior on this synthetic fixture and do not establish hospital-bill accuracy.

Manifest SHA-256: `1a1a8314297285e17c91cfa46c5004249e98c81e9fb5c3e22e9b9a3303aa9141`.

## Paired model comparison

All three models processed the same 44 source pages. Tesseract 5.5.1 (`eng`, page segmentation mode 6) ran locally. `zai-org/GLM-OCR` and `docling:ocr` ran through Superlinked SIE's official endpoint. The SIE runner quoted every model/page pair before dispatch, validated the source SHA-256 hashes, enforced the explicit $19 operator cap, and stored request receipts with the outputs. The full run used 44 page requests per hosted model (88 total).

| Measure | Tesseract local | GLM-OCR via SIE | Docling via SIE |
|---|---:|---:|---:|
| Exact description + amount rows (TP / FP / FN) | 253 / 3 / 3 | 256 / 0 / 0 | 240 / 16 / 16 |
| Raw row precision / recall / F1 | 98.83% / 98.83% / 98.83% | 100% / 100% / 100% | 93.75% / 93.75% / 93.75% |
| ClaimSathi parser row F1 | 96.66% | 100% | 90.36% |
| Exact monetary fields (quantity excluded) | 483 / 487 (99.18%) | 487 / 487 (100%) | 471 / 487 (96.71%) |
| Same-line visible cells | 560 / 564 (99.29%) | 564 / 564 (100%) | 542 / 564 (96.10%) |
| Exact explicitly printed totals | 34 / 38 (89.47%) | 38 / 38 (100%) | 27 / 38 (71.05%) |
| Three-way total classification | 36 / 40 (90.0%) | 40 / 40 (100%) | 29 / 40 (72.5%) |
| Unresolved invoice rate | 6 / 40 (15.0%) | 0 / 40 (0%) | 15 / 40 (37.5%) |
| Human-review holds | 40 / 40 | 40 / 40 | 40 / 40 |
| End-to-end OCR latency, p50 per invoice | 550.5 ms | 1,342.5 ms | 4,062.5 ms |
| SIE credits actually debited in the paired run | 0 | 1,100 | 8,184 |

The raw row score is an exact description-and-amount match. The ClaimSathi score runs the OCR text through the layout parser and verification pipeline, so it measures a separate product-path stage. Monetary-field scoring checks expected source cells; visible-cell association is a same-line text proxy, not coordinate-based visual grounding. The printed-total score counts only invoices with an explicit printed amount; the three-way classification includes totals that are missing or contradictory.

GLM-OCR improved raw row F1 by 1.17 percentage points and ClaimSathi pipeline row F1 by 3.34 points over Tesseract on this generated set. It also improved printed-total accuracy by 10.53 points. Its p50 OCR latency was 792 ms slower than local Tesseract. Docling underperformed Tesseract on each overall extraction measure shown. In particular, it produced no item rows recognized by ClaimSathi's parser for the rotated stratum, and failed explicit total classification in the mixed Hindi-English stratum. This evidence does not support using Docling as the automatic second pass for this task; disputed values should remain held for review unless a targeted future evaluation shows otherwise.

## Results by difficulty

Each row below contains only four invoices, so per-stratum rates are descriptive rather than statistically stable. `TP/FP/FN` refers to the raw exact description-and-amount row score; `total class` is correctly classified missing, matching, or conflicting printed total invoices out of four.

| Stratum | Tesseract rows; total class | GLM-OCR rows; total class | Docling rows; total class |
|---|---:|---:|---:|
| Clean | 32/0/0; 4/4 | 32/0/0; 4/4 | 32/0/0; 4/4 |
| Low resolution | 23/0/0; 4/4 | 23/0/0; 4/4 | 23/0/0; 3/4 |
| Rotated | 20/0/0; 4/4 | 20/0/0; 4/4 | 4/16/16; 4/4 |
| Dense columns | 23/1/1; 4/4 | 24/0/0; 4/4 | 24/0/0; 4/4 |
| Mixed Hindi-English | 24/1/1; 0/4 | 25/0/0; 4/4 | 25/0/0; 0/4 |
| Multi-page | 27/1/1; 4/4 | 28/0/0; 4/4 | 28/0/0; 2/4 |
| Repeated items | 31/0/0; 4/4 | 31/0/0; 4/4 | 31/0/0; 2/4 |
| Discount/tax decimals | 32/0/0; 4/4 | 32/0/0; 4/4 | 32/0/0; 4/4 |
| Missing/conflicting totals | 20/0/0; 4/4 | 20/0/0; 4/4 | 20/0/0; 2/4 |
| Difficult financial table | 21/0/0; 4/4 | 21/0/0; 4/4 | 21/0/0; 4/4 |

## ClaimSathi extraction and verification behavior

The layout parser reconstructs rows from detailed whitespace-separated financial headers, including quantity, rate, discount, tax, and amount. It retains the original OCR line and page anchor. When OCR punctuation prevents reliable cell parsing, it marks the row unresolved instead of guessing. Split printed total labels and amounts are associated only when an explicit recognized total label is followed by an amount line; an unlabeled footer amount is not accepted as a printed total. Slash-separated bilingual labels remain review-suggested.

Every invoice was routed to human review in all runs. A zero unresolved-invoice rate for GLM-OCR means the benchmark parser found no unresolved extraction on this synthetic fixture; it does not mean the claim is approved or safe for automatic submission. Arithmetic agreement is not proof that OCR recognized each number correctly. No insurance coverage, eligibility, or payable decision was made by these scores.

## SIE spend and provenance

The clean paired run quoted and debited 9,284 credits: 1,100 credits for GLM-OCR and 8,184 for Docling. Three earlier partial attempts each completed one GLM-OCR page before stopping, debiting 25 credits apiece; a pre-dispatch failed attempt made no inference request. Total actual spend for this benchmark task, including those partial attempts, was 9,359 credits. At SIE's published conversion of 100,000 credits per US dollar, that is $0.09359 total ($0.09284 for the completed paired run and $0.00075 for partial attempts). The full task spend remained below the authorized $19 cap. See the [SIE Serverless FAQ](https://superlinked.com/docs/cloud/faq) for the credit conversion.

The paired output, per-model OCR text, page hashes, model identifiers, latency, quoted/debited credits, and request receipts are under `data/evals/hackathon-ocr-v1/sie-runs/20261202-paired-run-6/`. The run comparator checks source identity but cannot independently attest that a provider served the declared model; provider receipts are retained with the output. Other partial-attempt progress records remain in adjacent run directories and are included in the cumulative spend above.

## Reproduction

Validate the fixed corpus and regenerate the local baseline without hosted calls:

```sh
node scripts/evaluate-hackathon-ocr-benchmark.js --verify
node scripts/evaluate-hackathon-ocr-benchmark.js --local-ocr
node --test test-hackathon-ocr-benchmark.js
```

The paid paired-run tool requires both explicit `--confirm-paid-sie` and `--max-usd`, quotes all pages before dispatch, refuses a cap above $19, checks cumulative prior debits, and writes only to a new directory under `data/evals/hackathon-ocr-v1/sie-runs/`. The completed source results are scored with:

```sh
node scripts/evaluate-hackathon-ocr-benchmark.js --compare-runs \
  data/evals/hackathon-ocr-v1/local-tesseract-results.json \
  data/evals/hackathon-ocr-v1/sie-runs/20261202-paired-run-6/glm-ocr.json \
  data/evals/hackathon-ocr-v1/sie-runs/20261202-paired-run-6/docling-ocr.json
```

An imported run must declare the exact manifest SHA-256, model identifier, each invoice ID, OCR text, and ordered physical-page hashes; it may also include latency and quoted/debited credits. The evaluator records aggregate metrics in the run's `score_summary` and paired comparison JSON.

## Verification

- `node scripts/evaluate-hackathon-ocr-benchmark.js --verify`: passed; all 40 invoices, 44 page hashes, and gold records validated.
- Local Tesseract baseline was regenerated after the parser/scorer corrections with no hosted calls.
- Paired SIE run completed 88/88 page requests; the source hashes and per-page receipts are preserved.
- Focused OCR/parser tests passed after adding bilingual total-label and split-label/amount handling regressions.
- `env -u SIE_API_KEY -u SIE_BASE_URL -u SIE_API_KEY_FILE npm run verify`: passed, including syntax checks, ESLint, 759/759 tests, 16 deliverable specs, 229 offline insurance assertions, all 16 synthetic intake challenges, and the prospective evidence verifiers. The environment variables were unset to prevent tests from dispatching hosted inference.

## Limits

This is a generated vector-art corpus rendered to PNG, not a blind set of real or independently authored hospital bills. It does not establish performance on handwriting, camera glare, folds, real-world cropping, varied hospital form designs, or expert-reviewed Hindi text. Four invoices per difficulty stratum are too few for reliable population estimates. The same generator authored gold labels and inputs. Treat the measured GLM-OCR gains as evidence for this fixture and a reason to continue validation, not a real-world accuracy claim or insurance outcome. No additional hosted model was run; the paid comparison covered the primary GLM-OCR candidate and Docling challenger only.
