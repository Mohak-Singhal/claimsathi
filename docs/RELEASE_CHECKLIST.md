# Release readiness checklist

**Assessment date:** 2026-12-03
**Current disposition:** **NO-GO for real-patient production use**; local synthetic demonstration and discovery/pilot planning only.

This checklist distinguishes a **GitHub engineering release** (code, docs, tests) from a **regulated/sensitive-data service launch** (external acceptance and operational authorization). A GitHub tag does not grant permission to process patient data.

## Code and repository quality

- [ ] Confirm the intended release branch and review all changes, including untracked files. Never automatically `git add -A` across a mixed local worktree.
- [ ] Review secret/PII and file-license exposure in **every** newly tracked fixture, image, document and evaluation output.
- [ ] Review all application and deployment changes; use an isolated branch/commit for the approved release scope.
- [ ] Run `npm ci`, `npm run check`, `npm run lint`, `npm run test:portable`, `npm run security:verify`, and `npm run compose:check`.
- [ ] Run the applicable browser/API acceptance tests and a reproducible Docker build/smoke on the target platform.
- [ ] Verify GitHub Actions on the target branch; enable branch protection and required reviews after the remote and access policy are confirmed.
- [ ] Review package dependencies, container image, artifacts, permissions and supply-chain risk.
- [ ] Record changelog, release version/tag, rollback instructions, and release evidence.

## Real-patient production authorization (all required)

- [ ] Acquire consent/processing rights for a representative Indian hospital-bill corpus and independent ground-truth annotations.
- [ ] Complete independent held-out OCR and extraction accuracy review, including Hindi/English, scans, tables, error severity, and explicit abstention behavior.
- [ ] Obtain customer/qualified reviewer sign-off on workflows, insurer policy version handling, outputs, and limitations.
- [ ] Complete external security/privacy assessment, threat model, penetration test, retention/deletion policy, breach process, and required legal/vendor reviews.
- [ ] Validate live OIDC, TLS, secrets, tenant boundary, audit trail, backups and restore, monitoring, incident response, and operations ownership in the target environment.
- [ ] Approve hosted inference data transfers, model availability, costs, budget limits and settlement/reconciliation controls before enabling live dispatch.
- [ ] Obtain explicit accountable deployment authorization and a production rollback/disable procedure.

## Evidence and commands

Use [commercial readiness](commercial-mvp-readiness-2026-12-03.md) as the current status report, [operations and gates](phase7-operations-and-gates.md) for deployment requirements, and [OCR evidence limitations](ocr-real-india-validation.md) for evaluation boundaries.

```sh
npm run check
npm run lint
npm run test:portable
npm run security:verify
npm run compose:check
```

`docker-compose.production.yml` is a **configuration template**, not proof of a safe deployment. Its required OIDC/TLS/secret settings and disabled-by-default hosted dispatch are intentional. Do not replace these gates with environment defaults to make a deploy command pass.
