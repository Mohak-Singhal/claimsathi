# Phase 4C — prospective expense evaluation protocol (engineering verified, performance unmeasured)

Date: 2026-11-30. Product: **ClaimSathi**, branch `claimsathi/insurance-intelligence`. No real claimant data, no insurer submission, no hosted inference in this milestone.

## Purpose and prerequisites

The previously exposed synthetic held-out SIE expense dataset (42 queries, original reranker top-1 **37/42 = 88.1%**) cannot prove an unbiased post-change improvement. The Phase 4B retrospective selector's 34/37 correct suggestions and five holds are *diagnostic*, not a new held-out top-1 score. The Phase 4C work adds a reproducible protocol that **can evaluate a new externally annotated, prospective set** without feeding gold labels to inference or silently revising the labels after predictions.

**No new genuinely blind dataset or independent insurance-domain reviewers have been supplied or verified.** Hence Phase 4C does not report a new expense accuracy score, and the 95% expense-accuracy acceptance gate remains open.

## Files and three-stage operation

`prospective-expense-benchmark.js` validates, freezes, runs and scores. `scripts/prospective-expense-eval.js` exposes commands (all paths should be under ignored `work/` or another private directory):

```sh
node scripts/prospective-expense-eval.js freeze work/expense-new-unlabeled.json work/expense-new-annotations.json work/expense-new-frozen.json
# Next command requires reachable hosted SIE and authorized SIE_API_KEY.
node scripts/prospective-expense-eval.js infer work/expense-new-frozen.json work/expense-new-predictions.json
node scripts/prospective-expense-eval.js score work/expense-new-frozen.json work/expense-new-predictions.json work/expense-new-annotations.json work/expense-new-score.json
```

The **unlabeled manifest** schema is
```json
{"schema_version":"1.0","synthetic_only":true,"purpose":"prospective_expense_terminology","split":"new_blind","cases":[{"id":"new-expense-001","query":"An entirely new synthetic invoice description"}]}
```
It must contain **at least 42 unique genuinely new** queries with opaque unique IDs; the one-case example above only illustrates the schema. Previous development or held-out query strings are rejected by normalized exact match. The CLI rejects extra manifest fields such as `expected`, `gold`, policy decisions and payments. This exact-string check does not establish semantic novelty or external annotator independence—humans must certify those aspects.

The separate annotation schema is
```json
{"schema_version":"1.0","protocol":"EXTERNAL_DUAL_REVIEW_TERMINOLOGY","synthetic_only":true,"frozen_manifest_sha256":"<sha256 of exact JSON.stringify(manifest)>","annotations":[{"id":"new-expense-001","final_category":"diagnostics","reviewer_a":{"reviewer_id":"reviewer-one","category":"diagnostics"},"reviewer_b":{"reviewer_id":"reviewer-two","category":"diagnostics"}}]}
```
Here `diagnostics` and reviewer IDs illustrate the structure only, **not a valid label for the example query**. Every case must carry two independently recorded, source-justified terminology classifications with distinct reviewer IDs. A disagreement requires a third reviewer/adjudicator distinct from both. The program checks structures and consistency, but **does not authenticate reviewer identities, professional qualifications, or independence**.

During `freeze`, annotations are validated and their canonical hash committed in the **label-free** frozen manifest. The frozen manifest also pins the queries, candidate text, exact source code fingerprints, expense catalog version and the configured SIE embedding/reranking model IDs. This means no annotation content travels to inference; only synthetic query text and public candidate descriptions are sent to SIE.

`infer` takes **only** the frozen manifest and output path. It refuses to proceed without a hosted SIE endpoint and the pinned models. It writes dense/reranker top-five, unverified optional category suggestion, abstention state, error for every query and null insurer-decision/payable fields. Results are not silently substituted with local mock predictions, and output files cannot be overwritten.

`score` reads the previously frozen manifest, predictions, **the originally committed** external annotations and a new report destination. It rejects annotation modifications, mismatched queries, tampered source-code hashes, missing predictions, unknown categories and fabricated payment values. It counts errors on the **full 42+-case denominator**; also reports selective precision, suggestion coverage and review holds. A numerically reached 95% threshold remains `PENDING_INDEPENDENT_LABEL_AND_DOMAIN_SIGNOFF` unless actual reviewer credentials and an independent signoff are verified outside this local prototype. **No self-asserted reviewer identity closes this gate.**

## Engineering tests and evidence

`test-prospective-expense-benchmark.js` exercises 42 in-memory **fabricated test cases** using a deterministic mock provider. Its mock perfect score does **not** constitute SIE quality evidence. The tests verify no gold in inference, source/manifest/model/annotation hashes, rejection of prior held-out exact queries, immutability, dual-review/adjudication consistency, a failed hosted-provider request, prohibition on payable amounts and an unavailable hosted API failing closed.

Useful tests:
```sh
node --test test-prospective-expense-benchmark.js
npm run verify
node scripts/check-compose.js
npm run browser:acceptance
DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke
```

## Remaining acceptance requirements

1. Have independent professionals create at least 42 **new and not previously inspected** synthetic or appropriately consented de-identified expenses, with a predeclared taxonomy and external reviewers; never use real patient data in this local demonstration.
2. Obtain dual-review labels **before** inference; resolve disagreements with a distinct adjudicator, freeze and archive the manifest and label commitments without changing code.
3. Run hosted SIE with the pinned models, collect full per-query failure and latency data, then score exactly once. Preserve the failed-run evidence without retry-driven selective reporting.
4. Have qualified reviewers verify annotator independence and sample representativeness and authorize any declaration that the 95% gate is satisfied; source-linked category normalization still does not determine coverage.
5. Independently validate full-text policy clauses and address privacy, security, and regulatory release gates before real-patient use.

**Invariant:** no qualified adjudication, denial, fraud finding, insurer approved amount, payable amount or insurer submission is added.
