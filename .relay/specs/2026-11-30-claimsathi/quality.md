# Quality bar

## README outline
One-line pitch; workflow/input/action/proof disclosure; Docker quickstart; local/fixture/live mode distinction; architecture; configuration table; tests; synthetic-data warning; export/demo guide; limitations; license. Current README includes these sections.

## Docs set
`.relay/specs/2026-11-30-claimsathi/` is the spec; `docs/adr/` and a production `docs/runbook.md` are deferred because this local demo has no hosted service or migration system. Before production, add runbook, backup/restore, incident response and deletion procedures.

## Code quality gates
`node --check` validates JavaScript syntax; Node built-in `node:test` validates API and policy-rule behavior. `npm run verify` runs code checks, API tests and spec/PDF/secret-pattern deliverable checks. GitHub Actions runs install, syntax tests and `docker compose config`. No static type checker or coverage floor is configured because M1 uses plain JavaScript and has a small API surface; add typed contracts and coverage instrumentation before production use.

## Definition of Done
1. Requirement and acceptance criteria mapped.
2. Input validation and safe errors implemented.
3. Unknown facts and uncertainty preserved.
4. Tests pass without weakened assertions.
5. No patient content in logs or real patient records in fixtures.
6. Docs/demo instructions updated.
7. Keyboard, responsive layout, focus visibility and reduced motion checked.
8. Task status and evidence recorded.

## Human review checklist
Arithmetic and abstention, policy provenance, file isolation, untrusted-document handling, approval gating, no forged signatures/certifications, tests, accessibility, docs and runtime reset.

## Observability
M1 only logs process startup; it does not log request payloads or patient details. Before hosted deployment add redacted request duration, processing outcomes, provider latency/status, and non-content lifecycle audit events. Never log document contents, names, policy IDs or raw transcripts.
