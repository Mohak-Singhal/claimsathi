# ClaimSathi intent

## Problem
After paying for hospitalization, policyholders and family caregivers must assemble insurer-specific forms, bills, receipts, discharge records, policy wording and query responses across fragmented channels. Missing evidence and unclear financial deductions create repeated manual work; advisors repeat much of the same collation.

## Who hurts
An Indian policyholder or caregiver handling a reimbursement claim after discharge, often using a phone and Hindi, Hinglish or English; secondarily, an advisor preparing several cases.

## Current workaround
People interpret insurer forms/checklists, retype documents, call hospitals and insurers, and track queries manually. Advice may be informal and the claimant cannot readily trace a conclusion to a source clause.

## Hypothesis
If ClaimSathi guides a claimant by voice, extracts and cross-checks uploaded evidence, and prepares an auditable package for human approval, then at least 4 of 5 synthetic reimbursement cases will reach a complete review-ready package without an unsupported financial conclusion by 30 November 2026.

## Success metric
5/5 synthetic end-to-end workflows complete in no-key mode by 30 November 2026; zero unsupported automated eligibility decisions in the fixture evaluation.

## Non-goals
No diagnosis, coverage guarantee, insurer adjudication, claim submission, money movement, live insurer connection, real patient onboarding, or legal advice. No inference about undocumented policy clauses or missing coverage balances.

## Constraints
M1 deadline 2026-11-30 23:59 IST; no credentials or `.env` required to start; synthetic demo data only; Docker Compose, public-repository-ready; M2 date is unconfirmed and must be checked with the official portal. Solo implementation assumed.

## Assumptions
| # | Assumption | Confidence | Cost if wrong | Cheap test |
|---|---|---|---|---|
| 1 | A bounded one-insurer policy/form vertical can prove workflow value | Medium | Medium | Validate one public policy wording and matching claim form before coding rules |
| 2 | Local OCR/text extraction plus manual confirmation is sufficient for M1 | Medium | Medium | Run synthetic bill fixtures through selected local libraries |
| 3 | Browser speech recognition/synthesis varies by browser and language | High | High | Check target-browser support; provide text and recorded-fixture paths |
| 4 | User approval and export satisfy M1; no external submission is needed | High | High | Recheck hackathon rules before submission |
| 5 | Cross-submission eligibility and reuse are not guaranteed | High | High | Obtain organizer rules and disclose reuse before M2 |

Reference implementation: a modular FastAPI + React monolith with SQLite and local file storage, chosen to keep no-key operation and typed extraction straightforward.
