# Landscape and evidence (checked 2026-11-30)

Research evidence: HDFC ERGO's current reimbursement page describes claim registration, document upload, insurer review, additional-document queries, and settlement; its page states a 15-day process after satisfactory receipt of necessary documents and a 30-day internal-verification caveat. This is insurer guidance, not a universal promise. IRDAI's Health Insurance Business Master Circular dated 29 May 2024 assigns claim decisions to insurers and includes claims-review governance; verify subsequent amendments before production use. CIO FY24-25 statistics need primary-report verification before quoting. No market-size estimate is asserted.

## Paid products / services (prices are exact only where publicly stated)
| # | Product | What it does | Pricing (entry → team) | Who it wins with | Weakness we exploit | Source |
|---|---|---|---|---|---|---|
| 1 | Insurance Samadhan | Policyholder grievance and claim assistance | UNVERIFIED — quote based | Consumers seeking human help | Independent self-service evidence preparation is our wedge | https://www.insurancesamadhan.com/ |
| 2 | Polifyx | Policy analysis / assistance app (relationship to Insurance Samadhan requires confirmation) | UNVERIFIED | Policyholders | Source-linked claim package workflow needs verification | https://www.polifyx.com/ |
| 3 | ClaimBuddy | Claim assistance service | UNVERIFIED | Claimants seeking support | Voice-first evidence audit needs verification | https://claimbuddy.in/ |
| 4 | Vitraya | Claims automation infrastructure, primarily payer/provider workflows | UNVERIFIED — enterprise | Insurers/providers | Policyholder-side reimbursement preparation differs by buyer | https://vitraya.com/ |
| 5 | ClaimsCore | TPA claims software | Per-user/month, per-claim and enterprise options; amounts UNVERIFIED | TPAs | Not positioned as claimant-owned evidence assistant | https://bacentric.com/claimscore/ |
| 6 | ClearCycle | Hospital claims automation | ₹2 lakh/month stated for up to 200 claims/month; verify vendor claim | Hospitals | Hospital revenue-cycle focus differs | https://www.clearcycle.in/faq |
| 7 | ClaimBook | Hospital claim reconciliation | Public pricing page, exact tier amount UNVERIFIED here | Hospitals | Claimant voice workflow differs | https://www.claimbook.in/pricing.html |
| 8 | HospiClaim | Hospital claims operations/service | ₹5,000/month launch price shown; verify terms | Small hospitals | Policyholder-side independent review differs | https://hospiclaim.co.in/pricing |
| 9 | Techomo | Insurance CRM/POSP software | Quote-based; amount UNVERIFIED | Insurance distributors | Case evidence traceability needs verification | https://techomo.in/pricing/ |
| 10 | Optum Claims (US) | Health claims administration technology/services | UNVERIFIED — enterprise quote | Payers/providers | Different geography and buyer | https://www.optum.com/business/solutions/health-plans/claims.html |

## Open-source alternatives and building blocks
Stars are volatile and omitted rather than guessed; inspect linked repository at implementation freeze. These are primarily adjacent infrastructure, not direct consumer competitors.
| # | Project | License | Stars | Stack | Gap vs paid leader | Source |
|---|---|---|---|---|---|---|
| 1 | Superlinked SIE | Apache-2.0 (verify current repo) | UNVERIFIED live count | Python inference server | Inference primitives, no claim workflow | https://github.com/superlinked/sie |
| 2 | PaddleOCR | Apache-2.0 | UNVERIFIED | Python OCR | OCR only | https://github.com/PaddlePaddle/PaddleOCR |
| 3 | Tesseract | Apache-2.0 | UNVERIFIED | C++ OCR | OCR only; scan quality varies | https://github.com/tesseract-ocr/tesseract |
| 4 | faster-whisper | MIT | UNVERIFIED | Python/Whisper | Transcription only | https://github.com/SYSTRAN/faster-whisper |
| 5 | Vosk | Apache-2.0 | UNVERIFIED | Offline speech recognition | Not claim-aware; language/model checks required | https://github.com/alphacep/vosk-api |
| 6 | pypdf | BSD-3-Clause | UNVERIFIED | Python PDF | Text extraction only | https://github.com/py-pdf/pypdf |
| 7 | PyMuPDF | AGPL-3.0 (commercial license also offered; verify terms) | UNVERIFIED | Python PDF/OCR tooling | License obligations; not claim workflow | https://github.com/pymupdf/PyMuPDF |
| 8 | FastAPI | MIT | UNVERIFIED | Python API | General web framework | https://github.com/fastapi/fastapi |
| 9 | React | MIT | UNVERIFIED | TypeScript UI | General UI framework | https://github.com/facebook/react |
| 10 | SQLite | Public domain | UNVERIFIED | Embedded relational DB | Single-user local demo; no multi-tenant service | https://www.sqlite.org/copyright.html |

