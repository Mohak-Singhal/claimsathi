# Hackathon demo offline safety and replay remediation

Date: 2026-12-02. Scope: synthetic demo only. No new hosted request was made during this remediation.

## Changes

- `createSIEProvider` now returns an inert provider immediately when `CLAIMSATHI_OFFLINE=1`; it does not read credentials or construct an SDK client.
- The live five-case runner no longer reads `.env.local`. It refuses before provider initialization unless `--authorize-live`, a valid `CLAIMSATHI_DEMO_APPROVAL_REFERENCE`, and a positive `CLAIMSATHI_DEMO_MAX_CREDITS` from 0 to 1000 are all present.
- The separately launched app receives that explicit authorization and a central SIE budget controller whose global limit is the operator-supplied cap. Missing/invalid authorization cannot initialize the provider.
- `npm run demo:hackathon:offline` validates the saved synthetic source hashes, replays downstream terminology, duplicate-hold and exact-paise settlement logic locally, and explicitly reports historical inference as historical. Missing evidence is an error.
- An exact catalogue alias isolated from a whole OCR invoice line now remains a source-grounded terminology suggestion when the hosted ranker abstains on the surrounding paragraph. Human confirmation remains required; there is no coverage conclusion or submission permission.

## Failure diagnosis and replay

The historical live run remains **40/48 BLOCKED**; its JSON is preserved. Case 2 stored the entire OCR bill paragraph as the expense phrase. Deterministic alias normalization found `RMO VIS CHG`, but the hosted ranker abstained on the paragraph and its abstention incorrectly overrode the exact source alias. The workflow now retains the exact alias suggestion, marked for human confirmation. Offline replay passes this case using saved OCR text and current local downstream logic.

Case 4's saved live run had no bill fields recognized, so the live duplicate rule correctly remained unresolved. Local replay of the hash-verified PDF text recovers the identical invoice, hospital and total from the fictional bill and settlement, and the actual workflow produces a duplicate-possible review hold. This is local born-digital PDF text replay, not a fresh OCR result.

Case 5's saved live OCR did not provide source facts, so its original run correctly emitted no derived balance or insurer draft. Local replay of the source PDFs' native text extracts the fictional bill total INR 64,000.00 and settlement INR 58,000.00, verifies the exact 600,000-paise difference, and generates a separate neutral insurer draft. Offline replay does not dispatch that draft and does not represent it as guard-approved. The historical live guard receipts do not contain an insurer-recipient receipt for this draft.

Current offline replay verifies all 15 source hashes and passes its five scenario-level checks. It is not a rerun of the historical 48 hosted-rubric assertions and does not establish new SIE execution. Historical results stay 40/48.

## Usage reconciliation

The failed run's saved SIE response metadata confirms **345 credits** across eight OCR/extraction requests: 52, 2, 186, 1, 51, 2, 49 and 2 credits. The private run artifacts contain no independently verifiable credit debit for the guard responses, and no billing statement or read-only billing export is present in the inspected project evidence. Therefore additional guard spend is **unknown**, and 345 credits is the confirmed subtotal, not a fully reconciled total. No failed or missing-usage request was assumed free.

## Verification

Commands run for this remediation:

```sh
node --test test-hackathon-offline-mode.js test-workflow.js test-hackathon-authorized-sie-run.js test-sie-budget-controller.js test-hackathon-insurer-guard-receipt.js
node scripts/hackathon-offline-replay.js
```

The focused command passed 41/41 tests. The replay verified 15/15 source hashes and 5/5 scenario checks. The live demo, browser acceptance, hosted inference and submission were not run.

Follow-up after adding the offline regression to the project test list: `env -u SIE_API_KEY -u SIE_API_KEY_FILE -u SIE_BASE_URL CLAIMSATHI_OFFLINE=1 npm run verify` passed, including syntax checks, ESLint, the full serialized test suite, deliverable checks and offline evidence verifiers. `npm run security:verify` passed 62/62 tests. `npm run hackathon:judge:preflight` reported `LOCAL_PACKAGE_CHECKS_PASS` with all eight local checks passing. `git diff --check` passed. The only browser activity was the pre-existing local OIDC security integration test inside the full suite; no hosted SIE workflow or interactive browser demo was started.

## Remaining limitation

The replay for cases 4 and 5 uses native text from the synthetic PDFs to test downstream financial logic; it does not prove that the live SIE OCR recognized those fields. The historical live run remains blocked and its evidence has not been edited.
