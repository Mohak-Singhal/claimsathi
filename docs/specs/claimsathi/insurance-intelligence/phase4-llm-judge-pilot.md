# ClaimSathi Phase 4 — prospective LLM-as-judge pilot

Date: 2026-11-30. **PROVISIONAL ONLY — Phase 4 formal accuracy and human qualification gates OPEN.**

## What actually ran

- Input: 84 new, synthetic, previously unscored expense-text queries at `work/prospective-expense/unlabeled.json`. The existing manifest validation excluded verbatim historical dev/held-out query duplicates. External semantic novelty and representative sampling are **not independently verified**.
- Two independent *model calls/passes*, **not independent human reviewers**, labeled every query before SIE ranking:
  - `zai-org/GLM-5.3-Flash:relay` (first judge)
  - `deepseek-ai/DeepSeek-V4.1-Flash-1017` (second judge)
  - `Qwen/Qwen3.5-4B` reserved for adjudication, but 0 primary disagreements occurred.
- All 168 primary AI labels were present, in manifest order, with an allowed catalog ID and a reason. Two primary model judgments agreed on **84/84**. That does **not** establish independent gold-label correctness, credentials, or domain sign-off; the judges shared the same taxonomy and prompt, so correlated mistakes are possible.
- Private outputs in Git-ignored `work/prospective-expense/ai-judge-20261130/`. Each judge batch retains response request/model ID, prompt SHA256 and per-case rationale. The first LLM pass initially returned an incomplete batch; it was rejected and the resumed run used a larger output budget. No failed/incomplete labels entered gold.
- Before any prospective SIE inference, the separate AI annotation document was committed in `frozen.json`, pinning source files, catalog, model IDs, SIE SDK and inference settings. The gold labels never entered the frozen query manifest, candidate list or inference request. The hosted evaluation ran from an isolated Git worktree with a source snapshot, avoiding unrelated concurrent code edits.
- Actual hosted SIE encoder: `BAAI/bge-m3`; reranker: `Qwen/Qwen3-Reranker-0.6B`. **84/84 requests succeeded**. No mock predictions and no locally substituted reranker.

## Result

| Metric | Actual provisional measurement |
|---|---:|
| Top-1 expense category | **73/84 = 86.90%** |
| All-case recall@5 | **81/84 = 96.43%** |
| Top-1 abstentions | **0/84** |
| Hosted request failures | **0/84** |
| Reviewer-gated auto-suggestions | **70/84** |
| Correct auto-suggestions against AI labels | **63/70 = 90.0% selective precision** |
| Held for human review | **14/84** |
| Wilson 95% confidence interval for top-1 (conditional on AI gold) | **78.05%–92.53%** |
| Acceptance target | **at least 95% top-1** |
| Numeric 95% achieved? | **NO** |
| Qualified independent human acceptance? | **NO** |
| Insurer coverage decision or estimated payable? | **None** |

The 11 top-1 errors are on IDs `new-expense-012`, `034`, `038`, `040`, `041`, `061`, `063`, `064`, `069`, `070`, `074`. Error themes: nursing vs ICU; radiology vs ICU; medicine vs practitioner/device; disposable consumables vs equipment; accompanying-relative expenses vs nursing/room care; before/after hospitalization timing vs medical-service categories. Three errors did not include the expected category in the top five. These are **diagnostic findings from an exposed evaluation**; do not tune and rescore on the same 84 queries as a new blind acceptance test.

The earlier historical hosted expense measurement was 37/42 = 88.1%; this pilot's 86.9% is **not proof of a change in accuracy** because its examples and annotation procedure differ, and its gold is AI-generated.

## Frozen evidence fingerprints

- Query manifest SHA256: `17e1a23b1cd0607e85ba300ee4d49452aedeffc35d9a9642696d7a3968af81f0`
- Committed AI annotations SHA256: `2597a0259f14a4446979099202ecc9bd74eaf7a2db28f3f350306eba6c27e050`
- Predictions JSON canonical SHA256: `9d88ece127142357534a745a957a3bff31d0acb8c7160ee03e176653747c036f`
- Judge system instruction SHA256: `7b450fe421e7d61482bdf5ecf320a4eac6787694ce017f16316872f347d4ecba`

Local private artifacts: `judge-config.json`, twelve primary `judge-*-batch-*.json` audit artifacts, `final-annotations.json`, `frozen.json`, `predictions.json`, `score.json`, `per-case.csv`, `report.md` and `phase4-acceptance-with-host.json`. Access remains locally restricted. Do not publish private API credentials or mistake AI pseudo-reviewers for human identities.

## Reproduction and gate

```sh
# Run on a genuinely new synthetic manifest, before any SIE inference.
node --env-file=.env.local scripts/llm-judge-expenses.js <unlabeled-manifest.json> <new-private-output-folder>
node scripts/prospective-expense-eval.js freeze <unlabeled-manifest.json> <private-annotations.json> <new-frozen.json>
node --env-file=.env.local scripts/prospective-expense-eval.js infer <frozen.json> <new-predictions.json>
node scripts/prospective-expense-eval.js score <frozen.json> <predictions.json> <annotations.json> <new-score.json> [<per-case.csv> <report.md>]
node --env-file=.env.local scripts/phase4-acceptance.js --manifest <manifest.json> --frozen <frozen.json> --annotations <annotations.json> --predictions <predictions.json>
```

The formal Phase 4 gate exits **2**: the numeric 95% threshold is not reached and there is no verified independent domain reviewer sign-off. LLM-as-judge offers a *provisional exploratory* result, **not** an insurer adjudication system or permission to calculate payable amounts.

## Next permissible work

Analyze the current errors on development data, correct the terminology pipeline without seeing any new held-out labels, create a **different fresh prospective dataset**, run a new pre-frozen evaluation, and obtain independent domain validation before treating a score as acceptance. A better result on the already inspected 84 cases would be a development metric, not an unbiased prospective claim.
