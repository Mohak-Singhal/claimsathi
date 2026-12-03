# ClaimSathi — Public Phase 2–4 sources, synthetic development bills and independent-review handoff

Date: **2026-12-01** | Primary OCR: **Superlinked SIE Docling** | Release status: **NOT PRODUCTION CERTIFIED**

## What was actually obtained and verified

Seven official public PDFs were downloaded or copied from an already SHA-256-pinned source, then verified locally by **exact bytes SHA-256, PDF magic, pdfinfo page count and (for insurer documents) the actual printed UIN**. All public PDFs remain **in Git-ignored `work/public-phase2-4/originals/` with 0600 file permissions**; none is copied into Git or sent to SIE. The source registry, containing only metadata, URLs, hashes and legal/use limitations, is `data/policies/public-reference-registry-2026-12-01.json`.

| Public source | Verified pages | Intended use |
|---|---:|---|
| HDFC ERGO my:Optima Secure legacy, UIN HDFHLIP25041V062425 | 53 | Exact historic policy edition, non-executable clause references |
| HDFC ERGO my:Optima Secure 2026, UIN HDFHLIP26058V082526 | 69 | Version-isolation checks; **no legacy rule inheritance** |
| Star Family Health Optima 2026 wording, UIN SHAHLIP26046V092526 | 44 PDF pages (43 printed policy pages plus cover) | Exact insurer/version isolation; **no HDFC financial rules** |
| Star Comprehensive 2026 wording, UIN SHAHLIP26044V092526 | 48 | Additional UIN-isolation and policy-document example |
| Star Family Health Optima 2026 customer information sheet | 17 | Cross-check policy identity and terminology; not schedule benefits |
| CGHS revised rate list effective 13 October 2025 | 331 | **Government-source terminology only** |
| AB PM-JAY HBP 2022 package master | 203 | **Government-source package terminology only**, not contemporary private insurance reimbursement rates |

The three already-supported policy editions exactly matched the pre-existing `data/policies/manifest.json` URLs, SHA-256 values and UINs. The Star FHO local PDF has a separate cover page, so PDF page count 44 differs from 43 policy pages printed inside; both are recorded rather than silently conflated.

### Extracted code references

Offline parser `scripts/prepare-phase2-4-public-references.js` extracted **1,988 candidate CGHS treatment/investigation codes** and **943 candidate PM-JAY HBP procedure codes**. Every candidate carries its source ID, original PDF page and original source file SHA-256. The output is `work/public-phase2-4/public-terminology-v1.json`. **Prices were discarded**, and every candidate has `human_label_reviewed:false`, `private_insurer_rate:null` and no coverage assertion. These are *unreviewed automated text-extraction candidates*, not a validated taxonomy or insurer tariff.

### Newly generated original fictional Indian bills

`scripts/build-phase2-4-fictional-indian-bills.py` created 36 explicitly fictional, locally rendered itemized Indian-style hospital-bill PNGs under `work/public-phase2-4/synthetic-indian-bills-v1/`, with exact image SHA-256s and deterministic source-linked arithmetic in `synthetic-ground-truth.json`. Totals: **288 generated charge rows** and **144 generated named financial summary fields**. All monetary rates are invented; they are not CGHS/PM-JAY tariff amounts or insurer benefits. The synthetic source descriptions use short, source-linked terminology candidates, split into **Section A/B itemized charges** without assuming medical subcategories. Every invoice's balance, discount and deposit arithmetic is programmatically reconciled. This is **generator-known test truth**, not human-reviewed independent gold, and has **zero real-patient information**. No hosted SIE OCR was called.

## Third-party dataset due diligence

