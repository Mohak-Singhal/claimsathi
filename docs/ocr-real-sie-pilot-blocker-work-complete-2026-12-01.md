# ClaimSathi — completed local real-SIE pilot blocker work and external handoff

**As-of:** 2026-12-01
**Status:** LOCAL_TECHNICAL_PREPARATION_COMPLETE; PAID_HOSTED_PILOT_NOT_AUTHORIZED_UNTIL_DOCUMENTARY_GATES_PASS
**Fresh SIE hosted image uploads / paid extraction requests:** **0 / 0**
**Current pilot credits used:** **0 out of 1,000 authorized maximum**

## A. User-approved scope preserved

The current user explicitly approved up to 1,000 credits for paid SIE OCR on at most **two appropriately de-identified** financial excerpts, conditional on completed privacy clearance, documented source-data rights, and provider billing reconciliation. The frozen pilot plan remains `work/ocr-upgrade/real-sie-pilot-v1/conditional-plan-v1.json`, SHA256 `8e4a63a1de40a0ae414e3d2a63b7fa30bd9d4806483d23c99f78dd3112fb63a6`. Source case IDs: `finance-excerpt-01` and `finance-excerpt-04`. Maximum paid inference: two models, four calls, 250 credits per call, 1,000 aggregate. This is a **budget ceiling**, not actual credits already used.

No raw patient screenshot may be uploaded, and no selected real crop can be sent until the conditions pass. Never swap inputs or silently reinterpret earlier single-reader labels as independent.

## B. Local blocker tasks completed in this follow-up

1. Reopened the exact two images from the ignored private staging folder and visually inspected the candidate table crops again. Both exact source SHA-256 hashes matched the frozen plan; decoded PNG image metadata was empty. No obvious direct patient identifier is visible in these **specific table-only crops**. The earlier local pattern screen also found no triggered indicator classes. This is technical review, **not signed independent privacy clearance**.
2. Searched the user-provided original source directory and its adjacent original Git checkout for rights documents, consent, license, provenance or processing approval. **No such documentation was present** in that inspected location; the 22 PNG screenshots were not tracked by Git in the original checkout. That absence does not prove the data is unlawful, only that the required rights cannot be substantiated from the available files.
3. Authored a **single-assistant draft, NOT independent gold**, for all **26 visible rows** and eight visible financial summary labels on the two selected table crops, privately in `work/ocr-upgrade/real-sie-pilot-v1/single-reader-visual-transcription-draft-v1.json`. It preserves missing fields as null, does not invent discount/tax/rate fields, and cannot stand in for blinded experts.
4. Ran exact-integer-paise arithmetic audit `work/ocr-upgrade/real-sie-pilot-v1/local-draft-arithmetic-audit-v1.json`: the first excerpt's visually read charge rows sum to **₹591,269.19**, while its printed gross reads **₹591,269.00**, a **₹0.19 discrepancy requiring human pixel recheck**. Its net-minus-advance-minus-balance residual is ₹0.00. The second excerpt's visible charges sum to **₹8,530.00**, matching the printed section subtotal; the printed grand total minus paid amount minus balance also reconciles to ₹0.00. Do not silently change any printed money field; the first apparent mismatch is *unadjudicated*.
5. Generated **six create-only, private, blank external-evidence templates**: two separate blinded human bill transcriptions, distinct adjudicator packet, independent privacy crop clearance form, source owner rights consent form, and Superlinked provider billing reconciliation form. These blanks have no fake signers, approvals, dates or settled charges. In `work/ocr-upgrade/real-sie-pilot-v1/` under names `blind-reviewer-a-BLANK-v1.json`, `blind-reviewer-b-BLANK-v1.json`, `blind-adjudicator-BLANK-v1.json`, `privacy-clearance-BLANK-v1.json`, `data-rights-BLANK-v1.json`, `provider-billing-BLANK-v1.json`.
6. Authored ready-to-send provider support, data owner, privacy reviewer, independent annotation reviewer messages in `docs/ocr-real-sie-external-review-and-support-requests-2026-12-01.md`. **No messages were sent**. No authorized recipient/inbox was connected for action.
7. Created `scripts/check-ocr-real-sie-external-gates.js`, a read-only, fail-closed human-evidence preflight. Ran it. The create-only metadata result `work/ocr-upgrade/real-sie-pilot-v1/external-gates-preflight-v1.json` reports the five real outstanding evidence classes, not a fake PASS. Even after documents are filled, this code can at most report `READY_FOR_MANUAL_EVIDENCE_AUDIT_ONLY`, never paid execution permission.

