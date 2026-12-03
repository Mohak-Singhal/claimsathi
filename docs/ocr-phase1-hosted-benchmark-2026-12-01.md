# ClaimSathi — Phase 1 live OCR comparison (public Indian medical pricing)

**2026-12-01. Branch:** `claimsathi/insurance-intelligence` (uncommitted; all pre-existing user changes preserved). **Classification:** a fresh actual hosted OCR diagnostic, **not** an Indian patient-invoice accuracy benchmark or production sign-off.

## Source and evaluation method

- Genuine **Government of India CGHS 2025 tariff PDF** (official 331-page public medical-rate schedule), source: https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf. Original source SHA-256: `85a56151184d0862a3be8cf61f1020286a9966bddd88d06328b1216f15fd4eaf`.
- Exactly the same **180-DPI PNG image of PDF page 8** (SHA-256 `104ca0729fc1f26868307301a2bc721480a68f402b9116272a95e5b5060755f5`) was supplied to each of three actual Superlinked hosted `extract` calls. No patient images, private claims or identifiers were provided. This is a medical **tariff**, not a real itemized bill.
- Original page 8 has 25 source service-code rows `LB022`–`LB046`, with **75 INR amounts** in non-NABH/NABH/super-speciality rate columns. Human-transcribed labels are fixed in `scripts/evaluate-indian-cghs-rates.js`; they were **not independently adjudicated by two reviewers**.
- Metric: exactly match the source code and all three monetary tokens from the same OCR table line. Accept HTML/Markdown/flat text if recoverable from the output itself; never fill missing cells from the original known rates, arithmetic, or similar rows. Ambiguous/duplicate code rows and 4-token monetary groups abstain. Source codes with `O` vs `0` are **not silently corrected**.
- Same-image local Tesseract control uses **the same scorer** and PNG; the earlier 220-DPI OCR benchmark is retained separately. Born-digital native PDF `pdftotext` is only a distinct reference control, not a comparison on raster input.

## Actual hosted results

| Model | Outcome | Exact printed code + three-rate rows | Exact INR monetary cells | Wall-clock latency | Provider-reported credits debited |
|---|---|---:|---:|---:|---:|
| **docling:ocr** | Successful | **25/25 (100%)** | **75/75 (100%)** | **15,016 ms** | **186.000000** |
| **zai-org/GLM-OCR** | Successful; five rows missing one rate column | **20/25 (80%)** | **60/75 (80%)** | **3,734 ms** | **25.000000** |
| **lightonai/LightOnOCR-2-1B** | **ProvisioningError**, no OCR output; no valid accuracy score | N/A | N/A | **20,386 ms** until error | **Unknown** |
| Local **Tesseract PSM3** | OCR control, no hosted request | **11/25 (44%)** | Scored in local JSON | See local report | **0** |
| Local **Tesseract PSM6/11** | OCR controls, no hosted request | **0/25** | Scored in local JSON | See local report | **0** |
| Native `pdftotext -layout` | Born-digital PDF control | **25/25 (100%)** | **75/75 (100%)** | Not directly comparable | **0** |

Docling's OCR text has all 25 source codes, service descriptions and three monetary rate columns on a single line. GLM's output visibly drops the third rate for codes **LB022–LB026**, rather than producing an alternative amount; its other 20 rows match exactly. Do not classify LightOn's failed provisioning as a verified recognition error or as evidence that its quality is inferior.

## Credit control and audit

The experiment uses pre-dispatch model metadata, `SIEClient.estimate` on the **exact image input + matching params**, and sequential `SIEClient.extract` calls. Hard caps built into the script are **250 credits per request** and **420 credits aggregate reserved**. Model preflight quoted Docling **186**, GLM **25**, and LightOn **200**; total pessimistic quoted ceiling **411 credits**. The script logs an audit checkpoint **before each potentially chargeable call** to guard against missing/failed result reporting, and refuses to overwrite a prior run.

Actual SDK usage metadata confirms **211.000000 credits charged for the two successful models** (25 + 186). The failed LightOn request returned no settled billing metadata, so the **total actual cost is not fully known**; it must **not** be reported as only 211 or as zero for LightOn. The documented estimator quote capped the LightOn request at 200 credits, but the billing record was unavailable to this script. There was **no retry** of the failed model and **no extra hosted structured extraction**. The cap is enforced against planned reservations, not a statement of independently audited settlement.

Run log: `/tmp/claimsathi-phase1-hosted-cghs-v1.log` (Mac environment). Evidence files under ignored local `work/ocr-upgrade/`: `phase1-hosted-cghs-v1.json` (fully scored structured output and billing metadata); `phase1-hosted-cghs-v1.md` (readable summary); `phase1-hosted-cghs-v1.ledger.jsonl` (per-request pre/post-dispatch audit); `phase1-hosted-cghs-v1-texts/` (raw public government OCR output, source SHA bound); `phase1-local-controls-v1.json` (same-image local and native controls). All written as create-only mode 0600. No source bytes or frozen historical benchmark were modified.

Reproduction commands: `node --test test-ocr-phase1-hosted.js` for no-network scorer/cap tests; `npm run eval:ocr-phase1:local` for the separate create-only local reference; **hosted reruns consume provider credits** and require a new output version plus a fresh approved budget (`npm run eval:ocr-phase1:hosted -- phase1-hosted-cghs-v2`). Do not rerun the LightOn request automatically while its previous settlement remains unknown.

## Accuracy acceptance and next step

**Engineering Phase 1 live comparison: EXECUTED** against one authentic Indian medical-tariff page; model quality is measurable for two models; third model is provider-unavailable. **Full real Indian hospital-bill Phase 1 acceptance: NOT COMPLETE.** One government rate sheet cannot establish performance across Indian hospitals, patient invoices, camera photos, low-quality scans, handwriting or Indian-language bill forms. Neither provider recommendation nor 100% on a single benchmark page demonstrates production 95%+ line recall or 99%+ exact invoice totals. The frozen four-document synthetic holdout remains 75% recall.

Candidate real-invoice datasets indexed publicly may include unredacted patient PII and lack proven usage rights. The team needs a properly licensed/consented, de-identified, independently labeled genuine Indian invoice corpus and approved model/vendor processing terms. Details in `docs/ocr-indian-hospital-bill-corpus-readiness.md`. Do not treat publicly indexed patient records as authorized hosted-inference inputs.

## Final regression and operational follow-up

The full `npm run verify` after adding the hosted benchmark/scorer/local control completed **335/335 tests with 0 failures**, plus the deliverable verification and **229** insurance-intelligence assertions across 38 scenarios. Log: `/tmp/claimsathi-phase1-hosted-final-verify.log`. The security suite completed **47/47 passing**; log: `/tmp/claimsathi-phase1-hosted-security-final.log`. `git diff --check` passed. Nothing was committed, and frozen evaluation inputs or old reports were not overwritten.

After LightOn's 20.4-second ProvisioningError, a **read-only** model metadata recheck still listed `lightonai/LightOnOCR-2-1B` as `state: available`, with image input and the previous revision. This confirms that catalogue availability **does not guarantee actual inferencing capacity**. It does **not** mean LightOn was correctly evaluated. No repeat LightOn inference or additional paid request was made.
