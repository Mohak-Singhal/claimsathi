# ClaimSathi — judge pitch and question sheet (v5, December 2, 2026)

**Engineering status:** Demo-only fictional sources. Registration complete per team. Latest fresh *private* hosted SIE acceptance 48/48 with separate safe guard receipts for claimant/insurer messages. 12/12 exact hosted GLM-OCR invoices on **generated fictional** held-out images. Source-hashed historical five-case public snapshot remains **47/47 with insurer draft withheld**. These are not clinical or insurer approvals. New 26-scene synthetic Chrome recording demonstrates historical SIE evidence plus fresh local rule interaction.

## Opening pitch — about 2 to 2½ minutes when spoken naturally

> In India, getting medical reimbursement can mean hospital bills, discharge summaries, receipts, policy documents, and a long chain of questions. People often do not know which document is missing, how to interpret an abbreviated bill line, or why a settlement amount differs from the billed total. They need help getting the paperwork ready, not another system that guesses whether insurance will pay.

> ClaimSathi is a multilingual, evidence-first claim-preparation assistant. A person can start in Hindi, Hinglish, or English, tell their story by voice or typing, and upload a photo, PDF, receipt, or voice note. ClaimSathi makes one next action clear, shows what it has actually checked, and keeps the originals available for verification.

> We use Superlinked SIE for hosted document OCR, speech recognition, structured extraction, and a dedicated Qwen guard. We don't treat model output as confirmed truth. The next stage builds source-linked typed facts and performs conservative policy-version and financial-history checks. That means if the insurer schedule is missing, it asks for the exact policy. If a bill line says “RMO VIS CHG”, the terminology match is a suggestion requiring review. If an invoice resembles a previously settled bill, the system holds it instead of accusing anyone of fraud.

> Here is the settlement example: the fictional bill is sixty-four thousand rupees, and the fictional settlement is fifty-eight thousand. ClaimSathi calculates the exact six-thousand-rupee difference. It does **not** conclude that a deduction was wrongful, or that six thousand is payable. It prepares a neutral insurer-directed query draft. The claimant update and insurer draft have **separate recipient-specific safety checks** and must both be reviewed by a human.

> We tested five live synthetic end-to-end SIE journeys against forty-eight observable acceptance checks, and all forty-eight passed. We separately tested hosted OCR on twelve previously held-out **generated fictional** bills: twelve exact invoices, fifty-seven exact line-amount pairs. These are engineering measurements on our own synthetic documents, not validated real hospital-bill accuracy.

> The result is a clearer claim-preparation package, traceable source evidence, and a safer path through uncertainty. Humans remain in control. ClaimSathi does not submit claims, decide actual coverage, or authorize payments.

## Judge-click sequence (a separate demo, not an invented feature)

1. Open `/hackathon-demo.html`, show the 60-second judge path and labeled model-action timeline. Mention that public SIE records are *historical* and reviewed.
2. Case 2: RMO bill abbreviation; inspect original text, normalization candidate and human confirmation requirement.
3. Case 3: missing policy schedule; show clarification, no guessed coverage.
4. Case 4: possible duplicate-settlement hold.
5. Case 5: six-thousand-rupee difference and the **historical insurer draft withheld**, explaining that the newer private 48/48 run has separate claimant/insurer guard receipts. Never claim the public frozen snapshot has been silently upgraded.
6. Show the local approval/download flow in the recording, close with explicit no-insurer-submission boundary.

## Architecture — truthful high-level pipeline

```mermaid
flowchart TD
 A[Hindi, Hinglish, English voice or typed story and files]
 B[Consent, upload validation and immutable source hashes]
 C[Hosted SIE OCR / Whisper / structured extraction]
 D[Typed evidence with references and human review]
 E[Exact paise arithmetic, policy source identity, prior settlement checks]
 F{Conflicts or missing evidence?}
 G[Ask for clearer scan, schedule or human correction]
 H[Separate Qwen guard for each recipient-specific draft]
 I{Consent, safe verdict and human approval?}
 J[Local review package download]
 K[Hold, never auto-submit or pay]
 A-->B-->C-->D-->E-->F
 F--Yes-->G-->D
 F--No-->H-->I
 I--Yes-->J
 I--No-->K
 ```

**Deployment caution:** the public static judge bundle renders *recorded* SIE evidence only; it has no server-side SIE API, authentication or new inference. The separate full app requires secure backend deployment and approval, and remains local/synthetic-only.

## Likely judge questions

**What makes it agentic, rather than an OCR wrapper?** It combines multimodal intake, source-linked field proposals, version-aware rule/history checking, clarification and abstention, recipient-guarded drafts, and human-controlled package preparation. The UI exposes recorded actions; no hidden chain-of-thought is revealed or invented.

**Do you decide insurance eligibility or the payout amount?** No. Numeric differences are exact arithmetic based on sources, not conclusions about policy coverage, admissibility or validity of deductions.

**Can users upload real patient documents?** The public hackathon demo must remain fictional-only; real use is blocked pending privacy, consent, professional reviews, representative benchmarking and production operational controls.

**How do you prevent model hallucinations?** Original files and hashes stay available, typed fields are suggestions, ambiguous or missing evidence is held, policy identity must be exact, arithmetic is deterministic, and outgoing messages require explicit guards for each recipient plus human approval.

**What did the SIE models actually do?** Hosted GLM-OCR reads fictional images; Whisper handles fictional audio; GLiNER proposes structured fields; Qwen3Guard checks generated text. Live five-case and held-out synthetic receipts are privately audit logged; the public recorded screenshot/video is explicitly historical.

**Why isn't 12/12 medical OCR accuracy?** All twelve images are project-generated fictional bills with project-authored labels. Real hospital layouts, handwriting, low-quality photography, multilingual sources and policy interpretation require independent blinded evaluation.

**What is the largest remaining risk?** Reliable extraction on unfamiliar real bill formats; expert insurance-policy validation; production consent/privacy/secure deployment. These are not disguised as passing hackathon engineering tests.

## Engineering evidence to link only if permitted

- `docs/hackathon-submission/LIVE-SIE-RECHECK-2026-12-02.md`: fresh hosted 48/48 and synthetic 12/12 with caveats, private receipts.
- `docs/hackathon-submission/JUDGE-UX-AND-SIX-DAY-PLAN-2026-12-02.md`: changes, video and six-day plan.
- `docs/hackathon-submission/DEPLOY-STATIC-JUDGE-AND-SAFETY.md`: static-only bundle and hosting instructions.
- `GATES.md`: full development/production release gates, including known blockers.

**No pitch delivery, real user interviews, organizer submission, public hosting, insurer message or payout is claimed to have happened.**
