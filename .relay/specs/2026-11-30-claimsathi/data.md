# Data and provenance

## M1 runtime data
The only seeded bundle, `M1-COMPLETE-HI-001`, is invented and created by the explicit sample action in `server.js`. It has synthetic policy identifiers that are not valid UINs, four text fixtures and known expected status `READY_FOR_REVIEW`. The runtime does not treat the fixture as live extraction or real policy evidence. The expected behavior is documented in `data/demo/README.md`; no ground-truth answer key is passed to a model because no inference engine is used.

Real policy support is **not enabled** in this build. HDFC ERGO's policy wording listing instructs customers to match the schedule UIN to its wording. Its currently listed 2026 my: Optima Secure wording UIN is HDFHLIP26058V082526, while the currently linked claim-form PDF has UIN HDFHLIP25041V062425 (page 2). This is an observed mismatch, not a pairing. No policy-specific rule is active and the generated printable preparation sheet is not the insurer's form. URLs and dates are recorded in `landscape.md`.

## M2 fixture plan (not implemented)
Create synthetic policy schedules, hospital bills, itemized expenses, payment receipts, discharge summaries, prescriptions, insurer query letters, settlement statements, previous history, Hindi/English audio, scans and PDFs. Include ambiguities, duplicate invoices, conflicting totals, missing evidence and unsupported policy versions. Store independently authored expected outputs outside the inference runtime. Use no real patient records.

## Provenance contract for future reviewed rules
For each source record insurer, product, UIN, version, effective dates, URL, source-document SHA-256, page/clause and review state. Every extracted value stores source document ID/hash, page, extraction mode, raw candidate, normalized value, non-probabilistic confidence, user correction and timestamp. Every rule records its source policy UIN/version/hash/page/clause, input fact IDs, deterministic paise arithmetic, outcome, uncertainty and next action. Unsupported rule/version means hold for qualified review.
