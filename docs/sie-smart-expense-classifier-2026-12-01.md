# ClaimSathi Smart Expense Classifier — implementation and validation plan
Date: 2026-12-01
Status: ENGINEERING_INTEGRATION_ONLY. Hosted inference OFF until an explicit spending cap is approved.

## Goal
Source-bound second-opinion classification for an individual OCR-extracted hospital-bill line, using the exact 21 categories in data/expense-catalog/catalog.json. Suggestions are evidence for human review, never policy decisions, confirmed charges or payable amounts.

## Implemented workflow
1. The claimant uploads a hospital bill and enters Bill line review after OCR.
2. Each extracted row offers a manual Smart expense classification button. No automatic or bulk inference.
3. The protected server checks ownership, consent, claim lock, original bytes and SHA-256, OCR text revision, selected row source hash, and obvious contact/identifier patterns. Rows containing likely PII are held locally.
4. The SDK verifies the pinned model is available for text-to-JSON and obtains a non-billable quote for the same 21-label input. An absent or excessive quote fails before hosted inference.
5. With an explicitly operator-approved credit limit, the SDK can classify one selected row. The result is strictly restricted to catalog labels; ties or malformed classifications abstain; raw scores are not calibrated probabilities.
6. The model suggestion is compared with ClaimSathi's existing exact-alias terminology baseline. Disagreements are highlighted for human inspection. The existing embedding/reranker workflow remains unchanged and is not invoked as an additional paid step.
7. Document-scoped evidence is stored under documents[].expense_classifications[item.id]: source/description/OCR hashes, taxonomy version/digest, model, estimated credits, proposed labels and disagreement. No bill amount, human confirmation or benefit eligibility is modified.
8. Unchanged source-bound results are cached to avoid accidental repeated model calls. Concurrent OCR, bill review, claim approval and source changes prevent saving stale results.

## Live SIE catalog and pricing checks (2026-12-01)
The configured SIE endpoint reports knowledgator/gliclass-instruct-large-v1.0 as available, accepting text and returning JSON. A non-billable quote for one fictional X-ray chest row against all 21 labels was **20.000000 SIE credits** (rate book 2026-11-29-production-bootstrap-v63). Prices may vary by model, row, provider revision or rate book.

Private operator configuration:
- SIE_EXPENSE_CLASSIFY_MODEL=knowledgator/gliclass-instruct-large-v1.0
- SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS must be separately approved, positive and at most 100. Leave unset to disable paid classification.
- Retain SIE endpoint and API credentials privately. Never log or commit them.
- The SIE SDK may retry transport operations internally. A failure after dispatch may still incur billing; reconcile the actual provider bill.
- Only fictional or authorized documents may be submitted. Privacy consent must be current.

## Acceptance plan
- Unit cases cover 21-category taxonomy, unsupported and tied model labels, invalid scores, PII hold, missing/overcap quotes, exact alias disagreement, no insurer or amount mutations, and revision/hash integrity.
- Synthetic live API must confirm consent is required, results are persisted with original hashes, repeat requests reuse existing results, tampered bytes and stale OCR are rejected, and no bill row is modified.
- Run npm run verify, npm run security:verify and relevant browser acceptance.
- Do not claim hosted accuracy improvement, Hindi/Hinglish accuracy, runtime reliability, or a 95% acceptance gate from mock tests. Phase 4 needs qualified independent gold labels and a frozen full-denominator hosted evaluation with charges and abstentions measured.
- Historical Phase 4 expense classification 37/42 = 88.1% is a contextual baseline, not a current classifier benchmark.

## Operator playbook
With explicit spending permission and vendor privacy approval, add an approved cap to the protected environment file and restart the application with that environment loaded. Confirm live catalog/quote again and test on authorized fictional cases. The per-row button in Bill line review is optional; OCR and manual review remain usable with classification disabled. The model cannot approve coverage or reimbursement.
