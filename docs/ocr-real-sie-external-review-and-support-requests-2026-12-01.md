# ClaimSathi real SIE OCR pilot — external sign-off requests

**Prepared:** 2026-12-01. **No request sent by this assistant.** These are ready-to-send drafts; they contain no patient names, original screenshots, or API secrets.

## Provider billing request — send to support@superlinked.com

**Subject:** Confirm unsettled LightOnOCR provisioning debit and SIE account balance

Hello Superlinked support,

We are auditing a previous extraction test on a **public government medical rate-page image**, not a patient document.

- Model: `lightonai/LightOnOCR-2-1B`
- Model revision reported: `c97bd377f04481830395218fa8951df9deaba756`
- Date: 2026-12-01 (see exact account usage logs)
- Observed failure: `ProvisioningError`; 20,386 ms
- Prior estimated ceiling: 200 SIE credits
- Result: no settled billing metadata in the failed response
- Our local evidence: `work/ocr-upgrade/phase1-hosted-cghs-v1.json` and `work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json`

Please confirm whether this failed request was charged, the **final settled debit in credits** (including zero if applicable), its request ID/usage-export row, and the currently available balance for our account. Please also indicate whether a further debit could be posted later. We are not asking you to rerun the failed request.

We want to run a new, separately user-approved, maximum **1,000-credit** pilot on **two de-identified billing-table excerpts**, but we will not proceed until billing is reconciled and privacy/data-rights checks pass. Please advise how to restrict hosted extraction to dedicated SIE capacity rather than SIE Relay and what retention/processing terms apply to the specific models.

Thank you.

**Do not attach patient bills or API keys.** Send the org/account identifier only through SIE's authenticated support channel.

## Data owner / authorized custodian request

**Subject:** Permission to process two de-identified Indian hospital-bill table excerpts through Superlinked SIE

We are preparing a limited, documented OCR evaluation. We propose to send only two narrowly cropped financial tables, excluding original patient-identity headers and image metadata; each file has a recorded SHA-256 fingerprint. This is a two-excerpt research/pilot purpose only, not ongoing deployment or redistribution.

Please provide written evidence establishing:
- Your authority to authorize this use and the source/consent or license for the original bills.
- Whether external processing by **Superlinked SIE Serverless** is permitted for these two specific images, including any relevant subcontractor/compute provider.
- Applicable retention, deletion, cross-border transfer and confidentiality/security constraints.
- Whether SIE Relay or other external inference partners must be disabled.
- Signed permission referencing the **exact selected excerpt hashes** from `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`.

The provider's current public data-handling documentation says compute-provider infrastructure may retain real-time request data for up to **7 days** and SIE Relay may involve another inference partner. It does **not** promise zero data retention; permission must take that into account.

No originals, personal identifiers, or unreviewed images will be transmitted while approval is pending.

## Independent privacy reviewer request

**Subject:** Two exact cropped medical billing images for SIE processing clearance

Please inspect each exact crop referenced in `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json` using the local private files; verify full pixels, not merely automated OCR patterns. Confirm absence of patient names, contact information, dates/identifiable numbers, barcodes, unique document IDs, handwritten details, signatures, and other quasi-identifiers. Verify that the image itself contains only necessary financial tables and that metadata is empty.

Fill and sign the private `work/ocr-upgrade/real-sie-pilot-v1/privacy-clearance-BLANK-v1.json` with actual reviewer identity, qualification, exact image SHA hashes, findings and supporting signed review. **Only a qualified external reviewer may sign.** Our automated pattern screen is not sufficient.

## Two blinded independent finance/medical invoice reviewers

Review the two selected images independently, without opening the assistant's provisional transcription or each other's work. Fill `blind-reviewer-a-BLANK-v1.json` and `blind-reviewer-b-BLANK-v1.json` respectively. Report descriptions, quantities, rates, discounts/taxes where actually printed, exact paise line amounts and printed financial totals. A distinct third adjudicator should resolve differences and assess any printed arithmetic inconsistency; only then freeze the adjudicated labels.

## Useful official provider references

- SIE billing and export: https://superlinked.com/docs/cloud/faq
- SIE data handling and up-to-7-day infrastructure availability: https://superlinked.com/docs/cloud/data-handling
- Opt out of SIE Relay, including `X-SIE-Remote: forbid`: https://superlinked.com/docs/cloud/sie-relay
- Account console: https://console.superlinked.com

**Safety:** The user's 1,000-credit ceiling is recorded, but privacy, data-rights and billing documentation remain absent. No medical data should be uploaded until the conditional gates pass.
