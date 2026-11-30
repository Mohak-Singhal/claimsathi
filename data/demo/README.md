# Synthetic fixture

The runnable app creates fixture `M1-COMPLETE-HI-001` via its explicit **Try a synthetic sample** action. It consists of invented claimant identity, fake policy number, synthetic hospital bill, payment receipt, discharge summary and policy schedule. The fictional schedule references the public legacy HDFC ERGO my: Optima Secure UIN `HDFHLIP25041V062425` only to demonstrate exact form-version matching; it is not an issued policy or evidence of coverage. No actual patient record or policyholder data is used.

Expected result: `READY_FOR_REVIEW`, with a document-completeness-only finding, no coverage assessment and explicit claimant approval required before package export. The approved sample can export a partial draft of the matched official form; signatures, bank/KYC values and hospital sections remain blank. The expected outcome is described here, not injected into the extraction path.
