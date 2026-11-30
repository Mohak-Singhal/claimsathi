# ClaimSathi Phase 4 v2 — independently frozen **AI-judge** numerical milestone

Date: 2026-11-30. **Numerical v2 contextual terminology target achieved, qualified Phase 4 acceptance not established.** This is a synthetic, AI-label evaluation for engineering, not a professional insurance determination.

## Protocol

1. The first AI-judge pilot (84 synthetic examples) scored **73/84 (86.9%)** for the 0.6B reranker. Its failures were inspected and **must be treated as development data**, not reusable blind acceptance gold.
2. On those exposed queries only, the stronger `Qwen/Qwen3-Reranker-4B` tested against all **21 categories** scored **74/84** without contextual routing. Explicit conservative category disambiguation for temporal admission/discharge wording, family/relative attendant expenses and nursing services scored **83/84 on that exposed development sample**; this is development evidence, **not** a prospective accuracy number.
3. Created a **different 84-case synthetic manifest** (`work/prospective-expense/ai-judge-v2-20261130/unlabeled.json`) with deterministic hashed reordering to avoid case-group proximity cues. It passes existing schema and exact-duplicate checks against the earlier manifest. This does **not** establish distributional representativeness or semantic novelty across all possible healthcare expenses.
4. Two live hosted LLM judges, `zai-org/GLM-5.3-Flash:relay` and `deepseek-ai/DeepSeek-V4.1-Flash-1017`, labeled all 84 cases without seeing retrieval predictions. Their labels agreed on all cases (84/84), so a third `Qwen/Qwen3.5-4B` judge was not needed. Both models used the same catalog and instruction schema, so their errors may be correlated; **neither reviewer is a human insurance professional**.
5. Only after complete AI-judge annotation, froze the manifest, annotation SHA256, model IDs, source-file SHA256 fingerprints, candidate taxonomy and the full-catalog routing configuration. Frozen input has no final category labels; inference does **not** accept or read the annotation file.
6. Actual hosted Superlinked SIE ran `BAAI/bge-m3` embeddings and **`Qwen/Qwen3-Reranker-4B` over all 21 categories** for 84 synthetic queries. Preserved raw reranker ranks and labeled contextual overrides as separate `hybrid_top1` values; no mock inference or lookup of expected labels.
7. Scored only after inference. No same-data tuning or score manipulation occurred after the v2 labels were frozen. All commands used an isolated Git worktree so concurrently changing unrelated files could not silently invalidate the source hashes.

## Measured results — new, frozen AI-judge sample

| Metric | Result |
|---|---:|
| Cases | **84** |
| Raw hosted 4B reranker top-1 | **72/84 = 85.71%** |
| Context-adjusted top-1 (reranker + explicit lexical context rules) | **80/84 = 95.24%** |
| Raw reranker recall@5 | **83/84 = 98.81%** |
| Contextual overrides differing from raw model | **8** |
| Hosted request failures | **0/84** |
| Human-verified ground truth | **No** |
| Qualified medical/insurance sign-off | **No** |
| Insurer policy coverage decisions / payable estimates | **None** |
| **Numerical ≥95% target for contextual system, against AI consensus** | **Yes** |
| Raw reranker alone ≥95% | **No** |
| **Formal Phase 4 acceptance under original independent-review protocol** | **Not closed** |

Errors against AI labels for the contextual system were four cases: `phase4-v2-002` room accommodation → ICU, `phase4-v2-007` medicines → consumables, `phase4-v2-010` operating-theatre charges → surgery, and `phase4-v2-049` medical-device hire → ICU. Their source phrases, raw ranks and model responses remain in the private files for development; these 84 cases are **now exposed**, so a further change needs a genuinely new held-out benchmark.

**Critical metric definition:** 95.24% is **not** the pretrained reranker's top-1 accuracy. It is a hybrid terminology-routing score with explicit rule overrides. It is also **not** independently verified accuracy on real patient invoices, coverage decisions, payment eligibility or professional sign-off.

## Traceability

- New manifest SHA256: `cc6141585a17c4729a7a86de812bc48f02d5b5d51f03907cae679b82fbaa2fe9`
- AI annotation JSON commitment: `9b21a106f6735e508031c407c97848b5b2377bd1bc959427499df8ff80d24e58`
- Predictions canonical JSON SHA256: `3eb0d50a3659d50b7d514c0d32bb60181330c98fc4a205c037cde5a824b0242b`

Private Git-ignored evidence is saved at `work/prospective-expense/ai-judge-v2-20261130/`, including `unlabeled.json`, `judges/judge-config.json`, each judge batch, `judges/final-annotations.json`, `frozen.json`, `predictions.json` and `score.json`. No API credential is committed.

## Reproducible commands

Run on an **entirely new** synthetic manifest, not on this exposed 84-case set. The commands refuse to overwrite outputs:

```sh
node scripts/create-phase4-v2-manifest.js <new-manifest.json> [<earlier-manifest.json>]
node --env-file=.env.local scripts/llm-judge-expenses.js <new-manifest.json> <new-judge-folder>
node scripts/phase4-v2-eval.js freeze <new-manifest.json> <new-judge-folder/final-annotations.json> <new-frozen.json>
node --env-file=.env.local scripts/phase4-v2-eval.js infer <new-frozen.json> <new-predictions.json>
node scripts/phase4-v2-eval.js score <new-frozen.json> <new-predictions.json> <new-judge-folder/final-annotations.json> <new-score.json>
```

Validation of this code snapshot: **132/132 automated tests passed**, 229 offline assertions across 38 insurance guard scenarios passed, Compose check, real Chrome approval/download acceptance and fresh Docker smoke passed. The source-pinned evaluation must be verified again from the resulting selective Git commit.

## Remaining formal acceptance and ethical limits

AI-as-judge was explicitly requested as an alternative evaluation method. It provides reproducible **AI-consensus** evidence, not the independently credentialed human/domain gold originally required for qualified Phase 4 sign-off. Therefore `qualified_phase4_accepted=false` is deliberate and must stay false without an externally verified qualified acceptance record. Do not imply insurer reimbursement approval, clinical/insurance endorsement or ability to calculate payable amounts.

A representative, prospectively sampled evaluation with independently verified human annotations is needed before a public real-world accuracy claim. Any later revised system must use newly unseen cases, not tune repeatedly on this pilot to manufacture 95%.
