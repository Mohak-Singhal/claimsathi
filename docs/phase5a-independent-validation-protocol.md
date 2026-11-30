# Phase 5A — independent OCR validation protocol and external sign-off

**Current state:** PREPARED FOR EXTERNAL REVIEW; NOT INDEPENDENTLY VALIDATED. Engineering-generated synthetic documents and their labels are *not* independent evidence. No qualified external reviewer roster or lawful production-representative document corpus has been supplied. Do not sign or mark production accuracy approved from this document alone.

## 1. Prerequisites before handling patient or claimant documents

Obtain documented authority to process each document and its health/financial content. Confirm appropriate purpose-specific claimant consent or other valid legal basis, an approved vendor processing arrangement, encryption in transit/at rest, strict tenant isolation, access controls, retention/deletion windows, cross-border processing review where relevant, and incident/subject-request procedures. The security/privacy officer must authorize the exact hosted OCR endpoint and model IDs before real documents are transmitted. Store source files and labels only in approved encrypted storage; never commit them to Git, demo fixtures or work/ copied outside the approved environment.

No real patient document has been accessed or transmitted as part of the present synthetic evaluation.

## 2. Independent benchmark design and freeze

Have an independent clinical-billing or hospital-accounting lead, a privacy/security approver and a statistician approve a sampling plan **before** inference. Use a sufficiently large, genuinely representative benchmark covering real PDFs, multiple pages, clean/rotated/mobile photographs, mixed-language bills, hospital layouts, item quantities, money formats, discounts/taxes, and degraded scans. Capture low-resolution cases rather than silently removing them. The preliminary 95% exact line/field and 99% exact monetary reconciliation thresholds remain unchanged unless a separately documented authority approves a new threshold **before** an untouched benchmark is evaluated.

Record SHA-256 digests for immutable source bytes, exact printed page counts, an acquisition timestamp, provenance references and data-use permissions. The independent reviewers must not be the engineers who designed the synthetic generation or optimized models. Blind the annotators to model outputs and to one another.

## 3. Annotation and adjudication

Two independently qualified annotators capture, separately for each document, the source page and original wording, every line item, original description, quantity, unit cost, discount, tax, reported line total, printed statement total, and explicit uncertain or unreadable regions. Use integer paise values for numeric gold labels; do not assume insurer coverage or payable amounts. Have a third qualified adjudicator resolve discrepancies from the source. Preserve both pre-adjudication annotations, the adjudication outcome, reviewer identities, verified qualifications and conflict-of-interest records in approved auditable storage.

Freeze adjudicated labels and model/config hashes before the held-out hosted inference. Any later model or parser change invalidates this evaluation as an untouched test and requires a fresh holdout.

## 4. Report metrics without denominator manipulation

Compute exact description-aligned per-field precision, recall and F1; exact line detection precision/recall/F1; correct per-document line counts, exact item sums and exact stated totals; page-count and multi-page recall; source-quote provenance; processing failures; latency; and correction/review history integrity. Report every quality stratum separately and across the **entire original sampled population**. Rejected, held or missing low-quality documents remain in the all-strata recall and total-accuracy denominators. Report conditional accuracy on processed high-quality documents and the percentage of documents accepted only as **secondary** measures. A safety-rescan decision is not successful extraction.

Use appropriate stratified confidence intervals, prespecified minimum denominators and prospective acceptance thresholds; include confidence bounds in the external review. A four-document synthetic set cannot establish a 99% document accuracy rate. The qualified statistician must approve power and uncertainty calculations, including enough observations in minority strata.

## 5. Release criteria and signatures

Release requires ALL of the following:

- The preapproved unseen *real* benchmark meets every prespecified all-strata numeric threshold, including source provenance and no silent correction, with reviewer-approved confidence intervals.
- An independent reviewer and adjudicator sign the frozen evaluation and disclose their validated qualifications and independence.
- The organization separately verifies reviewer identities, data protection and model-vendor obligations and grants production security/privacy authorization.
- The accountable product owner explicitly approves production use of the exact model/config/parser artifact SHA-256, with a rollback plan and ongoing monitoring of degradation and abstentions.

The software can hash and summarize source/annotation records and verify numerical metrics; it cannot establish real-world reviewer credentials, independent labels, consent authority, clinical representativeness or organizational permission on its own. Until all required external artifacts exist and are verified, **independent production OCR validation is NOT VERIFIED** and no production accuracy approval may be claimed.

## 6. Current engineering evidence and reproducibility

See the most recent section of docs/phase5a-document-intelligence.md, ignored work/phase5a/final-unseen-v5.json, and the newer fresh holdout if generated. The in-repository phase5a-gate-report.js recomputes the all-strata numeric gate from per-fixture scores, separately displays eligible-quality conditional scores and rejected coverage, and always refuses to treat synthetic labels as independent production validation. A passing synthetic conditional metric does **not** override a failing all-strata gate or independently validate real-world medical bills.

**Open external dependencies:** legally authorized representative documents, preapproved sampling plan, independent verified reviewers, adjudicated gold labels, external security/privacy sign-off and accountable product approval. Do not fabricate or self-attest these.
