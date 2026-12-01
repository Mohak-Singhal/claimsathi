# ClaimSathi — source-linked SIE-to-policy-to-review bridge

**Track 1: Agentic Businesses in India · synthetic-only demonstration.**

## What is now connected

The new top panel of `http://localhost:3000/hackathon-demo.html` runs a single contiguous, verifiable technical pipeline:

1. The original **fictional PNG hospital bill** is matched by SHA-256 to the exact source file from the previously executed hosted Superlinked SIE OCR case `case-02-messy-references`.
2. The original **SIE OCR transcript** is checked against its frozen SHA-256 and the earlier five-case run record. The full hosted OCR was performed **historically**, not on page load. The original model receipt identifies `lightonai/LightOnOCR-2-1B` and `fastino/gliner2-base-v1`.
3. Current JavaScript **re-parses the actual historical OCR text**, not a manually retyped invoice. It produces **six typed invoice rows**, exact integer-paise amounts, and detects the original `AVH/O/26-77` bill reference. Six charge rows reconcile to exactly **₹28,000**.
4. It matches those six rows against exact versioned, **entirely invented** policy clauses. The messy `OR / PROC` reference is resolved only when the versioned fictional policy includes an explicit local alias. That alias is labeled as **policy-defined, not model confidence or a real insurance mapping**.
5. Deterministic code applies a fictional ₹1,000 RMO cap, ₹8,000 procedure cap, ₹1,400 consultant cap, ₹3,000 lab cap, ₹6,000 room cap and ₹3,500 medication cap. This leaves ₹22,900, then a **fictional** ₹1,000 deductible and 10% copay leave **₹19,710 as an illustrative, human-review-only amount**. Actual insurer payable remains **null**.
6. The generated explanation **is not externally sent**: no live SIE Guard verdict has been obtained for this newly calculated draft. A fictional reviewer must explicitly acknowledge the source digest before downloading a local JSON package. This does **not** approve an insurance claim, send a message, file a claim, or move money.

All original media, OCR transcript and policy bytes are hash-linked. Clicking an invoice row displays its OCR row excerpt, match status, clause ID and verbatim invented rule text beside the original fictional image. The historical OCR does **not** contain pixel bounding boxes, so the UI does **not** draw invented visual boxes.

## Four decisions, three languages

| Scenario | Decision | Amount sent to insurer |
|---|---|---|
| Complete review | Rule-linked fictional ₹19,710 illustration; explicit local reviewer acknowledgement before JSON export | None |
| Remove policy alias | The same OCR `OR / PROC` is unrecognized → abstain, ask for terminology confirmation | None |
| Matching invented prior settlement | Source-hashed fictional settlement record causes history hold | None |
| Unverified policy | Missing policy-version verification causes hold | None |

English, Hindi and Hinglish are available as local review-draft modes. No newly calculated message is outbound without its **own** SIE Guard receipt; hence outbound messages remain null. This does not reuse historical claimant guard verdicts to authorize new wording.

The previously recorded **five-case hosted SIE acceptance** remains separately available above this panel (4 formats, 3 language modes, 47/47 recorded acceptance checks). The new bridge does **not** replace those five cases or claim a paid fresh run.

## Reproduce completely offline

```bash
npm ci
npm start
# http://localhost:3000/hackathon-demo.html
npm run hackathon:bridge
npm run hackathon:bridge:verify
node --test test-hackathon-sie-policy-bridge.js test-hackathon-authorized-sie-run.js
```

The proof artifact is [source-to-policy-proof.json](source-to-policy-proof.json): 12 deterministic combinations of four synthetic review states and three language modes, with exact source digests and no external actions. This is **not** 12 independent SIE inference runs.

## Optional fresh hosted SIE OCR (not executed)

An operator-only CLI can attempt **one** billed hosted SIE OCR call on the exact same fictional PNG *after* explicit authorization:

```bash
npm run hackathon:sie:preflight
# Always dry-run; no key or paid call in this mode.
```

The paid `--execute` path requires **both** an explicit CLI flag and an operator approval environment value, an official Superlinked endpoint, and a positive maximum credit cap. The production SIE provider checks `getModel` plus `estimate` **before** dispatch; if the estimated amount exceeds the operator cap, it refuses. Even after a hosted call, new claimant wording is **not sent or claimed guarded**. A downstream parse failure is reported as possibly billed, not as a free dry run. A fresh hosted run has **not been made or counted** toward the prior 47/47 evidence.

**Important:** An earlier conditional budget belongs to an unrelated private OCR pilot. It does **not** authorize this hackathon paid call, and no real patient records should be uploaded.

## Safety boundaries and limitations

- This bridge evaluates *only an invented policy*: no HDFC/Star/other insurer coverage, benefit determination, admissibility or settlement.
- Exact catalogue/policy aliases are **not calibrated probabilities**. Ambiguous items hold instead of being assigned a convenient category.
- The hosted OCR did not contain an invoice date or verified number of room nights. Both remain **unknown**. The room cap is explicitly an aggregate fictional cap, not a presumed per-night calculation.
- Any repeated per-admission cap without an explicit allocation rule is held for review rather than counted twice.
- External WhatsApp/PSTN, bank transfer, insurer portal and live medical/patient processing are **not present**.
- The historical five-case insurer draft lacked its own guard receipt. That exact old draft remains withheld, rather than silently inheriting a claimant-message verdict.
