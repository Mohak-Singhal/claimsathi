# Repository structure and local-only evidence

ClaimSathi uses one primary Git branch, `main`, and one normal working tree. Local experiments, private invoices, and generated provider outputs must not be committed or uploaded.

## Source layout

| Path | Purpose |
| --- | --- |
| `server.ts` | TypeScript HTTP server source (build emits ignored `server.js`) |
| `src/` | Claim workflows, OCR/document extraction, review, policy references, security and provider interfaces |
| `public/` | Browser application and synthetic demo |
| `tests/` | Portable tests, browser-backed synthetic tests, and restricted-evidence tests |
| `scripts/` | Development commands, deterministic evaluation, preflights and operator utilities |
| `data/` | Versioned public/synthetic reference data and test fixtures |
| `docs/` | Current release/operations guidance, architecture notes and historical experiments |
| `.github/` | CI, dependency updates and collaboration templates |

Do not copy private user files or secrets into the source directories. The Dockerfile copies only explicit runtime locations, not the whole development checkout.

## TypeScript build and type safety

Backend application modules (`src/`), CLI tools (`scripts/`), tests (`tests/`),
and evaluation utilities (`external-eval/`) use TypeScript source. Run
`npm run build` after `npm ci`; it compiles to ignored, colocated CommonJS
`.js` files to preserve the existing Node module resolution and test fixtures.
`npm run typecheck` enforces the strict TypeScript configuration and `npm run
check` performs the build and checks the emitted JavaScript syntax.

**Transitional type-safety limitation:** This first conversion preserved the
existing JavaScript behavior rather than rewriting hundreds of inference
boundaries. Files annotated `@ts-nocheck` are *not* statically type-checked,
even though the compiler project is configured in strict mode. Their implicit
types require subsequent incremental remediation. A green CI result does not
mean every converted file is statically type-safe. Browser sources in
`public/` remain JavaScript because browsers load the emitted script files
directly.

The Docker image has a compiler-enabled builder stage and a separate runtime
stage containing only generated JavaScript and production dependencies.

## Recommended checks

```sh
npm ci
npm run check
npm run lint
npm run test:portable
npm run security:verify
npm run compose:check
```

The portable test suite runs without the ignored `work/` archive or a provider key.
The security runner validates an explicit list of 11 test files, executes each
in an isolated process, and fails on any failed assertion or three-minute per-file
timeout. This prevents a dangling synthetic HTTP server or browser fixture from
silently hanging the CI job.

Certain historical evidence tests in `npm test` need a separately controlled
private archive and must never be treated as independent real-bill production
validation.

## Product specifications

Versioned product specifications, task ledgers, API descriptions, and JSON Schema
contracts now live in `docs/specs/claimsathi/`. The former tool-specific
hidden directory has been removed.

## Private local evidence

The following remain outside the public Git history: `work/`, `data/cases/`, `data/files/`, private root-level images in `data/`, `.env.local`, provider responses and development caches.

To temporarily replay a controlled local historical evaluation, a trusted operator may place an ignored `work/` directory in the checkout or link an existing archive:

```sh
ln -s "/absolute/path/to/private-evidence/work" work
# Run only the explicitly authorized local replay
unlink work
```

Do not put this private evidence in `data/` tracked fixtures, a Docker build context, GitHub Issues or an Actions artifact. A passing synthetic test is not authorization to process patient data. See [release approval gates](RELEASE_CHECKLIST.md) and [security guidelines](../SECURITY.md).

## Git workflow

Keep one checkout and `main` as the single permanent branch. Use a clean working tree and let GitHub Actions validate pushed changes. For collaborative changes, temporary fork branches or review branches can be deleted after merging; avoid maintaining parallel long-lived release branches. Never force-push to `main` as a routine workflow.

The previous branch histories were preserved separately during the December 2026 consolidation. A Git bundle is a recovery artifact, not a second worktree or a branch in the active repository.
