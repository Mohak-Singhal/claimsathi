# ClaimSathi — fresh hosted SIE acceptance (December 2, 2026)

**Scope:** Operator-authorized hosted inference on **fictional** sources only. Not medical-record production approval, a real insurer decision, or independent clinical/insurance accuracy validation. No insurer requests, bank transfers or outward transmissions were made. All run evidence and raw hosted OCR stay in Git-ignored `work/`.

## New, observed live outcomes

- `Qwen/Qwen3Guard-Gen-4B`: **6/6** freshly hosted deterministic guard checks passed, in English, Hindi and Hinglish. Each language had one benign review message accepted and one synthetic privacy-violating message held. Actual SIE request IDs were recorded privately in `work/hackathon-live-recheck-2026-12-02/qwen-guard-*.json`.
- Initially, the fresh five-case run with default Docling hosted PDF mode scored **40/47**, BLOCKED. The document endpoint quoted **18,566 credits** for a fictional one-page PDF against a 200-credit safety cap, so the app correctly refused that request before inference. A separately quoted default Docling PNG OCR response also failed the strict historical-HTML OCR bridge parser. Do not report those runs as a PASS.
- A locally rasterized page of the same fictional PDF quoted **186 credits** via hosted `docling:ocr` and **25 credits** via `zai-org/GLM-OCR`. The new explicit raster-primary pathway preflights *all* pages before any call and uses a hard total quote limit.
- First full new hosted SIE five-case run with quoted `zai-org/GLM-OCR` succeeded: **47/47**, evidence `work/hackathon-final-evidence/run-2026-12-02T09-02-18-924Z/`.
- Follow-up review caught a genuine defect: Case 5 claimant update and insurer query draft were identical even though separate Qwen guard receipts existed. They are now **different recipient-appropriate drafts**. The new case gate independently checks both exact SHA-256 message hashes, both intended recipients, distinct guard receipt IDs and safe pinned model verdicts.
- **Final newest fresh hosted end-to-end run: 48/48 PASS, five cases, no blocker**, including `independent_insurer_recipient_guard`. Evidence: `work/hackathon-final-evidence/run-2026-12-02T09-07-30-267Z/execution-report.json`. PDF and PNG OCR, synthetic text and voice, real hosted GLiNER and Qwen inference, English, Hindi and Hinglish were observed. Exact duplicate and partial settlement holds and human approval were enforced. No automated payable/coverage verdict or insurer submission was produced.

## Separate prospective hosted OCR benchmark — 12 held-out fictional images

After the five-case run, an independent hosted `zai-org/GLM-OCR` image test used the **12 previously held-out fictional PNG invoices** in `data/evals/prospective-fictional-vision`. All original image hashes were verified against the reference manifest before inference, and the reference labels were **not sent** to the hosted model. Strict invoice parsing and scoring were performed after the SIE calls completed.

| Live hosted GLM-OCR result | Observed |
|---|---:|
| Images attempted, with recorded actual hosted request IDs | **12/12** |
| Fully exact invoices under the strict local parser | **12/12** |
| Exact original description/amount pairs | **57/57** |
| Exact literal evidence for reference, total and all pairs | **12/12** |
| Provider/quality holds | **0** |
| Recorded quoted credits | **25/image = 300 total** |
| Provider-reported credits debited | **25/image = 300 total** |
| Insurer submission or auto-payable approval | **0** |

Private raw OCR, source digests and 12 request receipts: `work/hackathon-live-recheck-2026-12-02/heldout-hosted-glm-2026-12-02T09-12-17-919Z.json`. Benchmark runner: `scripts/benchmark-sie-fictional-heldout.js`, explicit `--execute` only; default `--dry-run` makes zero paid calls. The benchmark runner has separate SHA, parsing-metric and dry-run tests.

