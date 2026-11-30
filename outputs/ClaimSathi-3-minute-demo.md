# ClaimSathi: three-minute demo script

**0:00–0:20 — Set expectations**  
“ClaimSathi is an independent reimbursement claim preparation assistant. It helps organize documents for a person to review. It does not decide coverage, guarantee payment, or submit claims. This is local demo mode with fictional data.”

**0:20–0:55 — Start with voice**  
Open **Start a claim**. Choose Hindi, Hinglish or English. Check the explicit browser-transcription consent box, allow microphone access, then tap **Tap to speak** and describe a fictional hospitalization. Show the transcript. If speech recognition or microphone access is unavailable, type the same story; show the language selector and text path.

**0:55–1:30 — Add documents and confirm fields**  
Add a hospital bill, payment receipt, discharge summary and policy schedule. Point out that scans are stored locally but this build does not OCR them: the person reviews each document and enters the fields they can confirm. Unknown facts stay blank.

**1:30–2:05 — Show a clarification / hold**  
Leave out the policy UIN or a required document and select **Check what’s ready**. Read the targeted question. Explain that the demo pauses instead of choosing a policy version or inventing a coverage balance.

**2:05–2:35 — Review and approve**  
Use **Try a synthetic sample** if a complete case is needed. Show the exact policy UIN/version resolution, the legacy-only date/member comparisons, unknown benefits, and the expense terminology suggestions that still need confirmation. Ask “Mera kitna claim ban sakta hai?” and show that the app returns the confirmed bill total without estimating payment. Tick the approval box and approve package preparation.

**2:35–3:00 — Export**  
Download the JSON, supporting-document index, printable preparation sheet and manual submission checklist. The repository does not bundle the HDFC ERGO form: for the supported legacy UIN, download it from HDFC ERGO and upload the exact PDF before approval to enable a partial draft. “This is a review package, not an insurer submission. No external submission took place.”

## Setup

```sh
docker compose up --build
```

Open `http://localhost:3000`. The no-key Compose image was built and smoke-tested with Kiri 0.3.0 beta on host port 3000; the default Docker context was left unchanged. For development without Docker, `npm start` serves the same local application. Microphone access requires localhost/HTTPS, an explicit in-app consent and browser permission.