- [Hugging Face noisy medical documents](https://huggingface.co/datasets/hmnshudhmn24/noisy-medical-document-images-ocr): public metadata advertises 1,000 synthetic medical documents (500 bills), but the dataset API/card does **not specify a clear license**. Status: **metadata catalogued; images and patient-like content NOT downloaded or sent to SIE until reuse/processor terms are verified**.
- [IndiaClaimGuard synthetic claims generator](https://github.com/AniketAslaliya/claimcourt-dataset): repository README declares **CC BY 4.0** and describes large-scale synthetic claim/fraud metadata. Status: **catalogued, not imported into claim decisions**. Generator code/outputs have not been independently verified as real bills, clinical truth or an insurer fraud-validation basis.
- CORD/SROIE receipt datasets and DocILE general-business invoices are catalogued as optional layout research, **not** Indian hospital benefit evidence. Any download or third-party model upload needs per-dataset license and usage review.

## Current independent Phase 4 prospective evaluation: preserved unaltered

- The existing `work/prospective-expense/unlabeled.json` **84-query** synthetic manifest was read and fingerprinted, **not modified or automatically labeled**.
- Private readiness manifest `work/public-phase2-4/blind-review-readiness-v1.json` records that **0 externally verified primary reviewers, 0 verified adjudicators, 0 independent gold labels, and 0 frozen model predictions** exist in this workflow.
- DO NOT use the 36 newly generated OCR bills or 2,931 extracted government terms as *new blind labels* for that already frozen development process. The 84-case manifest evaluates **terminology top-1**; the new 36-bill suite is a separate **OCR and arithmetic development** fixture.
- Phase 4 historical hosted expense top-1 remains **37/42 = 88.1%**, **below 95%**. Existing source-linked rule-contract recall@5 **36/36** is a different, narrower metric. The independent Phase 4 acceptance gate stays **open**.

## Actual human tasks required to finish the remaining Phase 2–4 gates

### Phase 2: qualified insurer-rule interpretation

Assign a qualified health-insurance claims/policy specialist to independently check the **nine non-executable HDFC legacy review contracts** in `data/policies/financial-rules-legacy.json` against the SHA-pinned official legacy PDF. They should record, for each contract: source UIN/edition/clause/printed page; schedule-dependent elections; waiting-period/room/ICU/deductible/copayment precedence; ambiguous or conflicting terms; specific exception facts needed; and the **signed approval or rejection of an illustrative rule interpretation**. Never turn contracts into executable insurer payout rules based solely on extracted text. An individual's policy schedule, endorsements, benefits already consumed and medical facts remain required for actual claims.

### Phase 3: independent evidence / document authenticity

Use an actual hospital-billing specialist or authorized verifier for original bill copies and a separate qualified insurance reviewer for policy wording. Verify individual identity and professional qualification outside this app (not by self-attestation or made-up reviewer IDs). Obtain required processing consent and confidentiality/data agreements before sharing real records. Preserve original document source hash, exact anchored text, reviewer decision, dissent, signed review date and provenance. The app's existing `source-evidence` human acknowledgments alone **do not authenticate qualifications**.

### Phase 4: blind terminology evaluation

Recruit **at least two independent, appropriately qualified primary annotators and one separately qualified adjudicator**, verify their actual identities/competence and permissions, and explain the taxonomy **before** showing them the 84 queries. Create an actual pseudonymous roster in the protected working area; do not use fictional people. The existing Phase 4D tool assigns 256-bit bearer-token packets to the actual roster while keeping third-review templates sealed. Store reviewers' independent categories/justifications separately and adjudicate conflicts without exposing primary decisions. Authenticate the signed review process externally; the local bearer token alone is not a credential.

Only **after** all blind labels are completed and independently verified, freeze the label commitment and code/catalog/model fingerprint using the existing CLI. The inference command receives **only the label-free frozen manifest**, not gold categories. Run hosted SIE on the frozen synthetic queries within a separately authorized per-run credit budget and preserved request ledger, then score **all 84 including failures and abstentions**. Observed 95% on 84 queries requires **at least 80/84 correct**; a credible independent acceptance must also consider confidence bounds, sample representativeness, reviewer qualification and a newly collected holdout. Reusing a benchmark exposed to development cannot qualify.

```sh
# Human roster needed: use at least 3 *actual, independent, verified* reviewers
node scripts/reviewer-assignments.js assign \
  work/prospective-expense/unlabeled.json \
  work/prospective-expense/actual-reviewed-roster.json \
  work/prospective-expense/new-assignment-private

# Collect and adjudicate real reviews with scripts/reviewer-assignments.js
# (see .relay/specs/.../phase4d-reviewer-workflow.md for all modes)

# Freeze only after valid reviewer annotations exist:
node scripts/prospective-expense-eval.js freeze \
  work/prospective-expense/unlabeled.json \
  work/prospective-expense/real-independent-annotations.json \
  work/prospective-expense/new-frozen.json

# Hosted SIE infer is NOT run in this handoff:
node scripts/prospective-expense-eval.js infer \
  work/prospective-expense/new-frozen.json \
  work/prospective-expense/new-predictions.json

node scripts/prospective-expense-eval.js score \
  work/prospective-expense/new-frozen.json \
  work/prospective-expense/new-predictions.json \
  work/prospective-expense/real-independent-annotations.json \
  work/prospective-expense/new-score.json
```

All paths in this example are **future artifacts not yet present**. Do not run paid SIE inference before obtaining labels and verified processing authority. The remote provider's data-handling and billing terms must separately authorize any materials transmitted.

## Offline reproduction and no-overwrite rules

```sh
# Requires already verified publisher PDF originals in ignored work/ as above:
npm run research:public-phase2-4 -- v2   # creates new version only

# A new fictional image fixture version requires a deliberate new output path.
# The generator intentionally refuses to overwrite synthetic-indian-bills-v1.
npm run research:fictional-indian-bills

node --test test-phase2-4-public-data.js
npm run verify
npm run security:verify
npm run phase4:gate -- --manifest work/prospective-expense/unlabeled.json
```

**The final Phase 4 gate is expected to exit code 2 until genuine independent review and held-out SIE evidence exist.** It must not be set green using synthetic model mocks, arbitrary self-declared names, OCR-derived labels or public tariff prices. Phase 1 production approval remains separately BLOCKED.
## Reviewer recruitment and approval handoff

A blank, **unsigned** seven-role intake form is saved privately at `work/public-phase2-4/independent-reviewer-intake-v1.json`. No reviewer identities, credentials, annotations or release signatures have been created. It requires a Phase 2 policy/financial specialist, Phase 3 source-bill verifier, two independent Phase 4 primary annotators, a distinct adjudicator, an external evaluation approver and a privacy/vendor processing approver. The operator should resolve role independence/conflicts rather than treating bearer tokens as professional credentials.

For finding qualified reviewers, use the [Insurance Institute of India certificate information](https://www.insuranceinstituteofindia.in/web/guest/certificate) to evaluate appropriate **health-insurance education** and the [IRDAI regulator](https://irdai.gov.in/) or current TPA regulator directory to verify an organization's status. Neither membership nor a course title alone establishes a person's current competence, independence, affiliation, legal permission or willingness to review. Do not email actual patient images, original patient identifiers, TPA-issued documents or confidential policy schedules during recruitment.

Suggested outreach message to send only to a genuinely selected professional, without attaching patient information:

> We are developing ClaimSathi, a source-linked Indian hospital-bill and health-insurance research prototype for a Superlinked hackathon. We are looking for an independently qualified reviewer to validate a set of **synthetic** policy/expense terminology cases, document source references and unresolved issues. We need professional qualification verification, a confidentiality/independence declaration and independently recorded decisions before any model evaluation. The results are not insurer approvals or patient-claim adjudication. Could you confirm whether your expertise and availability fit this review scope, and what conditions/fees would apply?

After genuine external reviewers accept the engagement, fill the private intake record, establish secure access and attribution, and only then create actual reviewer-assignment packets using the existing Phase 4D CLI. Do not reuse the 84 unlabeled queries in model tuning, ask the same model to invent the gold labels, or send them to SIE before the label commitment is frozen.