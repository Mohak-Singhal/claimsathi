# Insurance intelligence delta specification

## Trust boundary

Claim SIE extracts and semantic retrieval provide candidates only. Exact insurer UIN and source identity are required before any policy-specific rule is considered. A schedule must be claimant-confirmed and consistent with one exact UIN; ambiguity from multiple UINs, endorsements, renewal, or source identity must hold. The engine never interprets missing facts as false or treats sum insured as available balance.

## Expense normalization

Return original line text, canonical candidate, matching method, source evidence, confidence/review state, and SIE candidate/raw score when actually observed. Government schedules are terminology references, not private policy benefits/tariffs. Unsupported abbreviations, OCR corruption, mixed-language ambiguity and model disagreement remain reviewable or abstain. RMO expansion is resident medical officer visit only when validated by the reviewed alias; never “medical records.”

## Phase 1 policy financial input contracts

Nine clause-linked legacy HDFC financial review contracts are recorded in `data/policies/financial-rules-legacy.json`. They are validated against `manifest.json` (exact source hash, URL, edition and UIN). `assessFinancialRuleReadiness()` filters unsupported/ambiguous/endorsed versions before listing contracts, requires source-kind/document-hash links for candidate inputs, and never treats these references as content verification. Their calculation status remains `not_implemented_requires_review`, and all amount fields stay `null`. Evidence and unresolved review issues are documented in `phase1-rule-audit.md`.

## Phase 2 hypothetical arithmetic sandbox

`financial-scenario.js` implements explicitly user-supplied assumptions for CAP, DEDUCTIBLE and COPAY in exact integer paise, with a fixed half-up rounding rule, immutable policy-ID isolation, source document hash matching and a non-insurer outcome. The `financial-scenario` endpoint rejects missing acknowledgment, ambiguous UIN, missing/tampered evidence or unsupported operations and cannot modify an approved claim. It exposes `illustrative_remaining_paise` only; real admissible/payable/settled fields remain `null`. Details, independent 15 synthetic arithmetic oracles and remaining policy-domain gates: `phase2-arithmetic-verification.md`.

## Phase 3 literal source-evidence and human review gate

`source-evidence.js` adds quote/value matching against uploaded text and document ID/kind/hash checks for a registered input contract. Source text can be claimant-authored or model-extracted; neither authenticates the file. `source-evidence` and `source-evidence-review` routes require explicit claimant acknowledgment and a separate self-declared reviewer note/decision. Disputed and stale source records are held; role/credentials are not independently authenticated. Status cannot become qualified insurance sign-off or a payable estimate. The UI exposes source capture and crosscheck forms. See `phase3-evidence-review.md`.

## Policy and financial rules

Profiles are source-hash/UIN/version bound and distinguish wording from schedule, endorsements, members, period, add-ons and utilization. Only exact supported facts (currently schedule identity, claimant-entered period comparison, and name equality) may return supported results. Waiting periods, room caps, copay, deductible, sublimits, exclusions, pre/post relationship, restoration and remaining balance stay `unknown` unless the full applicable source and required facts are present. Amounts use integer paise. No definitive payable amount is emitted while any material unknown remains.

## Findings, audit and UI

Each assessment has a nonbinary state, evidence references, uncertainty and next action. Settlement comparison remains a neutral arithmetic audit; unexplained differences invite review without fault inference. UI shows verified versus missing identity, expense review, source references and human review requirement in Hindi/English where available; original M1 voice, approval, export, local demo and SIE consent paths remain intact. Export requires approval; no external submission exists.

## Evaluation

At least 30 synthetic cases are split into explicit development and held-out manifests. Expected labels and money are independently recorded as strings, not produced by the implementation. The scorer reports exact alias/lexical and real saved SIE evidence separately; it must not fabricate inference results. Unsupported policy cases expect abstention. Existing M2 artifacts remain immutable.
