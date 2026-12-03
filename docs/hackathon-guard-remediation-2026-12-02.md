# ClaimSathi — hackathon outgoing guard remediation (2026-12-02)

**Scope:** local code hardening with synthetic-only tests. This is not a production, security, insurance-domain or real-patient authorization.

## Implemented

1. `outgoing-message-guard.js`: optional SIE enrichment English translations are now treated as generated outward messages. The claim-read boundary guards translations in stored documents as well as direct enrichment response payloads, while leaving original OCR/source lines unchanged. Held translations use the fixed locale fallback, `TRANSLATION_GUARD_HELD`, and corrected translated/failed counts. Already held placeholders cannot trigger a second paid guard call or expose modified stored text.
2. `claim-routes.js`: the `POST /api/claims/:id/sie-enrich` route guards the translated working copy **before saving** it to the claim. Unsafe provider verdicts, unavailable guard and missing consent fail closed. Only guard receipt metadata is retained; no unchecked generated translation is persisted.
3. `sie-enrichment.js`: awaited async translation adapters before line-alignment validation (the previous synchronous call treated Promise results as invalid). Provider exception messages are not persisted as evidence notes; only constrained error codes are.
4. Synthetic regression tests cover consent denial, unsafe guard replies, stable source text, held rereads, safe verdicts, async translation, exception redaction, direct enrichment HTTP responses and legacy unguarded persisted translations.

## Verification (local, no chargeable SIE requests)

- Final focused guard/enrichment suite: **49/49 PASS**.
- Repository lint: **PASS**; edited-file lint: **PASS**.
- Security suite: **60/60 PASS**.
- Portable clean-checkout integration suite: **690/690 PASS**, exit 0.
- Edited-file tracked diff whitespace check: **PASS**.
- The configured .gitignore excludes .env.local from source control.

All checks above are local synthetic/offline tests, not live hosted-model quality acceptance.

Reproduce offline with:

```bash
env -u SIE_API_KEY -u SIE_BASE_URL -u SIE_API_KEY_FILE node --test test-sie-enrichment.js test-outgoing-message-guard.js test-hackathon-outgoing-coverage.js test-hackathon-guard-live-routes.js test-sie-enrichment-route.js
npm run lint
env -u SIE_API_KEY -u SIE_BASE_URL -u SIE_API_KEY_FILE npm run security:verify
env -u SIE_API_KEY -u SIE_BASE_URL -u SIE_API_KEY_FILE npm run test:portable
```

## Still open

- Exhaustive independent every-route, export and recipient-specific adversarial integration proof; this patch closes a concrete uncovered route, not the full hackathon guard gate.
- Independent qualified reviews and hosted quality/expense benchmarks.
- Actual public demo deployment, real-IdP and browser deployment testing; production preflight remains blocked.
- Organizer eligibility and rights checks.

No deployment, insurer submission, real patient processing or paid SIE inference was authorized or attempted as part of this patch.
