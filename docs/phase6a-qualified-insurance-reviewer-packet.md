# Phase 6A — Qualified Insurance Reviewer Packet

**Status: PENDING.** This packet inventories the current repository's policy identity guard, implemented comparison checks, clause references, non-executable financial review contracts, and evidence requirements. It is prepared for qualified human review. It contains no reviewer decision, insurer approval, or sign-off.

**Prepared:** 2026-11-30, from checked-in repository records. **Read-only source cross-check:** on 2026-11-30, the listed HDFC ERGO PDFs and Star Health-hosted PDF were opened in a browser PDF text view. The visible UIN/version labels, PDF page counts, printed page labels, and cited HDFC clause headings were cross-checked as summarized below. This checks rendered source wording/page references only; it does not verify the downloaded PDF bytes against the manifest SHA-256 values. Reviewers must independently verify source bytes and provenance before sign-off.

## Reviewer identity and qualification — complete before review

| Field | Entry |
|---|---|
| Full legal name | ______________________________ |
| Professional qualification and specialty | ______________________________ |
| License / registration number and issuing body | ______________________________ |
| Current status verified by / method | ______________________________ |
| Verification date | ______________________________ |
| Employer / organization | ______________________________ |
| Insurer, TPA, broker, or claimant relationship | ______________________________ |
| Conflicts of interest disclosed | ______________________________ |
| Identity evidence checked (type only; do not attach sensitive ID here) | ______________________________ |
| Review scope accepted | ______________________________ |

No credential, reviewer identity, insurer relationship, or independent qualification is assumed by this document.

## Review boundary

- Review the clause mapping, edition/UIN selection assumptions, schedule and endorsement dependencies, exceptions, evidence sufficiency, and whether the wording summaries accurately describe the cited pages.
- The rules below are not executable coverage or settlement logic. All financial contracts have `calculation_status: not_implemented_requires_review`; outputs for eligible, admissible, estimated-payable, and insurer-approved amounts remain `null`.
- A source URL, PDF hash, text excerpt, or claimant acknowledgment does not authenticate the uploaded schedule or establish that a policy term applies to an individual claim.
- Claimant/source crosschecks are self-attested. The application does not verify reviewer qualifications. Synthetic fixtures are demonstrations, not evidence of real coverage.
- Do not provide a claim outcome, payable amount, exclusion determination, or approval in this packet unless a separately authorized workflow and evidence standard have been agreed.

## Policy identity inventory

The manifest lists three source-identified profiles. Only the legacy HDFC ERGO profile has reviewed narrow comparison checks and financial evidence contracts.