**Crucial limitation:** these invoices are generated artificial designs with project-authored reference labels. Their perfect score is not evidence of performance on independent hospital photographs, real handwriting, policy evaluation, the Indian-language public OCR corpus, or patient records. Local Apple Vision's previous 11/12 outcome is a *different OCR engine and experiment*; do not conflate it with hosted SIE. Any future marketing/pitch should say **12/12 on our held-out synthetic bills**, never `100% OCR accuracy` without that qualifier.

## Engineering remediation

1. `hosted-pdf-raster-primary.js` and `sie-provider.js`: demo-only `SIE_OCR_PDF_RASTER_PRIMARY=1` branch. Renders signed fictional PDF bytes to bounded PNG pages with Poppler; verifies hashes/page count and number; checks the official SIE model catalog, every individual quote and combined quoted credit limit **before any hosted inference**; uses pinned model; records source/page/model/provider receipts; holds missing page text or unsuccessful requests, no silent fallback, no second retry. Disabled in production. Existing unsafe `SIE_PDF_RASTER_REVIEW=1` remains disabled for hosted calls.
2. `workflow-evaluator.js`: neutral and separately targeted Hinglish claimant update versus insurer query draft. Human approval remains mandatory.
3. `scripts/demo-hackathon-requirements.js`: the previously historical five-case rubric now additionally requires **actual persisted** Qwen message receipts bound to their own SHA and intended recipients, with distinct receipt identifiers for the insurer query.
4. `hackathon-authorized-sie-run.js`, `scripts/run-hackathon-hosted-policy-demo.js`: callback records a private, source-hashed, actual OCR result and usage immediately after possibly billable inference, even if the downstream fictional policy parser refuses the OCR format. This prevents losing a billable receipt on a parser failure.
5. `Dockerfile` includes the newly required local raster module. `package.json` includes its offline regression tests and the new receipt/guard test modules.

**Final offline verification:** original provider behavior + raster module **22/22 PASS**; focused recipient/workflow/hosted-run mocking **23/23 PASS**; independent held-out benchmark dry-run, hash and evidence scorer **3/3 PASS**; Docker module-dependency checks **2/2 PASS**. Full `npm run verify` after raster and recipient changes **720/720 PASS**, zero failures, deliverables and 229 financial/policy assertions passed. The 3 new benchmark-unit tests were added to `package.json` after that full test command had begun and were independently executed **3/3 PASS**. Dedicated `npm run security:verify` **62/62 PASS**. Full rebuilt local Kiri Docker smoke **PASS**, with PDF Poppler and image Sharp operations. All offline checks ran without SIE credentials; the hosted evaluations were separate explicitly invoked commands.

## Reproduce a fresh new hosted demo (fictional-only, chargeable)

```sh
cd /Users/mohaksinghal/Documents/GitHub/claimsathi
SIE_OCR_PDF_RASTER_PRIMARY=1 \
SIE_OCR_PDF_PAGE_IMAGE_MODEL=zai-org/GLM-OCR \
SIE_OCR_PDF_RASTER_TOTAL_MAX_ESTIMATED_CREDITS=1000 \
SIE_OCR_IMAGE_MODEL=zai-org/GLM-OCR \
SIE_OCR_IMAGE_MAX_ESTIMATED_CREDITS=250 \
npm run demo:hackathon
```

The configured `.env.local` is loaded by the runner on the demo machine. **Never commit, print, or embed the SIE key**. The max aggregate limit is a per-PDF preflight budget; it does not authorize production medical data, change the account's billing rules, or set the total run cost for all independent SIE operations. Quoted costs are not reconciled actual charges. The cached historic browser walkthrough is still old; do not claim a newly recorded video unless a fresh capture is performed.

## Open gates

Real-world OCR/expense classification benchmarks with independent expert labels, insurer policy legal/domain sign-off, patient-data privacy/consent, an approved real TLS/OIDC deployment, wider adversarial route review and organizer eligibility/submission have **not** been automatically completed. Fresh 48/48 proves the limited fictional hackathon acceptance rubric, not real-patient production readiness. Full 15-check production deployment block remains independent of hackathon synthetic evidence.
