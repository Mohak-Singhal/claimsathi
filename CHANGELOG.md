# Changelog

Changes are recorded here for maintainers and reviewers. A dated entry does **not** mean production or real-patient use is authorized.

## Unreleased — repository readiness cleanup (2026-12-03)

### Repository and maintainability
- Simplified the GitHub landing page; moved the previous detailed engineering/hackathon README into `docs/ENGINEERING_HISTORY.md`.
- Added contributing guidance, security reporting, a pull-request template, a release checklist and editor defaults.
- Improved Git ignore rules, Docker build-context exclusions, CI checks and dependency-update pull-request configuration.
- Moved long syntax-check and test file lists into explicit, readable manifests.
- Reformatted the Dockerfile's explicit module allowlist and removed duplicate module entries.
- Consolidated Git into one local/remote `main` branch and one working tree; preserved older Git history in a verified recovery bundle outside the repository.
- Moved core modules into `src/`, 129 regression files into `tests/`, and architecture notes into `docs/engineering/`.
- Relocated local-only evidence, private screenshots, and credentials outside the Git checkout.
- Isolated all 11 security test files into bounded processes, so a stuck CI fixture fails with a named error.
- Updated GitHub checkout and Node setup actions to Node 24-based releases, pinned to verified commit SHAs.

### TypeScript and spec migration
- Moved all 37 versioned product specifications and JSON Schema contracts from
  the hidden tool-specific directory into `docs/specs/claimsathi/`.
- Converted 308 Node.js source, test and evaluation files to `.ts`; untracked
  JavaScript is now emitted during the build for Node compatibility.
- Added compiler settings, TypeScript lint parsing, a production builder stage,
  and CI checks for compilation, tests and a Docker image build.
- **Type-safety debt remains:** legacy dynamically typed modules carry explicit
  `@ts-nocheck` markers pending interface and inference cleanup. The strict
  compiler validates only non-suppressed TypeScript modules.

### Engineering
- Updated synthetic PDF provider stubs to match the page-aware OCR interface.
- Preserved actual provider model identity on page-aware PDF extraction, including same-model retry safeguards.
- Updated the Dockerfile dependency test to parse continued COPY instructions.

### Release boundary
Production use with real patient information remains blocked on independent accuracy validation, external privacy/security sign-off and operational authorization. See [release checklist](docs/RELEASE_CHECKLIST.md) and [commercial readiness](docs/commercial-mvp-readiness-2026-12-03.md).