| Profile | Exact UIN and edition | Effective dates in manifest | Manifest-listed source URL and recorded SHA-256 | Pages | Runtime status |
|---|---|---|---|---:|---|
| HDFC ERGO my: Optima Secure legacy (`hdfc-ergo-optima-secure-legacy`) | `HDFHLIP25041V062425`; legacy wording revision (UIN edition) | 2024-12-19 to 2026-04-01 | [Official wording PDF](https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf) · `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5` | 53 | `rule_profile_supported: true`; only bounded checks and review contracts below |
| HDFC ERGO my: Optima Secure 2026 (`hdfc-ergo-optima-secure-2026`) | `HDFHLIP26058V082526`; wording for policies commencing 2026-04-02 onwards | From 2026-04-02 | [Official wording PDF](https://customer-portal-assets.hdfcergo.com/documents/PolicyWordings_myOptimaSecure-76673175551.pdf) · `195eb0499db969c6789472e7f87ef1c72da110e2a8c7761ecb5add378fe964c1` | 69 | Identified only; all policy-specific calculations and coverage conclusions unsupported |
| Star Health Family Health Optima 2026 (`star-health-family-health-optima-2026`) | `SHAHLIP26046V092526`; `POL/FHO/V.26/2026` | From 2026-02-09 | [Listed wording source](https://d28c6jni2fmamz.cloudfront.net/Policy_Family_Health_Optima_Insurance_Plan_V_21_bbe089bd74.pdf) · `033d6a9576c73efc25aae29c20e97a0cc89d43e43896269a4ed64d663798a54c` | 43 | Identified only; all policy-specific calculations and coverage conclusions unsupported |

Recorded source check date for these profiles: **2026-11-30**. Source location: `data/policies/manifest.json`. Product/UIN identity does not establish an individual's active schedule, options, premium status, continuity, endorsements, or claim admissibility.

### Read-only first-party source cross-check (2026-11-30)

| Listed document | Browser-visible source checks | Page/reference cross-check | Remaining source uncertainty |
|---|---|---|---|
| [HDFC ERGO legacy wording PDF](https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf) | Browser PDF view reports 53 pages; cover identifies HDFC ERGO, my: Optima Secure and UIN `HDFHLIP25041V062425`. | Printed labels shown in the PDF view align with the contract citations: Excl03 at printed p. 30; B.2.7 at pp. 18–19; B.2.5/B.2.6 at pp. 17–18; pre/post periods at pp. 12–13 and modification clauses at p. 26; Premium Tier D.1.24 at pp. 40–41, including the Tier 2 insured/Tier 1 treatment no-copay sentence on printed p. 41. B.1.1 room/ICU provisions appear at pp. 11–12 and B.2.13 at p. 25. | Browser text parsing is not byte validation. Manifest hash `796622…216e5` is inherited from the manifest/prior Phase 1 audit; this pass did not hash a downloaded PDF. Exact page interpretation, surrounding exceptions, and clause application remain for reviewer confirmation. |
| [HDFC ERGO 2026 wording PDF](https://customer-portal-assets.hdfcergo.com/documents/PolicyWordings_myOptimaSecure-76673175551.pdf) | Browser PDF view reports 69 pages; cover identifies HDFC ERGO, my: Optima Secure and UIN `HDFHLIP26058V082526`. | Identity label cross-checked only. No policy-specific clauses from this newer edition are represented as supported in this packet. | Manifest hash `195eb0…964c1` not byte-verified in this pass; effective-date boundary is taken from the manifest and requires reviewer validation against policy issuance/renewal facts. |
| [Star Health Family Health Optima wording PDF](https://d28c6jni2fmamz.cloudfront.net/Policy_Family_Health_Optima_Insurance_Plan_V_21_bbe089bd74.pdf) | Browser PDF view reports 44 PDF pages; visible cover/first numbered page identifies Star Health, Family Health Optima, UIN `SHAHLIP26046V092526`, `POL/FHO/V.26/2026`, and printed page 1/43. | Repository's 43-page value corresponds to numbered wording pages; browser count includes an unnumbered cover page. Identity label cross-checked only; no rule clauses are asserted supported here. | URL is the manifest-listed CloudFront asset, not a Star Health domain. Although document branding is visible, this pass does not independently prove host ownership or source provenance. Manifest hash `033d6a…a54c` not byte-verified. Reviewer should obtain/confirm an official Star Health link and verify the exact bytes before relying on it. |

No PDFs were redistributed or stored by this review. Browser-rendered text may omit layout or footnotes; qualification, source authenticity, hash equality, complete wording interpretation, applicability, and insurer practice remain unverified and must remain pending.

## Implemented policy identity and narrow comparisons

`policy-rules.js` (`resolveProfile`, `evaluatePolicyRules`) applies the following guard before exposing the legacy checks:

1. Exactly one uploaded document of kind `policy_schedule` must exist.
2. Any uploaded `endorsement`, or the word “endorsement” in schedule text, blocks selection until its effect is reviewed.
3. Schedule text must contain exactly one parseable UIN, and the claimant-confirmed UIN must match it exactly.
4. That UIN must map to a supported manifest profile. The two newer profiles above return an unsupported hold; legacy financial rules are not inherited across UINs.

The source text may be claimant-uploaded plain text or unverified model-extracted text. This guard does not authenticate a schedule or detect every renewal/version ambiguity; exact text matching is a routing condition, not independent document verification.

| Implemented check | Source clause and printed pages | Inputs currently compared | Boundaries and reviewer questions |
|---|---|---|---|
| `POLICY-VERSION-RESOLUTION-01` | No benefit clause; exact single UIN read from attached schedule, matched to manifest profile | One schedule document; extracted text UIN; claimant-confirmed UIN; no detected endorsement | Does the schedule identify the active contract/renewal? Are multiple schedules or continuity documents needed? Can text extraction miss a second UIN or endorsement? This is an identity guard, not coverage support. |
| `HDFC-OS-POLICY-PERIOD-01` | A.1.2 Definitions 20 and 22; B.1.1 Hospitalization Expenses; printed pp. 10–11 | Claimant-entered policy start/end and admission/discharge dates; date containment comparison | Code does not independently verify these dates against source text. Confirm contract period, date boundaries, renewal/endorsement effects, and whether the limited date comparison is correctly described. An in-period result is not eligibility or coverage. |
| `HDFC-OS-INSURED-MEMBER-01` | A.1.2 Definition 15; Policy Schedule definition 22; printed pp. 9–10 | Normalized claimant-entered patient name vs claimant-entered insured-member name | String equality only. Confirm whether a patient may be an insured dependent whose name differs from the policyholder/member field; this check may need a roster of all covered persons. It does not prove the person is covered, verify schedule contents or premium status, or handle all name variants. Confirm the scope and evidence needed. |
| `HDFC-OS-INITIAL-WAIT-EXCL03-SCREEN` | C.1.c 30-day waiting period (Excl03), subclauses i–iii; printed p. 30 (PDF zero-based index 29) | Claimant-entered first-ever policy commencement date and admission date; calendar-day difference; claimant-entered cause (`illness`, `accident`, or unknown) | Screen only. Requires review of first inception vs latest renewal, accident exception evidence, over-12-month continuity/portability, enhanced sum insured and date, and treatment cause. A “within first 30 days” screen must not become an exclusion decision. Check boundary counting and exceptions against source. |

The wait-period screen is implemented separately in `waiting-period.js`; `server.js` adds it during `processCase`. It is not a PED adjudication and has no policy decision or amount output.

## Legacy HDFC ERGO financial review contracts

**Shared identity for all nine:** HDFC ERGO General Insurance Company Limited, my: Optima Secure, UIN `HDFHLIP25041V062425`, edition `legacy wording revision (UIN edition)`, source checked 2026-11-30, SHA-256 `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`. [Official wording PDF](https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf). Every contract is **evidence collection plus qualified review only**, not an executable rule.

### `HDFC-OS-FIN-ROOM-01` — Room rent and associated-expense proportionality

- **Clause/pages:** B.1.1 Hospitalization Expenses, note iii; printed pp. 11–12.
- **Required evidence contracts:** `schedule.room_limit` (policy schedule); `hospital.actual_room_daily_rate`, `hospital.room_occupancy_days`, `hospital.differential_associated_billing` (hospital bill); `review.associated_expense_allocation` (hospital bill).
- **Scope/assumptions to review:** Room category and daily-rate ceiling depend on the selected schedule. Any proportional reduction depends on differential hospital billing and which expenses are associated. ICU/ICCU is treated separately.
- **Recorded unknowns:** schedule may modify at-actuals limit; whether differential billing applies; which items are associated medical expenses; day allocation and medical necessity.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-ICU-01` — ICU/ICCU daily limit and proportionality

- **Clause/pages:** B.1.1 note iii and B.2.13 Modification of Room Rent; printed pp. 11–12, 25.
- **Required evidence contracts:** `schedule.icu_limit` (policy schedule); `hospital.icu_daily_rate`, `hospital.icu_occupancy_days` (hospital bill); `review.icu_day_allocation` (hospital bill).
- **Scope/assumptions to review:** ICU/ICCU limits or selected options are schedule-dependent. The contract summary says associated expenses during ICU/ICCU days are not proportionately reduced by the cited clause; verify wording context and interactions.
- **Recorded unknowns:** selected ICU/ICCU option; separation of ICU and ordinary-room days; other caps and admissibility.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-AGG-DED-01` — Annual aggregate deductible

- **Clause/pages:** B.2.7 Aggregate Deductible; printed pp. 18–19.
- **Required evidence contracts:** `schedule.aggregate_deductible`, `schedule.coverage_basis` (policy schedule); `history.admissible_spend_this_policy_year`, `history.policy_year_and_member_scope` (prior settlement); `review.claim_cover_section` (hospital bill).
- **Scope/assumptions to review:** Once-per-policy-year application is subject to admissibility and individual/floater scope; certain covers are exceptions. Submitted bill totals cannot substitute for insurer-accepted admissible spend.
- **Recorded unknowns:** current deductible and waiver endorsements; insurer-accepted admissible spend; individual vs floater pool; carve-outs and restrictions.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-COPAY-01` — Co-payment percentage

- **Clause/pages:** A.1.1 Standard Definition 8 (printed p. 3); D.1.24 Premium Tier (printed pp. 40–41).
- **Required evidence contracts:** `schedule.copay_term` (policy schedule); `review.unadjudicated_claim_amount_basis` (hospital bill); `review.copay_applicability` (policy schedule); `insured.residence_city` (policy schedule or endorsement); `hospital.treatment_city` (hospital bill).
- **Scope/assumptions to review:** The percentage applies to an admissible amount, not necessarily the full bill. Registry notes a wording exception: no co-payment for a Tier 2 insured treated in Tier 1; both locations need evidence. The contract does not establish the base amount or calculation order.
- **Recorded unknowns:** applicable percent and options/endorsements; verified residence and treatment tiers; admissible claim base and ordering.
- **Reviewer finding / exception interpretation / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-SUBLIMIT-01` — Cover-specific sublimits

- **Clause/pages:** A.1.2 Specific Definition 28 (printed p. 10); B.1 Base Coverage (printed p. 11).
- **Required evidence contracts:** `schedule.cover_specific_sublimit` (policy schedule); `review.applicable_cover` (hospital bill); `history.current_cover_utilization` (prior settlement).
- **Scope/assumptions to review:** A sublimit attaches to a specific cover in the actual schedule. No standard amount should be assumed for every plan.
- **Recorded unknowns:** active sublimit and endorsements; correct cover mapping/in-year use; interacting deductions and caps.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-RESTORE-01` — Automatic restoration and available benefit balance

- **Clause/pages:** B.2.5 Secure Benefit and B.2.6 Automatic Restore Benefit; printed pp. 17–18.
- **Required evidence contracts:** `schedule.restore_terms`, `schedule.base_sum_insured` (policy schedule); `history.prior_claims_and_payment_dates`, `history.policy_year_benefit_ledger` (prior settlement); `review.current_claim_sequence` (hospital bill).
- **Scope/assumptions to review:** Restoration depends on selected terms, admissible paid claims, subsequent-claim eligibility, trigger and policy-year usage. Base sum insured alone is not a remaining-balance calculation.
- **Recorded unknowns:** trigger and number of restores; admissible payments vs pending claims; subsequent-claim sequence/eligibility; individual/floater available balance.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-PREPOST-01` — Pre- and post-hospitalization expense periods

- **Clause/pages:** B.1.5 Pre-Hospitalization and B.1.6 Post-Hospitalization (printed pp. 12–13); B.2.14–B.2.15 options (printed p. 26).
- **Required evidence contracts:** `schedule.pre_post_periods` (policy schedule); `hospital.admission_and_discharge_dates` and `review.admissible_index_hospitalization` (discharge summary); `hospital.itemized_expense_dates` (hospital bill).
- **Scope/assumptions to review:** Default wording periods may be modified by the schedule; expenses must be tied to an admissible hospitalization. Confirm calendar boundaries and required medical linkage.
- **Recorded unknowns:** chosen options and limits; relationship to index hospitalization; admissibility and date boundary.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-PED-WAIT-01` — Pre-existing disease waiting period

- **Clause/pages:** C.1.a Pre-Existing Diseases (printed p. 25); B.2.12 PED waiting-period modification (printed p. 28).
- **Required evidence contracts:** `schedule.ped_wait_option`, `review.first_inception_and_enhancement` (policy schedule); `history.insurance_continuity` (prior settlement); `review.ped_diagnosis_and_onset` (discharge summary).
- **Scope/assumptions to review:** Requires schedule option, inception/enhancement, continuity/portability, declarations and medical evidence. Keep separate from the initial Excl03 screen above.
- **Recorded unknowns:** applicable PED treatment/lookback; continuity and endorsements; independent clinical classification; approved reduction option.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

### `HDFC-OS-FIN-EXCL-01` — General exclusions and medical-necessity review

- **Clause/pages:** C.2 Standard Exclusions (printed p. 30); C.3 Specific Exclusions (printed p. 32); B.1.1 medical necessity (printed p. 11).
- **Required evidence contracts:** `wording.applicable_exclusion_text` (policy wording); `schedule.personal_exclusions` (policy schedule or endorsement); `review.medical_records` (discharge summary); `review.human_applicability_opinion` (qualified review).
- **Scope/assumptions to review:** No exclusion may be inferred from an invoice label, diagnosis keyword, or model similarity alone. Reconcile exact wording, exceptions, schedule and clinical evidence.
- **Recorded unknowns:** full relevant wording and exceptions; actual clinical evidence (a bill line is not clinical evidence); benefit schedule and endorsements.
- **Reviewer finding / exceptions / cited source passage:** ______________________________________________

## Cross-contract evidence checklist

Collect only evidence needed for the specific question, with claimant authority and secure handling. The repository's contract source-kind labels are minimum source categories, not proof of source authenticity or sufficiency.

- [ ] Current policy schedule with exact UIN, effective dates, selected benefits/options, coverage basis, limits and premium/active status evidence.
- [ ] Every renewal schedule needed to establish continuity, first inception, policy year, member/floater scope, changes and prior use.
- [ ] All endorsements, addenda and personal exclusions; reconcile their effective dates and effects with the base wording.
- [ ] Itemized hospital bill, room and ICU/ICCU rates/days, differential billing, expense dates, and any requested allocation facts.
- [ ] Discharge/hospital records needed for dates, index hospitalization, diagnosis/onset and clinically relevant context; a bill label alone is insufficient.
- [ ] Prior settlement statements, insurer-admitted amounts, payment dates, benefit/deductible utilization and claim sequence as needed.
- [ ] Official wording for the exact UIN/edition and cited passages, with source URL/hash, printed page and exceptions checked.
- [ ] Separate review evidence for any opinion requiring qualified insurance interpretation; claimant self-attestation does not satisfy this category.

## Ambiguity and unsupported-condition register

The following are explicitly unsupported or unresolved in the checked-in profile/contract records. A reviewer should add any additional uncertainties before any product use:

- Coverage/admissibility, eligibility, premium/active status, medical necessity, waiting-period adjudication, exclusions, and final settlement.
- Schedule-dependent room/ICU limits, co-payment, aggregate deductible, sublimits, restore balance, policy-year/member scope and ordering.
- Endorsement effects, renewal continuity, portability, enhanced sum insured timing, applicable options, and source document authenticity.
- The 2026 HDFC and 2026 Star profiles have no reviewed policy-specific rules in this build; do not reuse legacy HDFC findings for them.
- The `financial-ledger.js` output is integer-paise arithmetic and source attribution only; admissible/approved amounts remain null.
- The `financial-scenario.js` calculator accepts explicit assumptions to produce counterfactual arithmetic; it is not an insurer formula, does not verify operation order/applicability, and reports no payable estimate.
- `policy-clause-retrieval.js` candidates are paraphrases of source-bound review contracts, not full policy wording, and require human review.
- Source text may originate from claimant text or model extraction; exact text matches and file hashes establish neither document authority nor clause applicability.

## Reviewer disposition worksheet

Complete each row only after checking the cited official source and the relevant evidence. Use `ACCEPT`, `REVISE`, or `UNABLE TO ASSESS`; explain each decision. This is not an insurer decision.

| Check/contract | Disposition (blank) | Reviewer note, source passage/page, and exception checked (blank) |
|---|---|---|
| Policy identity/version-resolution guard | __________________ | ______________________________________________ |
| HDFC-OS-POLICY-PERIOD-01 | __________________ | ______________________________________________ |
| HDFC-OS-INSURED-MEMBER-01 | __________________ | ______________________________________________ |
| HDFC-OS-INITIAL-WAIT-EXCL03-SCREEN | __________________ | ______________________________________________ |
| HDFC-OS-FIN-ROOM-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-ICU-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-AGG-DED-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-COPAY-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-SUBLIMIT-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-RESTORE-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-PREPOST-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-PED-WAIT-01 | __________________ | ______________________________________________ |
| HDFC-OS-FIN-EXCL-01 | __________________ | ______________________________________________ |

### Reviewer completion and authorization

| Field | Entry |
|---|---|
| Overall disposition | PENDING — ______________________________ |
| Required revisions / open questions | ______________________________ |
| Independent second review required? By whom/scope? | ______________________________ |
| Reviewer declaration that source passages and cited pages were checked | ______________________________ |
| Reviewer signature | ______________________________ |
| Date and time (with timezone) | ______________________________ |
| Secure evidence record/reference | ______________________________ |
| Product owner acceptance (separate from insurance opinion) | ______________________________ |

Until the qualification, source verification, review rows, and signature fields are completed and independently recorded, the status remains **PENDING**. This packet itself changes no runtime behavior and authorizes no claim outcome or product release.

## Repository references

- `data/policies/manifest.json` — source identity, profile status, UINs, versions, URLs, hashes, dates and supported/unsupported boundaries.
- `data/policies/financial-rules-legacy.json` — all nine evidence contracts, clause/page references, required fact keys, scope, unknowns and non-executable status.
- `policy-rules.js:106-172`, `waiting-period.js:13-65` — policy identity selection, two narrow comparisons and initial waiting screen.
- `financial-rule-definitions.js:9-115`, `source-evidence.js:30-145` — readiness and source-evidence/crosscheck boundaries.
- `financial-ledger.js:21-109`, `financial-scenario.js:38-122`, `policy-clause-retrieval.js:14-56` — arithmetic-only ledger, explicit-assumption scenario and candidate retrieval.
- `.relay/specs/2026-11-30-claimsathi/insurance-intelligence/phase1-rule-audit.md` — prior engineering/source audit and clause-to-contract rationale.
