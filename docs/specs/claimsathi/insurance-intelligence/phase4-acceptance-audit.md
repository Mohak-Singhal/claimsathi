# ClaimSathi Phase 4 — acceptance audit and evidence boundary

Date: 2026-11-30. Status: **NOT CLOSED**. This document records a deliberately fail-closed completion check, not a claim of independent accuracy or professional sign-off.

## Rechecked prerequisites

- Phase 4A: real Chrome approval and four local package exports passed (synthetic only).
- Phase 4B: historical hosted SIE expense top-1 = **37/42 = 88.1%**, below 95%. Saved reranker recall@5 = **42/42**, but this is not top-1. The previously inspected 42 queries cannot serve as a fresh blind post-change benchmark.
- Phase 4B clause benchmark: saved hosted source-linked paraphrased **rule-contract retrieval** top-five = **36/36**. This is not full-text clause applicability or insurer coverage review.
- Phase 4C/D: source- and model-hashed prospective freeze, independent dual-review *workflow*, token-based pseudonymous reviewer assignments, disagreement adjudication and local file protections have been implemented and tested. These tools **do not authenticate reviewer identity or independence**.
- A **schema-valid unlabeled prospective synthetic manifest containing 84 queries** exists in the ignored `work/prospective-expense/unlabeled.json` folder; its existence and exact-string novelty checks do **not** prove semantic novelty, independent annotation, authentic source documents or model accuracy. No corresponding real reviewer annotations or frozen model predictions have been provided.
- No configured `SIE_API_KEY` or `SIE_BASE_URL` was available in the remote runtime at this check. This is a local configuration observation, not a claim that no SIE credentials exist elsewhere.
- Parallel Phase 5/7/8 and pitch work in the working tree is **out of scope** and must not be staged as Phase 4 evidence.

## Read-only completion command

```sh
npm run phase4:gate -- --manifest work/prospective-expense/unlabeled.json
```

The `scripts/phase4-acceptance.js` command reports the prospective manifest count, the original expense baseline, policy rule-contract retrieval status and individual evidence gates. It deliberately exits with code **2** while the gate remains open, so automation cannot mistake a missing independent sign-off for a passing release.

When independent annotation and hosted inference artifacts actually exist, run:

```sh
npm run phase4:gate -- \
  --manifest work/prospective-expense/unlabeled.json \
  --frozen work/prospective-expense/frozen.json \
  --annotations work/prospective-expense/annotations.json \
  --predictions work/prospective-expense/predictions.json \
  --output work/prospective-expense/phase4-gate-audit.json
```

This checks the original frozen manifest, code/model/catalog fingerprints, annotation hash commitment, completeness, errors and **full-denominator top-1**. Even a verified numerical result of 95% or greater is clearly labeled **not professionally qualified**. The checker cannot authenticate reviewers or qualify an insurance professional, and is *not intended* to mark the phase closed on its own. A separate independent acceptance record must establish reviewer identity, gold quality, representative sampling and permission to make a release claim.

The optional `--output` writes a local file mode `0600`, refuses overwrite, and **does not include raw query text, labels or API credentials**. Keep any reviewer tokens, source data, labels and model predictions under the ignored private working directory; do not commit them as fabricated or certified evidence.

## Exact remaining actions needed to close Phase 4

1. Verify that the proposed 84 synthetic cases are genuinely new, representative, correctly categorized, and not used for tuning.
2. Assign **actual independent human reviewers** with independently verified identity and appropriate domain competence. Obtain source-linked first and second reviews, resolve conflicts through an independent third reviewer, and preserve the annotation audit.
3. Freeze the verified gold labels and the exact source/model/catalog environment **before** SIE inference.
4. Arrange legitimate hosted SIE access; run the frozen evaluation without looking at labels, including failed requests and abstentions in the denominator.
5. Establish at least **95% actual independently reviewed top-1 expense-category accuracy**, with separately reported recall@5, selective precision, coverage, confusion matrix and uncertainty. A borderline 42- or 84-case measurement is not a substitute for a representative independent sample and professional sign-off.
6. Obtain independently documented approval of labeling and evaluation evidence. Even then, a terminology-classification gate does **not** authorize insurer payable estimates, benefit denial, coverage adjudication, production processing of sensitive health data, or external insurer submission.

The code cannot honestly satisfy those external factual requirements without the reviewer records and hosted evidence.

## Verification

`test-phase4-acceptance.js` verifies the fail-closed live-gate states: no labels, malformed or modified manifest/annotations, corrupted predictions or invented payable, non-overwrite of audit output, and a fabricated perfect mock score that **still fails** qualification. Mock outputs are engineering-only and never reported as genuine model accuracy.

Independent validation of the committed patch uses a separate clean Git worktree and no hosted credentials. All Phase 4 acceptance gates remain blocked unless their genuine evidence is supplied.

## Source identity / UI candidate integrity follow-up — 2026-12-01

`policy-clause-retrieval.js` filters each candidate's citations to **the exact selected policy URL and SHA-256**, including multi-source input refs; it never cites the unrelated first ref. The claimant UI suppresses stale SIE candidate rankings unless saved UIN/version/citation identity matches the current verified profile, and explicitly labels raw model score as **not a calibrated probability**. Phase 3 source excerpt anchoring was separately hardened. This does not improve measured SIE ranking by itself. The existing expense benchmark remains **37/42 (88.1%)** top-1, below 95%, while paraphrased rule-contract recall@5 is **36/36**. A new private read-only gate report `work/phase3-4/phase4-acceptance-v1.json` confirms 84 unlabeled synthetic cases and still refuses formal acceptance due missing externally verified annotations, real blind predictions, domain reviewer identity and signoff (`phase4_closed=false`, exit 2). Full technical report: `docs/phase3-4-engineering-and-acceptance-2026-12-01.md`.
