# Submission checklist

## M1 required
- [ ] App booted with `docker compose up --build` on clean environment without API key or `.env`.
- [ ] Actual exposed port displays functional app.
- [x] Hindi/Hinglish/English intake and text fallback implemented; browser workflow manually observed. Live transcription is explicitly consent-gated and browser-dependent.
- [x] Upload, clarification, evidence review, spoken summary, approval and export shown in local browser workflow.
- [x] More than 300 original functional lines present across server, browser app and tests; source attribution reviewed.
- [x] Synthetic-only demonstration fixture; no credentials committed. No dedicated secret scanner was run.
- [x] README, `.env.example`, Compose, test evidence, PDF pitch deck, ≤3-minute demo script present.
- [ ] Git repository public-ready. Do not publish without user authorization.

## M2 checks
- [ ] Official portal confirms date, rules and cross-submission eligibility.
- [ ] M1 preservation tag created; reused work disclosed.
- [ ] Five cases include actual configured SIE calls, model IDs, timing, outputs, JSON, rule and guard records.
- [ ] No-key/local mode accurately described; unavailable guard/inference blocks relevant operation.

## Pitch deck proof obligations
Problem and solution; target users and sourced market sizing or explicit TAM limitation; models/dependencies/costs/fallback; launch and acquisition plan. Do not invent market size or pricing. Three-minute demo script follows the primary voice flow and shows a hold/uncertainty state.
