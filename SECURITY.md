# Security policy

## Current support status

ClaimSathi is **not authorized for public production or real patient processing**. This repository provides a local synthetic-data demo, engineering controls, and a production deployment *template*. No release is represented as independently security certified.

## Reporting a vulnerability

**Do not post an exploit, credentials, patient data, or sensitive logs in a public GitHub issue.** If GitHub private vulnerability reporting is enabled for this repository, use that channel. Otherwise, contact the repository maintainer privately using an established, trusted channel. Do not assume an unlisted email address is monitored.

Provide a minimal synthetic reproduction, affected component/version, expected impact, and remediation suggestions. Never submit real patient material to reproduce an issue.

## Operating safely

- Keep API keys and encryption keys outside Git. Use protected secret files where the deployment configuration requires them.
- Run the default demo only on a trusted local machine, with synthetic documents.
- Do not publish a network-accessible service without reviewed TLS, identity provider, tenant isolation, incident response, retention/deletion, independent testing, and explicit authorization.
- Do not use synthetic test results as evidence of clinical, policy, privacy, or production correctness.

See [release gates](docs/RELEASE_CHECKLIST.md) and [operations](docs/phase7-operations-and-gates.md).
