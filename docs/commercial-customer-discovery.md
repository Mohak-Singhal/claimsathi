# ClaimSathi customer discovery and pilot acceptance worksheet

Use this with one claims-operations buyer before configuring any customer data. Record answers in the customer's approved workspace. Do not put patient examples, customer system credentials, or personal data in this repository.

## Discovery session

**Buyer/team:** ____________________  **Date:** ____________________  **Customer owner:** ____________________

### Workflow and current cost

1. Which claim type and document bundle create the most manual invoice-review effort?
2. How many eligible cases enter that queue each week, and what share have multi-page or poor-quality bills?
3. Which systems receive the documents, extracted fields, reviewer notes, and final handoff today?
4. What are the current median and 90th-percentile reviewer minutes per case? How will the baseline be measured on comparable cases?
5. Which monetary fields are rekeyed or corrected most often? Who is authorized to resolve a discrepancy?
6. What constitutes a useful handoff to the existing claims platform? Which identifiers and fields are mandatory?
7. Which cases must always be held or routed to a specialist?

### Buyer and operating owner

8. Who owns the queue, who reviews bills, who handles exceptions, and who approves a software pilot?
9. Who is accountable for identity/roles, security, privacy, vendor review, retention, incident response, and production operations?
10. What measurable outcome would justify continuing after a time-boxed pilot? What result would stop it?
11. What budget owner and procurement path would approve the pilot if the outcome is met?
12. Does the buyer require a specific deployment region, customer-managed keys, private networking, or customer-operated model processing?

### Data and integration gates

- Is the customer authorized to provide each proposed document for this purpose? Evidence owner/reference: ____________________
- Are raw medical documents permitted to remain in the customer environment? Required retention/deletion behavior: ____________________
- Is any external OCR/model processor allowed for this dataset and region? Approved model/terms/retention: ____________________
- Which source-system interface is in scope: secure file transfer / API / manual export / other: ____________________
- Who supplies test credentials, sandbox access, schema examples, and a named integration owner? ____________________
- Which customer approver will verify the privacy and security review before any live document is used? ____________________

If any answer is unknown, keep that work in the synthetic/demo boundary until the buyer resolves it.

## Pilot acceptance contract (complete before the cohort starts)

**Pilot window:** ____________________  **Eligible document/case definition:** ____________________

**Cohort owner and source permission:** ____________________  **Maximum case count:** __________

| Metric | Baseline source/method | Pilot measurement | Customer-agreed pass threshold | Owner |
|---|---|---|---|---|
| Reviewer minutes per case (median / p90) | | | | |
| Cases slower with ClaimSathi | | | | |
| Monetary field corrections / fields reviewed | | | | |
| Cases held by reason | | | | |
| Rework round trips | | | | |
| Exact invoice row/amount/total accuracy on independent gold | | | | |
| Settled SIE credits / unknown billing cases | | | | |
| Export completeness and integration failures | | | | |

**Review and adjudication protocol:** ____________________

**Privacy/security authorization references:** ____________________

**Stop conditions:** ____________________

**Data return/deletion and backup handling:** ____________________

**Customer acceptance sign-off and date:** ____________________

Do not treat blank thresholds or unsigned fields as acceptance. A pilot result is specific to its cohort and workflow; it is not a generalized accuracy, compliance, or insurer decision claim. See the [commercial pilot kit](commercial-pilot-kit.md) for scope and the [real-bill intake protocol](ocr-indian-hospital-bill-corpus-intake.md) for accuracy data prerequisites.
