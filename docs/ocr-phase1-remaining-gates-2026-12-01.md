# ClaimSathi — Remaining Phase 1 acceptance work (2026-12-01)

**State:** Phase 1 engineering model discovery and the three-call public medical-rate-page benchmark were completed previously. This follow-up directly checked the two remaining gates and implemented a fail-closed real-invoice intake/scoring route. **Formal real-world hospital-invoice acceptance is still BLOCKED by external data provenance/permissions and the unverified LightOn hosted deployment.** No genuine patient bills were downloaded, analyzed, transferred or sent to a cloud provider in this iteration. **No new paid inference calls were made.**

## 1. Genuine Indian hospital invoice corpus — research and objective blockers

| Potential source | Evidence actually checked | Decision |
|---|---|---|
| `Aaryap1/ClearBill` | README describes one redacted real Indian case and 63 extracted lines, but the current repository root lacks its README-described `04_test_bills` directory; the public GitHub repository metadata has no detected license. | **Not usable** as an authorized, independent, fully labeled invoice corpus. |
| `artivaticai/av-hackathon-2` | Public README says approximately 29 non-PII Indian hospital bills. Repository root contains annotations/notebooks and no hospital bill image corpus; repository metadata lists no license. Its reported labels are primarily metadata (hospital, dates, MRN, total), not independently adjudicated full itemized rows. | **Not usable** to validate the 95%/99% bill-line and monetary thresholds. |
| `DeepRead/Dataset` | Public online examples include identified Indian patient bill information. No permission for hosted processing of that personal medical record was established. | **Excluded** without downloading/source processing. |
| EkaCare public medical-records evaluation | Expert-reviewed and PII-redacted Indian prescriptions/lab reports. | Legitimate medical context, **not invoice labels**. |
| Existing authentic CGHS 2025 tariff and IndicDLP data | Public government medical tariff page and authentic Indian-language text blocks, benchmarked in previous turns. | Real-source **diagnostics** completed, **not genuine patient hospital invoices**. |

Relevant publicly inspected sources: https://github.com/Aaryap1/ClearBill ; https://github.com/artivaticai/av-hackathon-2 ; https://huggingface.co/datasets/DeepRead/Dataset ; https://info.eka.care/services/advancing-healthcare-ai-evaluation-in-india-ekacare-releases-four-evaluation-datasets ; https://nta.esic.gov.in/attachments/circularfile/CGHS_rates_applicable_for_treatment_at_healthcare_organisation_English_1762758908.pdf.

### Executed corpus-readiness gate

Command executed: `node scripts/preflight-real-indian-bills.js`. Immutable, create-only report saved to `work/ocr-upgrade/phase1-real-bill-preflight-v1.json`, status:

**`BLOCKED_NO_REAL_INDIAN_HOSPITAL_BILL_CORPUS`**

Recorded blockers: `GENUINE_CONSENTED_DEIDENTIFIED_CORPUS_NOT_PROVIDED`; `INDEPENDENT_DUAL_ANNOTATIONS_NOT_PROVIDED`; `HOSTED_VENDOR_PROCESSING_PERMISSION_NOT_PROVIDED`.

The preflight did not upload documents or invoke an OCR model. `ocr-real-corpus-acceptance.js` now checks actual on-disk source and label hashes, canonical path containment, real-PDF/image content, source permission and de-identification attestation, per-file provenance, independent dual-blind annotations plus a distinct adjudicator, locked heldout status and document diversity. The offline scorer uses exact item descriptions with multiplicity, six fields, genuine source-page hashes, exact totals, and one-sided Wilson confidence bounds; failures and unreadable sources remain in denominators. **Any provided approvals must still be independently verified by qualified humans**; the code never grants clinical/production acceptance from manifest assertions alone.

New scripts `scripts/preflight-real-indian-bills.js`, `scripts/score-real-indian-bills.js`. Reproducible commands and a private manifest format: `docs/ocr-indian-hospital-bill-corpus-intake.md`. This is a usable acceptance harness **once an authorized real corpus exists**; it is not a real-world measured accuracy result today.

## 2. LightOnOCR-2-1B — provisioning and cost-resolution blocker

Previously, the controlled hosted trial on the identical public CGHS page returned `ProvisioningError` after **20,386 ms** and **no settled charge metadata** for `lightonai/LightOnOCR-2-1B`. No valid quality score was possible. Other models successfully measured that day: **Docling OCR 25/25** actual published rate rows and **186** credits, **GLM-OCR 20/25** and **25** credits, on that public page alone. Historical test report: `work/ocr-upgrade/phase1-hosted-cghs-v1.json`.

A further **read-only** authenticated model metadata + dispatch-free quotation succeeded on the **same source image**. Result: current catalogue state `available`, prior model revision `c97bd377f04481830395218fa8951df9deaba756`, input `image`, profiles `default` and `transformers`, estimated reservation **200** credits, rate book `2026-11-29-production-bootstrap-v63`. **Zero new inference calls / zero newly charged inference credits**. Evidence: `work/ocr-upgrade/phase1-lighton-readonly-recheck-v1.json`; script `scripts/diagnose-lighton-phase1.js`.

**The read-only check cannot prove the model actually provisions**, since the previous failure occurred at dispatch time. The previous failed call's final settled charge also remains unknown. The application already supports an explicit operator-pinned alternative through `SIE_OCR_IMAGE_MODEL=zai-org/GLM-OCR`, and tests demonstrate that a provisioning failure **does not silently call a second, potentially billable OCR model**. An alternate live model requires prior vendor processing authorization and an approved spending limit; neither its accuracy on actual patient invoices nor the provider's LightOn recovery is proven.

Recommended operating policy: Keep LightOn unavailable for final acceptance until the provider confirms live serving capacity and settled billing, or obtain a new explicit capped inference budget for a later health trial. Do not auto-retry a potentially charged failed request. Do not treat the model's `state: available` as runtime readiness.

## 3. Current final acceptance

- Phase 1 baseline, model discovery, cost checks: **COMPLETE**.
- Live same-image hosted comparison (Docling, GLM, LightOn attempted): **COMPLETE AS A CONTROLLED EXPERIMENT**, but LightOn remains **provisioning unverified**.
- Representative, authorized, de-identified, dual-annotated **genuine Indian hospital invoice corpus**: **NOT AVAILABLE**.
- Production level 95% item and 99% exact total financial accuracy on real hospital bills: **UNMEASURED/NOT ACCEPTED**.
- Written data-processing permission for patient documents at SIE, independent privacy review, reviewer adjudication and final QA signoff: **PENDING EXTERNAL OWNER REVIEW**.

**Bottom line:** The remaining external acceptance tasks cannot be truthfully marked complete with the currently accessible sources. The code required to validate the missing corpus is ready and fail-closed; a real authorized corpus and final hosted provider health/billing sign-off are required to complete Phase 1.
