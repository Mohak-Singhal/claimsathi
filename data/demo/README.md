# Synthetic fixture

The runnable app creates fixture `M1-COMPLETE-HI-001` via its explicit **Try a synthetic sample** action. It consists of invented claimant identity, fake policy number and non-policy UIN, synthetic hospital bill, payment receipt, discharge summary and policy schedule. The app can seed it in local demo mode. No actual patient or policy data is used.

Expected result: `READY_FOR_REVIEW`, with a document-completeness-only finding, no coverage assessment and explicit claimant approval required before package export. The expected outcome is described here, not injected into the extraction path.
