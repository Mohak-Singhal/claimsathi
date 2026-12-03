# Phase 4B — hosted policy rule-contract retrieval

Verification date: 2026-11-30. Status: synthetic retrieval benchmark passed its 95% recall@5 threshold; this is not qualified insurance review or a coverage result.

## Scope and method

- Production candidate pool is built from the exact supported legacy HDFC UIN, version, official source URL and SHA-256. It contains two reviewed policy comparison candidates plus nine non-executable financial rule contracts. Newer HDFC and Star profiles do not receive the legacy contracts.
- 36 held-out synthetic queries have source UIN/hash, clause ID and printed page labels; four queries map to each of nine contracts. Gold rule IDs are local labels and are not sent to SIE.
- Candidate text uses rule title and scope paraphrase plus the official clause identifier. It is not the complete policy clause text. The benchmark measures retrieval of source-linked rule-contract IDs only.
- Hosted models: BAAI/bge-m3 embeddings and Qwen/Qwen3-Reranker-0.6B. No local Whisper or local model fallback is used by this benchmark.

## Results

| Metric | Lexical | SIE dense | SIE reranker |
| --- | ---: | ---: | ---: |
| Recall@5 | 34/36 (94.4%) | 36/36 (100%) | 36/36 (100%) |
| Top-1 | 24/36 (66.7%) | 30/36 (83.3%) | 32/36 (88.9%) |
| MRR | 0.7917 | 0.9120 | 0.9444 |

Hosted run: 36 queries, 0 request failures, median 867 ms, p95 1,341 ms, 36 reported credits. Held-out dataset SHA-256: `72493e95e390d7fca5fb471258d37dac245944a2b00a5a815dacba944900be5a`.

Detailed request-level evidence is in `data/evals/insurance-intelligence/sie-clause-results.json`; frozen labels are in `clause-heldout.json`; dev labels are in `clause-dev.json`. `test-sie-clause-results.js` independently recomputes saved recall@5/top-1, verifies the pinned dataset SHA, policy UIN/source hash, 11 distinct candidates and each frozen query, and does not rerun inference. Reproduce with `npm run eval:sie-clauses -- --heldout-only` and hosted SIE credentials.

## Limits and follow-up

The labels are source-mapped synthetic engineering annotations, not independently reviewed by an insurance professional. Retrieval candidates are paraphrased rule contracts rather than full policy wording. No benefit applicability, claim eligibility, payable amount, exclusion decision, or insurer outcome was evaluated. A qualified reviewer must validate the gold mappings and applicability, and a full-text clause retrieval benchmark should precede any policy-use claim. Expense top-1 remains below the separate 95% gate (37/42, 88.1%).
