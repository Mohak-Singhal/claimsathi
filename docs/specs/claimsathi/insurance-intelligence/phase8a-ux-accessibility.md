# Phase 8A — UX, accessibility and QA

Date: 2026-11-30. Status: **partially implemented; engineering checks passed**. No external submission or real claimant data was used.

## Changes

- Added a keyboard-visible skip link to the main content landmark.
- Added an accessible live status and native progress bar for document upload. Same-origin XHR reports actual request bytes transmitted while preserving the existing JSON/base64 API and server contract. Progress announces ten-percent milestones; 100% transmission is reported as “waiting for the app to confirm it,” and “added” is shown only after a successful server response.
- Added accessible names to dynamically generated document-type buttons and marked decorative icons as hidden from assistive technology.
- Expanded the claim Q&A label and example for Hindi, Hinglish and English. It explains that answers use confirmed claim details and reviewed checks, and that unknowns remain unknown.
- Source-evidence review now shows remaining input gaps, the exact quoted passage, document kind/name/hash, and any self-declared reviewer note. Existing correction/crosscheck APIs are preserved; reviewer credentials remain explicitly unverified.
- Improved small-text contrast for eyebrow/panel labels, retained visible keyboard focus and reduced-motion behavior, and added 44px touch targets and layout rules through 360px widths.
- Added static regression tests in `test-phase8a-ui.js`.

## Verification

- `node --check public/app.js` and `node --check public/upload-transport.js`: passed.
- `node --test test-phase8a-ui.js`: 8/8 passed. Tests include actual-byte event parsing, API failure/network failure, microphone/speech fallbacks, Q&A language and limits, source evidence/gap presentation, and responsive/accessibility hooks.
- Ego Chromium QA on an isolated temporary `DATA_DIR`: mobile emulation at 360×800, 390×844 and tablet 768×1024 reported document and body widths equal to viewport (no horizontal overflow). A 512 KB synthetic upload with network throttling announced observed progress at 2%, 10%, 21%, 30%, 41%, 50%, 61%, 70%, 81% and 92%, then “sent/waiting” and finally “added” after the server confirmed it. The progress element is hidden after completion.
- Chromium permission test set microphone access to denied. The browser reported `denied`; the UI announced “Microphone access was unavailable. You can type your story instead.” and did not enter recording state. Chromium exposed `MediaRecorder`, `getUserMedia`, `SpeechRecognition` and `speechSynthesis` APIs; live microphone capture was not started.
- A synthetic Hindi/Hinglish Q&A returned the confirmed ₹48,500 bill total and explicitly said it is not a payable claim amount. Source-evidence UI showed “0 recorded facts · 39 source facts missing or unverified” on that sample.
- Screenshots are in ignored `work/phase8-browser/`: mobile-home-390.png, mobile-upload-390.png and final-mobile-answer-390.png.
- `npm run browser:acceptance`: passed after these changes in actual headless Chrome. The isolated synthetic source-review and approval journey succeeded, verified four local downloads, survived reload, rejected approval for an incomplete case and kept the approved case locked. No payable estimate or external submission occurred.

## Remaining work

- No Firefox, VoiceOver/screen-reader, or physical iOS/Android device run was available. Firefox is not installed. Safari 18.6 is installed, but Safari Remote Automation was not enabled; Safari was not tested. Mobile/tablet results are Chromium viewport emulation, not physical devices.
- Reviewer comments/corrections remain limited to existing source-evidence review APIs; no new correction backend was introduced.
- Hindi/Hinglish support remains the existing app architecture; this work did not add translated copy or claim language-quality validation.
- Upload percentage reflects JSON request bytes transmitted, including base64 expansion; it is not a claim that the server has stored the file. Server confirmation remains a separate state.

This work does not make insurance determinations and does not establish production accessibility conformance.