## C. Current, official provider facts verified from public documentation

- The SIE console's **Usage & billing → Export CSV** is the correct path to check previous request charges; **Overview / Usage & billing → Credit balance** shows remaining credits. The exported usage and settled debit must be matched with the older failed LightOn public-source extraction, which returned `ProvisioningError` and no debited-credit field. Account login is required; the local SIE SDK does not expose a documented billing reconciliation method. See https://superlinked.com/docs/cloud/faq .
- Official SIE data-handling text says real-time requests are not logged as prompt/output and are not used for model training; nonetheless compute-provider infrastructure **can retain request/response payloads for up to seven days**, and there is **no zero-data-retention promise**. See https://superlinked.com/docs/cloud/data-handling .
- SIE Relay may serve extraction through another inference provider. Before any medical data transfer, independent data-rights/privacy approval must consider that and either explicitly cover it or **disable relay**, using SIE organization **Settings → SIE Relay**, or supported per-client `remote: "forbid"`/`X-SIE-Remote: forbid` (supported-model dependent). If a model requires relay and relay is forbidden, **stop**, do not silently permit third-party transfer. See https://superlinked.com/docs/cloud/sie-relay .
- SIE support address: **support@superlinked.com**. The ready-to-send support message requests the precise final LightOn charge and current balance, without patient data or secrets.
- Existing settled hosted experiments remain **historical**, separate from this new cap: one two-real-crop Docling trial reported 372 credits charged; a public CGHS test reported 211 confirmed credits for successful calls and one **unknown** charge for failed LightOn. No new provider billing was observed in this follow-up.

## D. Documentary blockers impossible to self-certify

| Gate | Owner / concrete artifact | Verified state |
|---|---|---|
| Independent pixel-level medical-image privacy signoff | Qualified privacy reviewer; signed report against exact two crop SHA-256 values | **Missing** |
| Rights to use original hospital bills via SIE, including compute retention and third-party relay/transfer | Authorized source data owner; license/consent and permitted-processing evidence | **Missing** |
| Prior LightOn charge reconciliation and available credits | SIE usage CSV / support + actual account owner signoff | **Missing** |
| Two blinded medical-billing transcriptions | Two distinct human reviewers, separately signed and locked | **Missing** |
| Distinct adjudication, including ₹0.19 source discrepancy | Independent third human adjudicator | **Missing** |

After these are actually received and verified by real people, the frozen two-input scope can advance to **nonbillable exact-image provider quotes**, then the max-four-call staged inference with real per-call reservation/ledger and no retries. Do not execute the older synthetic-only Phase 5 runner on real patient data. The 2-crop experiment never establishes a statistical real-world production pass.

## E. Execution status

- Local two-image redaction/metadata/integrity preflight: PASS.
- Independent human privacy and legal permission: **not done**.
- Source rights/consent evidence found in supplied directory: **none**.
- Independent gold transcriptions/adjudication: **not done**, blanks and single-reader draft prepared.
- Provider billing reconciliation: **not done**, support request and exact console path prepared.
- Provider SIE paid inference: **0 new calls**, **0 new debits observed**.
- Production hospital-invoice acceptance: **NOT VERIFIED**.

**Conclusion:** Every locally executable low-risk unblocker we could complete has been performed; signing independent rights/privacy declarations, providing a billing export/statement, and actually processing the medical crops cannot legitimately be performed on behalf of the relevant external owners while their evidence is absent.
