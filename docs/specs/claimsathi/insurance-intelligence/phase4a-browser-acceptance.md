# Phase 4A — actual Chrome approval and export acceptance

Date: 2026-11-30. Branch: `claimsathi/insurance-intelligence`. Status: browser acceptance on synthetic cases **verified**, not insurer/adjudication certification.

## Scope and method

`scripts/browser-acceptance.js` runs a real Chrome headless browser via Chrome DevTools Protocol using Node's built-in WebSocket; it does not stub application fetch, click handlers, browser-generated file URLs, or the local server. It launches ClaimSathi with a private temporary `DATA_DIR`, clears SIE host/key variables, creates a temporary Chrome user profile and download directory, and cleans them all up afterward. This does **not** test real patient data, production browser permissions, insurer websites, qualified review, or external submission.

Command: `env -u SIE_API_KEY -u SIE_BASE_URL npm run browser:acceptance`. Chrome is installed on the authorized macOS test machine. Set `CLAIMSATHI_CHROME` on other systems if the executable is installed elsewhere. Chrome absence is a **failed prerequisite**, not a passing skipped browser test.

## Actually observed browser path

1. Load the local app and synthetic ClaimSathi example via the actual `Try a synthetic sample` click handler. Wait for `READY_FOR_REVIEW` and check the source-bound insurance panel still reports `estimated_payable_paise=null`.
2. Fill and submit the source-evidence form with synthetic `Total: INR 48500.00`, the uploaded hospital bill ID and matching SHA-256. Verify it lands in `AWAITING_HUMAN_CROSSCHECK`.
3. Submit a separately explicit claimant crosscheck and note from the in-app form; observe `HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED`, `qualified_insurance_signoff=false`, and `estimated_payable_paise=null`.
4. The `Approve & prepare package` button is disabled until the user checks the approval checkbox. Toggle it on, off and on: button state updates each time. Click it and wait for persisted `PACKAGE_EXPORTED` and audit entries `user_approved` and `package_exported`.
5. Download **four actual browser-generated local files**, then open and assert their content: claim JSON (claim ID/status/approval timestamp, explicit disclaimer, no insurer-approved amount), source-linked supporting-document Markdown, printable preparation-sheet HTML (not an insurer claim form), and manual submission checklist (no insurer submission).
6. Reload Chrome, reopen the same claim from the app list, verify exported status persisted, approval is disabled and the evidence-entry form is unavailable on the locked case.
7. Start a separate empty claim from the app and click process: observe `NEEDS_CLARIFICATION`, disabled approval, no exports, HTTP 409 on package or attempted approval. Confirm post-approval modification of the approved case returns HTTP 409.
8. The script verifies `NO_EXTERNAL_SUBMISSION` as an invariant of this app's implemented UI and API workflow; it does **not** claim to monitor all possible Chrome background network traffic.

Synthetic downloads and test case records are removed with the private test directory. The script emits only the names of the downloaded files, not real patient data.

## Boundaries and separate outstanding gates

- The conditional HDFC PDF *insurer-form draft* is **not** part of the four generic local downloads; it requires the user to attach the exact matching insurer PDF before approval and remains subject to separately tested API and provenance checks. This browser gate does not assert a PDF form was generated.
- The full browser path was run only in locally installed Chrome, not Safari, Firefox, iOS or Android.
- No speech-recognition or audio/video browser permission tests were run.
- No hosted SIE model was called by this browser test. Separate frozen synthetic expense benchmarking remains below its 95% top-1 goal (reranker 37/42 = 88.1%); no applicable-policy-clause recall@5 claim is substantiated.
- No insurer insurance-domain signoff; no verified payable, coverage decision, or healthcare regulatory/privacy clearance. The local app must not be used with real patient records without completing those gates.

## Verification

```sh
npm run check
npm test
npm run verify
node scripts/check-compose.js
CLAIMSATHI_HOST_PORT=3001 DOCKER_CONTEXT=kiri npm run docker:smoke
npm run browser:acceptance
```

Docker smoke is a separate container API check; the browser acceptance script runs a locally started HTTP server. Neither substitutes for professional, privacy or deployment review.
