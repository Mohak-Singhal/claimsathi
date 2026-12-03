# Documentation

ClaimSathi's repository supports a **local synthetic-data demonstration and a controlled pilot evaluation**, not an independently authorized real-patient production service.

## Start here

- [Project overview, local setup and tests](../README.md)
- [Repository layout and private evidence handling](REPOSITORY_STRUCTURE.md)
- [Release criteria and current no-go gates](RELEASE_CHECKLIST.md)
- [Commercial pilot readiness](commercial-mvp-readiness-2026-12-03.md)
- [Contributing](../CONTRIBUTING.md) and [security reporting](../SECURITY.md)

## Product, operations and evaluation

| Area | Recommended reference |
| --- | --- |
| Pilot scope | [Commercial pilot kit](commercial-pilot-kit.md) |
| Customer research | [Customer discovery worksheet](commercial-customer-discovery.md) |
| Deployment and privacy controls | [Operations and release gates](phase7-operations-and-gates.md) |
| Secure mode | [Secure-mode implementation notes](phase7-secure-mode-delivery.md) |
| OCR validation | [Real-India evaluation scope and limitations](ocr-real-india-validation.md) |
| Human reviewer UX | [Reviewer administration and QA](phase6-reviewer-admin-ui-qa.md) |
| Historical proof / demo | [Hackathon submission index](hackathon-submission/CLAIMSATHI-SUBMISSION.md) |
| Prior technical README | [Engineering history archive](ENGINEERING_HISTORY.md) |

## Technical architecture and security

- [Policy full-text architecture](engineering/phase5b-fulltext-policy-intelligence.md)
- [Arithmetic verification worksheet](engineering/phase6-independent-arithmetic-worksheet.md)
- [Controlled reviewer process](engineering/phase6-controlled-expert-review.md)
- [Secure-mode assessment](engineering/phase7a-security-assessment.md)

## Reading the evidence correctly

Historical hosted-inference runs, offline synthetic tests, browser demonstrations, and independent real-world validation are **distinct evidence categories**. Passing a synthetic test does not establish insurance correctness, safety with patient data, independent security clearance, or production authorization.

The other dated files in this folder preserve engineering experiments, evaluations, and handoffs for traceability. Treat them as historical records rather than current product instructions. Use the [release checklist](RELEASE_CHECKLIST.md) and [commercial-readiness decision](commercial-mvp-readiness-2026-12-03.md) for current go/no-go status.
