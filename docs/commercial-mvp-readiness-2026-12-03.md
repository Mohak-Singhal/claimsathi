# ClaimSathi commercial MVP readiness — 2026-12-03

## Decision

**Commercial product status: design-partner pilot candidate; production sale/use is not approved.** ClaimSathi has substantial OCR, source-evidence, financial-validation, review, authentication, privacy-control and offline-demo engineering. The project does not yet have independently validated accuracy on a lawful, representative Indian hospital-invoice holdout or external production/security/privacy sign-off.

The proposed first workflow is customer-controlled reimbursement bill intake and human review. This is a buyer hypothesis, not evidence of a signed customer or a deployed insurer/TPA integration.

## What the repository can demonstrate

- Historical SIE runs over fictional documents and reproducible offline replay are separate evidence classes. Historical scores remain unchanged; offline replay is not fresh hosted inference.
- Born-digital and mixed-page PDF processing, source hashes, page references, financial checks, uncertainty holds and reviewer corrections have implementation/test coverage.
- Reviewer assignment and expert-review routes/UI exist, with authorization and audit constraints.
- Secure-mode engineering includes OIDC, tenant/role boundaries, encrypted persistence, audit integrity, retention/backup/restore/key-rotation tooling and a production Compose template. Local synthetic checks are not production deployment evidence.
- The authorized real-bill intake/scoring tools fail closed on missing corpus permissions and annotations and keep source documents/labels out of public benchmark outputs.

## Commercial gates and owners

| Gate | Current status | Evidence/next accountable owner |
|---|---|---|
| Buyer fit and measurable workflow | Proposed, not customer-validated | Product owner: interview claims-operations staff; sign one workflow and baseline measures with a design partner. |
| Real bill quality | Blocked | Data owner/privacy reviewer: obtain authorized diverse invoices; annotation lead: double-blind labels plus adjudication; independent evaluator: freeze and report held-out metrics. |
| Reviewer operations/integration | Engineering foundation exists; customer fit unvalidated | Customer operations/IT: validate queue, roles, export schema and claims-system handoff. |
| Privacy and security | Local safeguards exist; external clearance absent | Customer privacy/security and independent assessor: approve processing, vendor terms, threat model/penetration test, retention/deletion and incident plan. |
| Production operations | Blocked | Deployment owner: real IdP/TLS/secrets, monitoring, backups/restore drill, user lifecycle and target-environment verification. |
| Evidence and claims | Historical and offline evidence must stay separately labeled | Product owner: use this readiness page and the pilot kit; no unsupported accuracy, compliance, integration, or savings claims. |

## Pilot measurement boundary

The new offline scorecard reports observed reviewer time, holds, corrections, unresolved fields, rework, and confirmed/unknown SIE credits from a strict, content-free schema. It does not calculate OCR accuracy or infer insurance decisions. Accuracy comes only from the separate authorized and independently labeled corpus path. A hash of a permission/review record is a trace reference; it is not proof that the referenced approval is valid.

## Inference and billing

**No fresh hosted SIE calls were made for this readiness work.** Any future live request requires the repository's explicit authorization, consent, configured bounds and operator approval. Historical confirmed 345 OCR/extraction credits remain a subtotal; guard charges and any unsettled charges remain unresolved unless supported by existing billing evidence. They are not represented as fully reconciled here.

## Go-to-market decision

Proceed to customer discovery and a synthetic or customer-controlled, privacy-approved pilot proposal. Do not market the project as production-ready OCR, autonomous claim adjudication, coverage verification, insurer payable estimation, or a compliant hosted service until the named external gates are independently completed and accepted by the buyer.

### Supporting evidence

- [Real-bill corpus intake/readiness](ocr-indian-hospital-bill-corpus-intake.md) and [OCR validation limits](ocr-real-india-validation.md)
- [Production operations gates](phase7-operations-and-gates.md)
- [Reviewer UI/QA contract](phase6-reviewer-admin-ui-qa.md)
- [Commercial pilot kit and KPI definitions](commercial-pilot-kit.md)
- [Customer discovery and pilot acceptance worksheet](commercial-customer-discovery.md)
