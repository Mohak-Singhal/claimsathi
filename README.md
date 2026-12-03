# ClaimSathi

**Evidence-backed preparation of Indian health-insurance reimbursement claims.**

ClaimSathi helps a claimant or claims reviewer organize documents, reconcile bill amounts, identify missing information, and prepare a source-linked package for **human review**. The interface supports English, Hindi, and Hinglish workflows, with optional consent-controlled document intelligence.

> **Release status — pilot candidate, not production-authorized.** This repository is suitable for a local **synthetic-data demo** and design-partner evaluation. It is **not approved for real patient data or a public production deployment**. Real-bill OCR accuracy, privacy/security approvals, and customer-specific operational validation remain open. See [commercial readiness](docs/commercial-mvp-readiness-2026-12-03.md), the [production remediation tracker](docs/PRODUCTION_REMEDIATION_TRACKER.md), and the [release checklist](docs/RELEASE_CHECKLIST.md).

## What it does

- **Claim intake:** collect a hospitalization narrative and categorize supporting documents.
- **Evidence review:** retain source references, record claimant confirmations and corrections, and flag unresolved information.
- **Financial checks:** reconcile amounts using deterministic arithmetic; keep unsupported coverage and payable amounts unknown.
- **Reviewer-controlled export:** require approval before generating a local preparation package.
- **Optional SIE-assisted extraction:** run only with explicit consent, configuration, and applicable provider safeguards. The offline demo requires no API key.

ClaimSathi **does not** submit claims to insurers, adjudicate coverage, determine eligibility, provide medical advice, or guarantee reimbursement. Recorded synthetic evaluations are not proof of accuracy on real bills.

## Run locally

**Requirements:** Node.js 22 or later and npm. No hosted inference credentials are needed for the local demo. The OCR/PDF tests also require Poppler utilities (`pdfinfo`, `pdftotext`, and `pdftoppm`); install `poppler` with Homebrew on macOS or `poppler-utils` with apt on Ubuntu. CI and the Docker image install the required package.

```sh
npm ci
npm run build
npm start
```

Open **http://localhost:3000**. Use **Try a synthetic sample** to explore the reviewer flow without uploading personal documents. The separate recorded-evidence demonstration is at **http://localhost:3000/hackathon-demo.html**; its historical hosted results are labeled as such, not presented as new inference.

Alternatively, with Docker and Compose installed:

```sh
docker compose up --build
# If port 3000 is occupied:
# CLAIMSATHI_HOST_PORT=3001 docker compose up --build
```

Stop the demo with `docker compose down`. Its runtime storage is for local demonstration; **do not enter real patient information into a default demo instance or expose it to an untrusted network**. See [safe configuration](.env.example) before enabling optional integrations.

## Verify the repository

```sh
npm run check            # TypeScript build/type checking + emitted JavaScript syntax
npm run lint             # Correctness lint
npm run test:portable    # Clean-checkout, synthetic tests
npm run security:verify  # Security-focused regression tests
npm run compose:check    # Compose configuration checks
```

`npm run verify` runs a broader suite, including tests and local evaluators whose historical-evidence requirements may differ. Some optional browser and container checks require Chrome or a Docker engine. Hosted SIE evaluation commands can incur charges; **do not run live evaluation or enable production dispatch as part of routine verification**.

The Node.js runtime executes JavaScript built from TypeScript sources. Generated
`server.js` and other backend JavaScript artifacts are excluded from Git.
Browser-side JavaScript under `public/` remains browser-delivered JavaScript.
See [TypeScript migration status](docs/REPOSITORY_STRUCTURE.md#typescript-build-and-type-safety).

CI is defined in [GitHub Actions](.github/workflows/ci.yml). Passing automated tests validates the implemented engineering behavior only; it does not satisfy external release authorization.

## Project map

| Location | Responsibility |
| --- | --- |
| `server.ts` | TypeScript HTTP application source (`server.js` generated) |
| `src/` | Claim routes, OCR, document intelligence, policy evidence, security, and business logic |
| `public/` | Claimant interface, review views, and synthetic demonstrations |
| `tests/` | Unit, integration, synthetic browser, and security regression tests |
| `scripts/` | Developer tooling, local evaluations, and operating preflights |
| `data/policies/`, `data/expense-catalog/` | Versioned reference data, **not** authoritative coverage decisions |
| `docs/` | Release and operating guides, architectural notes, and historical evidence |
| `work/` (ignored, optional) | Local-only evidence archive; not part of the public repository |

## Documentation

- [Repository structure and local evidence](docs/REPOSITORY_STRUCTURE.md)
- [Release checklist and acceptance gates](docs/RELEASE_CHECKLIST.md) and [changelog](CHANGELOG.md)
- [Commercial MVP readiness and current blockers](docs/commercial-mvp-readiness-2026-12-03.md)
- [Pilot kit](docs/commercial-pilot-kit.md) and [customer discovery](docs/commercial-customer-discovery.md)
- [Production operations and security gates](docs/phase7-operations-and-gates.md)
- [OCR validation limitations](docs/ocr-real-india-validation.md)
- [Hackathon submission and reproducible synthetic evidence](docs/hackathon-submission/CLAIMSATHI-SUBMISSION.md)
- [Archived engineering and hackathon history](docs/ENGINEERING_HISTORY.md) — dated results, limitations, and original detailed setup

## Contributing and security

Review [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request and [SECURITY.md](SECURITY.md) before reporting a vulnerability. Do not commit credentials, invoices, patient information, or locally generated case data. Local `.env.*` files other than `.env.example`, runtime folders, and development caches are excluded by Git.

## License

[MIT](LICENSE). ClaimSathi is an independent preparation tool, not an insurer, TPA, or substitute for qualified review.