## UX references
HDFC ERGO reimbursement guidance: staged registration, document submission, query upload, status and settlement. Use a visible checklist and explicit query state. Source: https://www.hdfcergo.com/claim/register-health-insurance-claim/reimbursement

## Positioning
A claimant-side, voice-led evidence organizer that prepares a traceable reimbursement package for human review. Its wedge is auditable source-to-finding links plus multilingual intake, not claim adjudication or insurer connectivity.

## Why now
Local multimodal inference and browser audio APIs make a no-key demonstration possible, while IRDAI's 2024 health-insurance circular formalizes current insurer process expectations that a versioned assistant can reference.

## Research caveats
Ten paid entries are market candidates, not ten verified paid direct competitors. Public prices and licenses were unavailable or not confirmed for most. Verify each company's current product, exact pricing and terms before external claims; do not use this table as a market-size or competitor-performance proof. Primary regulator, CIO annual-report, policy UIN/version and Superlinked model availability checks remain required.

## Verified regulatory and insurer workflow notes
- IRDAI Health Insurance Business Master Circular ref. IRDAI/HLT/CIR/PRO/84/5/2024, dated 29 May 2024: the text says it is reviewed annually; verify any later amendment before relying on it. It describes insurer-side claims governance and the insurer's Claims Review Committee role for repudiation. A 2024 circular should not be treated as automatically current in 2026 without an amendments check. Search landing page: https://irdai.gov.in/annual-reports (not the circular); accessible text copy used for initial reading: https://www.indiainsurances.com/law/irdai-health-mc-2024 (secondary host, verify against regulator archive).
- IRDAI (Third Party Administrators - Health Services) Regulations, 2016, Regulation 21(3)(a), as shown in Ministry of Finance/DFS consolidated PDF: a TPA may admit a claim, authorize cashless facility and recommend payment to the insurer under insurer guidelines. It does not itself make the insurer's denial/repudiation decision. Source: https://financialservices.gov.in/beta/sites/default/files/2024-11/IRDAI%20%28Third%20Party%20Administrators%20-%20Health%20Services%29%20Regulations%2C%202016_0.pdf (consolidated text; check later amendments).
- HDFC ERGO's reimbursement page describes claimant registration and document upload; HDFC ERGO scrutinizes documents, may ask for more, and processes settlement. This is one insurer's process, not a universal workflow: https://www.hdfcergo.com/claim/register-health-insurance-claim/reimbursement
- Its document checklist calls for claim form, discharge summary, final bill/breakup, receipt, pharmacy invoices with prescriptions and other applicable materials: https://www.hdfcergo.com/claim/track-health-insurance-claim/document-check-list
- HDFC ERGO's policy-wording list tells customers to use the UIN on their schedule to find the applicable wording: https://www.hdfcergo.com/download/policy-wordings/health. The currently listed wording for my: Optima Secure (policies starting 2 Apr 2026) carries UIN HDFHLIP26058V082526: https://customer-portal-assets.hdfcergo.com/documents/PolicyWordings_myOptimaSecure-76673175551.pdf. The currently linked my: Optima Secure claim form at https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/claim-forms/myoptima-secure---cf-58675432702.pdf carries HDFHLIP25041V062425 (PDF text, page 2). They are mismatched versions; do not populate this form against the newer UIN.
- Market baseline: Government of India Rajya Sabha answer to Starred Question 256, 17 March 2026, reports FY24-25 individual health policies/lives and group policies/members from IRDAI: https://sansad.in/getFile/annex/270/AS256_JGO5Wv.pdf?source=pqars. It is covered population, not a reimbursement-claim TAM.
