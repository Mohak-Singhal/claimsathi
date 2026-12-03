# ClaimSathi commercial pilot kit

**Offer:** a customer-controlled, human-reviewed hospital-bill intake and evidence-preparation pilot. The buyer receives source-linked extracted fields, page-aware bill tables, arithmetic and evidence-gap flags, and a reviewable claim-preparation packet. The product does not make coverage, eligibility, admissibility, insurer-payable, or payment decisions and does not submit claims on the customer's behalf.

## First buyer hypothesis

Start discovery with one TPA or insurer claims-operations team that handles reimbursement documents and has a human bill reviewer. This is a hypothesis to validate with a design partner, not a claim of existing integration or customer demand. Keep the pilot to one intake queue and one document bundle: hospital invoice plus related payment/settlement evidence. A broker or employer benefits desk may be a later buyer after the first workflow is proven.

## Proposed paid pilot boundary

- One customer tenant and a named customer operations owner.
- One agreed document intake path and one export shape; customer claims-system integration is scoped and approved before any production connection.
- A time-boxed cohort selected by the customer. Start with synthetic or lawfully authorized, de-identified documents in a customer-approved environment.
- Customer reviewers confirm or correct every field used in the handoff. Unsupported or contradictory values remain on hold.
- No autonomous policy adjudication, claimant/insurer communication, external claim submission, denial, settlement recommendation, or payout calculation.
- No SIE processing unless the customer has approved the specific vendor/model/data region and terms, the source is authorized for that purpose, and an operator has explicitly authorized a bounded credit budget. Offline scorecards never call SIE.

## Pilot success measures

Agree thresholds with the buyer before the cohort is processed. Do not retrofit thresholds to achieved results.

| Measure | How to calculate | Evidence and limit |
|---|---|---|
| Reviewer time | Paired manual-baseline minutes minus assisted review minutes | Requires customer-observed baseline with the same case mix; report distribution as well as aggregate. |
| Rework | Number of customer review round trips per case | Workflow efficiency indicator, not OCR accuracy. |
| Review holds | Cases held for quality, missing evidence, or financial conflict / total cases | A hold can be correct safe behavior; do not optimize by suppressing holds. |
| Monetary corrections | Corrected monetary fields / monetary fields reviewed | Human-review observation. It is not a standalone model error rate without independently verified source truth. |
| Unresolved money | Monetary fields still unresolved after review | Report count and reason; never turn it into a guessed value. |
| OCR quality | Independently scored exact row, exact amount, total, and page metrics | Requires authorized source documents, frozen held-out data, independent annotations and source-page verification. |
| Operating cost | Verified debited credits and other customer-approved costs | Keep quoted, settled, and unknown charges separate. Unknown is not zero. |

`node scripts/evaluate-commercial-pilot.js --schema` prints the machine-readable input contract. `node scripts/evaluate-commercial-pilot.js <privacy-safe-pilot-json>` computes operational measures without network access. The accepted input schema is intentionally narrow: token hashes, numeric measurements, controlled reason codes, and billing status only. It rejects free-form and unknown fields to reduce accidental inclusion of patient information. Hashes do not prove de-identification or authorization. Keep the JSON input in the customer-approved protected location and do not commit it.

The report explicitly labels OCR accuracy as unmeasured. Use the separate authorized real-bill intake and scoring workflow for accuracy; do not use pilot correction rates as a substitute.

## Reviewer workflow required for a pilot

1. Customer reviewer opens the original document beside the extracted record and page evidence.
2. Reviewer confirms, corrects with rationale, or holds each uncertain monetary field; original OCR and source evidence remain immutable.
3. The server records reviewer identity/role, assignment, revision, source references and audit state. A stale revision or failed audit integrity check blocks review completion.
4. The final artifact is exported only under the customer's role and guard controls, with destination-specific receipts where required.
5. A customer owner reviews the aggregate scorecard and every unresolved/held case before the pilot outcome is accepted.

The existing Phase 6 reviewer interface and assignment/review services provide the engineering base. A real customer's identity lifecycle, permission model and review queue still require deployment integration and customer acceptance.

## Before any real-record pilot

- Obtain a named customer owner, written purpose and permitted-data scope, documented authorization, and qualified privacy/security review.
- Confirm whether and how the customer can lawfully provide the data, who is controller/processor for the workflow, and the applicable notice, access, retention, deletion and incident duties with customer counsel/privacy staff.
- Approve any external processor, model, region, terms, retention and egress. De-identification must be reviewed from the visible document and embedded metadata; filename scrubbing alone is insufficient.
- Configure customer OIDC, tenant/role mapping, TLS, protected keys/secrets, retention, deletion, monitoring, backups and recovery in the target environment. Complete an independent security assessment before production use.
- For accuracy claims, freeze a representative held-out invoice corpus and blind labels before inference; use an independent adjudicator; report quality strata, abstentions, failures, latency, and settled/unknown credits. Do not use public tariff tables as patient-invoice evidence.
- Agree a written exit, data return/deletion, incident escalation, service support, and integration plan.

The current production gate remains blocked; this kit is a pilot definition and measurement aid, not clearance to accept medical records. See [the detailed release gates](phase7-operations-and-gates.md), [real-bill corpus intake](ocr-indian-hospital-bill-corpus-intake.md), and [OCR validation limits](ocr-real-india-validation.md).

Use the [customer discovery and acceptance worksheet](commercial-customer-discovery.md) to record the buyer's workflow, integrations, owners, baseline method and agreed thresholds before the pilot begins.
