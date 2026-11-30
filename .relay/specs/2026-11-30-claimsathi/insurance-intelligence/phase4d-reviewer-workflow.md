# ClaimSathi Phase 4D — offline blind reviewer assignment and annotation collection

Date: 2026-11-30. Status: **engineering verification only**. No actual reviewers appointed, authenticated or independently verified; no new blind SIE benchmark run; no medical/insurance validation, coverage or insurer payable decisions.

## Scope

`reviewer-assignments.js` and `scripts/reviewer-assignments.js` add an **offline, pseudonymous** annotation workflow above Phase 4C's existing frozen-manifest/annotation-hash/inference/scoring gates.

- An unlabeled *synthetic-only*, previously unseen 42+-case expense manifest is validated by the existing Phase 4C protocol. The new roster supplies at least **three unique opaque reviewer IDs**, with no personal names, contact details or credentials. Reviewer ID strings are self-provided and **do not authenticate identity or independence**.
- Each case is assigned two distinct primary reviewers and a distinct third reviewer. Rotation balances assignments. Every case-role receives its own cryptographically random 256-bit bearer token. The assignment plan stores SHA-256-derived token commitments; individual primary reviewer templates contain only their own case queries and assigned tokens. A separately sealed folder contains third-reviewer templates; those must **not be distributed initially**.
- Templates include a category chosen from the versioned public terminology catalog, at least a 12-character justification and an explicit `independently_reviewed: true` self-attestation. Before submission, fields are blank, and all packets state `reviewer_identity_verified: false`. Source queries must match the unchanged manifest exactly.
- The collector validates case/role/reviewer assignment, token hash, unique submissions, category taxonomy, note length, independence attestation and both primary reviews per case. It fails closed for missing/duplicate/forged submissions. Reviewer disagreement requires the assigned third review; no unnecessary third reviews are permitted.
- The adjudication issuer checks all primary submissions, releases only sealed tokens for disputed cases, and does **not reveal primary reviewers' category votes** to the adjudicator. It cannot prove the adjudicator did not communicate with the other reviewers elsewhere.
- Generated private folders have POSIX mode `0700`, token-bearing packet and assembled annotation files `0600`. Input submissions must be regular, non-symlink files. This is **local file isolation**, not enterprise authentication, secure messaging, verified human independence or encrypted storage. Anyone who gains access to a token can impersonate its holder. The assignment plan and working files must be protected from tampering by ordinary local OS permissions and an external controlled-review process.

## Operations

Create an isolated working directory that Git ignores (e.g. `work/phase4d/`), **never** paste token-bearing packets into chat or version control.

1. Prepare the Phase 4C unlabeled manifest `work/phase4d/new-manifest.json`. A pseudonymous roster example is:
   ```json
   {"schema_version":"1.0","reviewers":["opaque-reviewer-01","opaque-reviewer-02","opaque-reviewer-03","opaque-reviewer-04"]}
   ```
   IDs here are placeholders for real assigned independent reviewers, **not** evidence that such reviewers exist.
2. Create assignment templates:
   ```sh
   node scripts/reviewer-assignments.js assign work/phase4d/new-manifest.json work/phase4d/roster.json work/phase4d/assignment
   ```
   Keep `assignment/assignment-plan.json` with the coordinator. Distribute each file in `assignment/primary-private/` **only to its designated reviewer**, using an external secure channel. Never distribute `assignment/adjudicator-sealed-do-not-distribute/` before discrepancies are identified.
3. The two primary reviewers independently fill `category`, a source-based `note`, and `independently_reviewed: true`. They leave the token, ID, role, query and manifest reference unchanged. Collect completed primary packets as separate JSON files in `work/phase4d/primary-submissions/`.
4. Issue third-review templates *only if disagreement*:
   ```sh
   node scripts/reviewer-assignments.js adjudications work/phase4d/new-manifest.json work/phase4d/assignment/assignment-plan.json work/phase4d/primary-submissions work/phase4d/third-issued work/phase4d/assignment/adjudicator-sealed-do-not-distribute
   ```
   Deliver the issued third packets through a separate secure channel. The recipient selects a category and explains it without seeing the prior votes. Put completed third packets alongside the primary submissions in a **new** `work/phase4d/all-submissions/` directory, using distinct filenames (`primary-...`, `third-...`).
5. Produce an annotation file accepted by the existing Phase 4C freeze:
   ```sh
   node scripts/reviewer-assignments.js assemble work/phase4d/new-manifest.json work/phase4d/assignment/assignment-plan.json work/phase4d/all-submissions work/phase4d/new-annotations.json
   node scripts/prospective-expense-eval.js freeze work/phase4d/new-manifest.json work/phase4d/new-annotations.json work/phase4d/new-frozen.json
   ```
   Freeze **before** running SIE. The freeze hashes the labels but never copies them into the label-free inference payload; it also pins model IDs, catalog and source-code fingerprints.
6. When independent reviewers and hosted SIE authorization actually exist:
   ```sh
   node scripts/prospective-expense-eval.js infer work/phase4d/new-frozen.json work/phase4d/new-predictions.json
   node scripts/prospective-expense-eval.js score work/phase4d/new-frozen.json work/phase4d/new-predictions.json work/phase4d/new-annotations.json work/phase4d/new-score.json
   ```

All artifact-writing commands reject existing output files/directories to avoid accidental overwrites; do not reuse an exposed dataset for a new acceptance measurement.

## Tests

`test-reviewer-assignments.js` and `test-reviewer-cli-hardening.js` cover 42 synthetic case assignments, token and reviewer-role isolation, original-query/manifest integrity, missing/duplicate/foreign submissions, malicious categories, missing attestation, notes, two-way agreement, mandatory third adjudication, no adjudication when there is no dispute, POSIX permissions, sealed third templates, symlink rejection, and actual CLI-to-Phase4C freeze integration. **All reviewers and annotations in this test are fabricated engineering fixtures**, not independently obtained labels.

Run:
```sh
node --test test-reviewer-assignments.js test-prospective-expense-benchmark.js
npm run verify
node scripts/check-compose.js
npm run browser:acceptance
DOCKER_CONTEXT=kiri CLAIMSATHI_HOST_PORT=3001 npm run docker:smoke
```

## Unresolved gates

1. No reviewer directory, identity provider, validated professional credential, attestation of truly independent reviews, or secure distributed submission service exists. The offline bearer-token workflow is **not suitable for patient data** or an untrusted shared filesystem.
2. No new blind data were supplied and no hosted SIE inference was run for Phase 4D. Historical expense top-1 remains **37/42 (88.1%)** on the already inspected data. The blind ≥95% top-1 accuracy gate is **open**.
3. Full-text policy clause retrieval requires independent expert gold annotations. Existing 36/36 recall@5 measures synthetic paraphrased rule-contract retrieval, not applicability.
4. No financial rules were newly activated, no insurer payables were calculated, and no claims were submitted.
