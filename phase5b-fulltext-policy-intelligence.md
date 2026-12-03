# Phase 5B — Full-text policy intelligence

**Status: synthetic PDF ingestion, persistent source-verified corpus, exact-version live API integration and candidate citations implemented; licensed corpus, complex-layout reliability and independent accuracy gate BLOCKED.**

## Implemented

`policy-pdf-ingestion.js` accepts synthetic development PDFs or operator-confirmed authorized PDFs, extracts each page independently with Poppler `pdfinfo`/`pdftotext -layout`, and records extraction tool/version/config hash, page count/index, rotation, printed-label candidates, warnings, OCR-required flags and per-page hashes. It rejects corrupt/encrypted PDFs and refuses indexing when UIN is missing/conflicting, any page is blank, or extraction warnings require review. This text-layer extractor does not perform OCR or visually verify page labels/layout. `scripts/ingest-policy-pdf.js` accepts a JSON request manifest with a path relative to that manifest and applies the rights gate before storage. `policy-fulltext.js` accepts full wording and page-level extracted text from an ingestion adapter. It requires insurer, product, UIN, version, HTTPS source URL, unique positive page numbers, and text. The SHA-256 is over the exact page-text sequence used by the index (joined with newline separators); it is **not** the original PDF byte hash. It rejects a supplied hash mismatch or page text that does not reconcile to the full wording. Paragraph-preserving clause chunks carry policy identity, text hash, page, clause label, and character offsets. Retrieval revalidates the page-text hash and rebuilds passages from the bound page text, so modified cached chunks cannot change a citation. Retrieval only searches the exact selected insurer/product/UIN/version/source URL/text hash. The built-in ranker is lexical BM25-style scoring; an optional callback can blend a separately supplied semantic score. It returns exact passages and source references, and emits an evidence gap when exact wording or relevant passages are unavailable. Results remain candidate-only and do not make coverage or payable decisions.

The module exposes query-level recall@5 reporting, explicitly marked not independently validated. `scripts/evaluate-policy-fulltext.js` runs a deterministic synthetic full-text fixture through exact-version retrieval, checks every returned page/offset/clause citation against its source page, and writes JSON, CSV and Markdown reports under `work/phase5b-retrieval/`. The fixture includes a near-tied ambiguous query, an irrelevant query and a missing-version query. Its hand-authored labels are only engineering fixtures; they are not human or professional annotations. Automated tests generate fictional PDFs; no insurer PDF was downloaded or included. No authorized full-text policy corpus or independent labels are available. No hosted SIE inference or embedding service is used.

## API integration contract

`policy-fulltext-api.js` provides `POST /api/policy/retrieve`; it is wired into the server and claimant UI. The host enforces claim authorization and queries `policy-corpus-store.js` under `POLICY_CORPUS_DIR` (or `DATA_DIR/policy-corpus`). Persistent immutable revision records bind the source PDF SHA-256, extracted text SHA-256, page hashes/mappings and exact identity; the original PDF bytes are retained alongside each record. Integrity is rechecked at lookup and failures return an empty `evidence_gap`. Authorized policy records require operator-confirmed rights metadata and an external 32-byte storage key; synthetic fictional records are allowed in local development. No licensed corpus is configured, so ordinary runtime lookup returns an evidence gap. The adapter validates a complete insurer/product/UIN/version/source URL/text-hash identity and a 1–1000 character query, caps results at five, and returns the existing `candidates_found`, `ambiguous`, or `evidence_gap` state with page/clause/offset/source citations. The UI labels results as candidates and says no licensed corpus is connected. Integration tests confirm the empty-corpus evidence gap and exercise the route with synthetic wording only.

The API `document_hash` remains SHA-256 of the exact extracted page-text sequence. `source_pdf_sha256` separately identifies original PDF bytes. Each citation includes both hashes, corpus revision, PDF page index and text offsets. Store reads verify the PDF hash before citations can be served; offset/page/clause checks run in the API. Printed page labels are explicitly marked unverified extraction candidates and are not represented as visually verified.

## Verification

Run `node --test test-policy-corpus-live.js` — **4/4 passed**, including generated synthetic PDF extraction, persistence across store recreation, tampered source-PDF evidence gap, blank-page OCR-required hold, and actual spawned-server HTTP retrieval from the persisted synthetic corpus. The existing Phase 5B suite remains in the project test command. The separate five-query held-out synthetic provisional benchmark is frozen by SHA-256 and reports recall@1 1.0, recall@5 1.0, precision@5 0.2667, MRR 1.0, 5/5 statuses, 5/5 citation-valid and version-isolated results, 2/2 expected evidence gaps, and 1/1 ambiguity statuses. The development split has two queries. Labels are kept out of the ranker call, but remain small hand-authored fictional labels; all metrics are engineering diagnostics, not independent validation or accuracy claims. See `npm run policy:benchmark` and `data/evals/phase5b/synthetic-provisional-benchmark.json` (frozen SHA-256 `a9cbb4998c949065892598e8ec38ecfa911ffacb8d46dd3335626074b33ef234`).

## Limitations and next steps

- Complex multi-column/table layout is only heuristically flagged; no OCR is implemented. Pages with warnings are held for review. Page labels are not visually verified.
- Clause headings are heuristically recognized. Complex tables, multi-column text, OCR errors, amendments, schedules, and endorsement precedence require stronger extraction and review.
- Lexical retrieval has not been compared with a hybrid semantic system on an independently annotated set.
- Independent clause recall@5 >=95% is **not established**. Have qualified reviewers annotate a held-out corpus for each exact policy version, then freeze labels/configuration and evaluate without tuning on that set.
- Production corpus ingestion remains blocked until source rights and retention/use authorization are evidenced, an external storage key is configured, and an operator reviews extracted pages. PDF-byte/text/page hash linkage is now present for ingested records; no licensed document has been ingested.

No automatic coverage, rejection, or payable calculation is enabled.

## Commands and acceptance status

- `npm run policy:ingest -- /absolute/path/to/request.json` ingests a relative-to-manifest PDF path; authorized sources require rights evidence and secure external-key storage. Synthetic fixture PDFs are test-only.
- `node --test test-policy-corpus-live.js test-policy-provisional-benchmark.js` — 6/6 pass.
- `npm run policy:benchmark -- work/phase5b-provisional-benchmark.json` — 5-query held-out synthetic diagnostic, not formal accuracy evidence.
- Engineering path: **PASS** for synthetic extraction, persistent store restart, server route and citation/hash verification.
- Licensed production corpus/source rights: **BLOCKED** pending documented authorization, deployment policy and key configuration.
- Complex PDF/OCR reliability: **BLOCKED** for scanned/table/column pages pending reviewed extraction/OCR adapter.
- Independent held-out clause recall ≥95%: **BLOCKED**; no qualified independent annotations or licensed corpus exists. Synthetic fixture labels are not accuracy evidence.
