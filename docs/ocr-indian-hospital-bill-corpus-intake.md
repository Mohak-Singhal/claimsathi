# Phase 1 — Authorized real Indian hospital-bill corpus intake

**Date:** 2026-12-01. **Status:** Data authorization and annotated genuine hospital invoices are still absent. This document defines the exact offline readiness and scoring path; it does not certify a corpus by itself.

## What was checked

The 2026-12-01 research found (a) the public Government of India CGHS medical-rate tariff, which is not a patient bill; (b) the IndicDLP OCR language dataset, which is not hospital invoices; (c) EkaCare's de-identified, clinician-annotated Indian lab reports and prescriptions, which are not itemized bills; (d) patient-bill datasets exposing personal information in public previews, excluded from hosted evaluation; (e) developer sample repositories with licensing or document-availability gaps.

Specific provenance checks on **2026-12-01**:

- The public GitHub repository `Aaryap1/ClearBill` describes a redacted real Indian bill and 63 extracted lines, but its current GitHub API root **does not include** the README-described `04_test_bills` folder and its repository API reports **no detected license**. It is not established as an authorized independent 63-row benchmark. Source: https://github.com/Aaryap1/ClearBill.
- `artivaticai/av-hackathon-2` describes approximately 29 Indian hospital bills as non-PII and provides a `clean_annotations.json` and notebooks. Its GitHub API root did **not** expose the corresponding bill image set, and the repository API reports **no detected license**. Its described primary labels cover hospital, date, MRN and total fields rather than the needed independently adjudicated *all invoice lines*. Source: https://github.com/artivaticai/av-hackathon-2.
- `DeepRead/Dataset` publicly previews an Indian medical bill with patient identity fields. No documented consent for exposing that record to this hosted OCR evaluation was established. **Do not download or send that source** just because an online preview is accessible. Source: https://huggingface.co/datasets/DeepRead/Dataset.
- `hmnshudhmn24/noisy-medical-document-images-ocr` is a potentially useful **synthetic** medical bill corpus with item labels; it is not independent genuine Indian patient invoice evidence. Source: https://huggingface.co/datasets/hmnshudhmn24/noisy-medical-document-images-ocr.

**Consequence:** Genuine real Indian hospital invoice acceptance remains **BLOCKED**; do not fabricate approved provenance or treat third-party source code's claims as documentary rights.

## New executable preflight

`npm run eval:ocr-phase1:preflight` creates `work/ocr-upgrade/phase1-real-bill-preflight-v1.json`, reporting missing corpus, consent/licence and independent annotations. It performs **zero hosted inference** and copies no raw patient data. To use a later authorized corpus: `npm run eval:ocr-phase1:preflight -- work/private-indian-ocr/manifest.json phase1-real-bill-preflight-v2`. All reports are create-only; supply a new version on subsequent runs.

The manifest must be stored **locally under ignored `work/`**, with de-identified documents and separate blinded annotations in the same protected directory. The local evaluation harness checks file size/MIME, canonical containment (including rejecting symlink escapes), SHA-256 hashes, 8-page maximum, distinct IDs/sources, original per-document permission and privacy review references, exactly three independent reviewer identities per document, physically page-linked source rows, frozen heldout status, and multiple Indian hospitals/languages/tiers/image qualities. It requires at least 300 individually distinct real documents to make a possible one-sided 95% confidence lower bound greater than 99% if all are financially correct; this is a conservative trial criterion, **not a claim that 300 documents always prove 99% accuracy**.

Even a structurally complete self-attested manifest only receives `READY_FOR_HUMAN_GOVERNANCE_REVIEW`, never an automatic production approval. Licence and consent documents require actual qualified human/legal verification, and de-identification must be assessed from original pixels and embedded document metadata, not inferred from filenames or regex checks.

## Manifest schema (illustrative placeholders only — not an authorized data source)

```json
{
  "schema_version": "1.0",
  "source_kind": "GENUINE_INDIAN_ITEMIZED_HOSPITAL_BILLS",
  "synthetic_only": false,
  "data_permissions": {"status": "APPROVED", "evidence_sha256": "<64-digit hash>"},
  "privacy_review": {"status": "APPROVED", "deidentified": true, "report_sha256": "<64-digit hash>"},
  "annotations": {"status": "DUAL_BLIND_ADJUDICATED", "protocol_sha256": "<64-digit hash>"},
  "frozen_before_inference": true,
  "split": "HELD_OUT",
  "holdout_lock_sha256": "<64-digit hash>",
  "processing": {"mode": "LOCAL_ONLY"},
  "documents": [
    {
      "id": "case_0001", "path": "images/case_0001.pdf",
      "sha256": "<64-digit hash>", "mime_type": "application/pdf",
      "expected_pages": 2, "quality": "clean_scan",
      "city_tier": "II", "hospital_type": "private", "language": "hi",
      "consent_or_license_ref": "permission_0001",
      "deidentification_review_ref": "privacy_0001",
      "annotation_a": {"reviewer": "reader_001", "path": "labels/a_0001.json", "sha256": "<64-digit hash>"},
      "annotation_b": {"reviewer": "reader_002", "path": "labels/b_0001.json", "sha256": "<64-digit hash>"},
      "adjudication": {"reviewer": "adjudicator_003", "path": "labels/final_0001.json", "sha256": "<64-digit hash>"}
    }
  ]
}
```

The example contains only one record for illustration, so it **would fail** the required coverage/size gate, and all bracketed hash placeholders must be replaced with real source hashes. Do not mark a synthetic document as genuine or invent reviewer names to pass the schema.

Each source-adjudicated private label JSON must contain `items` with every `description`, `source_page` (positive physical source page), `quantity` (string, up to three decimal places), `unit_price_paise`, `discount_paise`, `tax_paise` and `reported_total_paise` (signed integer strings), plus `stated_total_paise` (integer string). Separate A/B files can agree in content but must genuinely come from different reviewers and have different local paths.

## Offline scorer

Once a properly authorized and locked holdout has been provided, the offline scorer can compare source-hash-linked inference predictions without sending any records to cloud services:

`npm run eval:ocr-phase1:score -- work/private-indian-ocr/manifest.json work/private-indian-ocr/predictions.json phase1-real-bill-score-v1`

Every prediction must include the source `id`, `source_sha256`, `status` (`MEASURED` or a distinct failure/hold), extracted `rows` with original source page and source file digest, and `stated_total_paise`. Missing predictions and quality holds count as misses; source-page mismatches cannot validate. Metrics include multiset-aware exact line matching, all six fields, exact sums, exact final amounts, and Wilson lower confidence bounds. The output is a **local metadata-only report without line descriptions or patient identity fields**. The score never grants production approval without externally adjudicated labels, processing rights, settled provider billing and expert sign-off.

## Still required from a legitimate data owner

Obtain at least an appropriately diverse genuine hospital-invoice source with data-use authorization, a de-identification/retention policy, and two independent blinded reviewers plus adjudication. Clinical and financial fields can remain needed, but personal identifiers and embedded metadata need independent privacy review. If only raw non-de-identified patient bills are offered, do not submit them to Superlinked until contractual processing and security authorization has explicitly been approved.
