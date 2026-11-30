# Phase 1 — HDFC ERGO legacy financial rule contract audit

**Verification date:** 2026-11-30. **Status:** engineering source audit and source-bound input contracts verified; *not* qualified policy interpretation or insurer coverage validation.

## Immutable policy identity

- Insurer: HDFC ERGO General Insurance Company Limited
- Product: my: Optima Secure
- Exact UIN: `HDFHLIP25041V062425`
- Manifest profile: `hdfc-ergo-optima-secure-legacy`
- Profile edition: `legacy wording revision (UIN edition)`
- Official 53-page wording: https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf
- SHA-256: `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`
- Verification: fetched source PDF directly on connected Mac on 2026-11-30; local `shasum -a 256` matched exact checked-in manifest hash. Official PDF pages inspected for room proportionality (printed p.12), aggregate deductible (p.18) and plan-dependent room modifications (p.25). No insurer PDF redistributed.
- **Scope warning:** product/UIN identity alone does not prove a person's schedule, premium receipt, benefit options or claim admissibility. Printed page numbers below are PDF page indexes plus one.

## Reviewed clause-to-contract mapping

| Contract ID | Official wording reference | Required evidence and material exceptions |
|---|---|---|
| HDFC-OS-FIN-ROOM-01 | § B.1.1, printed pp.11–12 | Active schedule room category/limit; actual daily room rate and days; associated bill items; whether hospital differentially charges associated medical expenses. Proportionality is not universal. |
| HDFC-OS-FIN-ICU-01 | § B.1.1 note iii; § B.2.13, pp.11–12,25 | Active schedule ICU limit, ICU/ICCU days and rate, separation from ordinary room days. Related medical expenses for ICU days do not inherit ordinary-room proportionate reductions under this clause. |
| HDFC-OS-FIN-AGG-DED-01 | § B.2.7, pp.18–19 | Elected aggregate deductible and current policy year; accepted admissible spend, prior claims and individual/floater scope. Certain benefits have exemptions and higher-deductible restrictions. Cannot substitute submitted bill totals for admissible spend. |
| HDFC-OS-FIN-COPAY-01 | § A.1.1 Def.8, p.3; § D.1.24, printed pp.40–41 | Applicable schedule co-pay term and qualifying admissible amount; a stated percentage of *billed* total is not established. D.1.24 states no co-payment applies when an insured person from Tier 2 receives treatment in Tier 1; the exception appears on p.41, and residence and treatment locations must both be sourced and checked. |
| HDFC-OS-FIN-SUBLIMIT-01 | § A.1.2 Def.28, p.10; § B.1, p.11 | Limit by specific schedule cover, active options and prior utilization. Never invent a uniform ceiling. |
| HDFC-OS-FIN-RESTORE-01 | § B.2.5–B.2.6, pp.17–18 | Schedule restore terms, insurer-paid admissible claim history, trigger timing and claim sequence. Restoration does not establish freely available current balance from base sum insured alone. |
| HDFC-OS-FIN-PREPOST-01 | § B.1.5–B.1.6, pp.12–13; § B.2.14–B.2.15, p.26 | Default periods in wording are modifiable by selected schedule; dates, admissible hospitalization and medically related expenses require review. |
| HDFC-OS-FIN-PED-WAIT-01 | § C.1.a; § B.2.12, pp.25,28 | PED wait depends on actual policy inception, applicable modification, medical history, continuity, portability and endorsements. No automated illness classification or waiting-period denial. |
| HDFC-OS-FIN-EXCL-01 | § C.2–C.3, pp.30,32; § B.1.1 p.11 | The policy wording supplies the general exclusion text; the schedule and endorsements identify personal exclusions or modifications. Qualified review must reconcile them with clinical evidence and exceptions. An invoice category alone must never imply exclusion. |

**Important:** Each mapping is a *contract for collecting evidence*, not implementation of the financial rule. The original M1 package-approval gate remains document-completeness approval only.

## Implementation and security boundary

- `data/policies/financial-rules-legacy.json`: 9 reviewed clause references; namespaced rule IDs, required source kinds, explicit unknowns and `calculation_status: not_implemented_requires_review`.
- `financial-rule-definitions.js`: verifies registry profile ID, exact UIN, version, official URL, SHA-256 and plausible page numbers at startup. Rejects duplicate or malformed rules.
- `assessFinancialRuleReadiness`: uses existing `resolveProfile` to block unsupported UINs, multiple/ambiguous schedule UINs and endorsements *before* revealing any legacy rule. A document-reference match must include uploaded source ID, expected kind and matching source SHA-256.
- The source-evidence API can anchor a claimant-entered value and exact excerpt to the uploaded source ID, kind and SHA-256, then record a separate self-declared crosscheck. This checks text against the already-uploaded bytes but **does not authenticate the document, prove the document's authority, or establish policy/clinical applicability**. Co-pay input contracts include Tier 2 residence and Tier 1 treatment locations. The exclusion contract separates wording, schedule/endorsement and qualified-review evidence. All populated contracts still require qualified interpretation.
- The browser has source-input and crosscheck forms backed by `POST /api/claims/:id/source-evidence` and `/source-evidence-review`. Reviewer credentials are unverified, `qualified_review` cannot be asserted, and no route can execute a financial contract. Readiness continues to show missing facts and require professional review.
- No automatic room, ICU, deductible, co-pay, sublimit, restoration, waiting-period or exclusion calculation. `eligible_amount_paise`, `estimated_payable_paise` and per-rule approval fields remain `null`.
- The local API reports contract readiness on the processed claim as `financial_rule_readiness`. The UI discloses missing facts and links back to the original official wording.
- **No cross-policy inheritance:** the newer HDFC UIN `HDFHLIP26058V082526` and Star UIN `SHAHLIP26046V092526` return `POLICY_IDENTITY_HOLD` with no legacy rule list.

## Follow-on acceptance gates (Phase 2)

1. Qualified insurance-domain reviewer validates each clause mapping, order of operations, exceptions, policy-schedule variations and official source revisions.
2. Independently verify and bind every schedule/rate/clinical/history input to source text with claimant confirmation; exact UIN must be confirmed against one schedule and any endorsements resolved.
3. Develop separately reviewed, auditable computation steps with integer paise, independent oracle calculations and missing-data abstentions.
4. Run independent policy-version collision, document tampering, renewal and prior-claim scenarios before interpreting financial results.
5. Only then consider presenting a provisional payable estimate, clearly separated from insurer-approved settlement; production release also requires security and privacy review.

## Verification commands

```sh
node --test test-financial-rule-definitions.js
npm run verify
node scripts/check-compose.js
DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke
```

The above are engineering checks, not professional sign-off. Live SIE and the two ≥95% held-out metrics remain separate pending gates.
