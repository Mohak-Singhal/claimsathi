# ClaimSathi: three-minute demo script

**0:00–0:20 — Set expectations**  
“ClaimSathi is an independent reimbursement claim preparation assistant. It helps organize documents for a person to review. It does not decide coverage, guarantee payment, or submit claims. This is local demo mode with fictional data.”

**0:20–0:55 — Start with voice**  
Open **Start a claim**. Choose Hindi, Hinglish or English. Tap **Tap to speak** and describe a hospitalization. Show the transcript. Explain that supported browsers use browser speech recognition; if unavailable, the user types the same story. Show the language selector and text path.

**0:55–1:30 — Add documents and confirm fields**  
Add a hospital bill, payment receipt, discharge summary and policy schedule. Point out that scans are stored locally but this build does not OCR them: the person reviews each document and enters the fields they can confirm. Unknown facts stay blank.

**1:30–2:05 — Show a clarification / hold**  
Leave out the policy UIN or a required document and select **Check what’s ready**. Read the targeted question. Explain that the demo pauses instead of choosing a policy version or inventing a coverage balance.

**2:05–2:35 — Review and approve**  
Use **Try a synthetic sample** if a complete case is needed. Show source IDs, the completeness-only finding and the explicit statement that the insurer decides coverage. Tick the approval box and approve package preparation.

**2:35–3:00 — Export**  
Download the JSON, supporting-document index and printable preparation sheet. “This is a review package, not the insurer’s official claim form. No external submission took place.”

## Setup

```sh
docker compose up --build
```

Open `http://localhost:3000`. If Docker is unavailable, `npm start` serves the same local application. Microphone access requires localhost/HTTPS and user consent.
