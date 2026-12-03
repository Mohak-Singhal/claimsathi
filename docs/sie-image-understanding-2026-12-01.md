# ClaimSathi: SIE image understanding (visual review, not OCR)

This feature is independent of the OCR/markdown extractor. After uploading a PNG or JPEG image to a claim, choose **Visual image review (SIE)** in the SIE section, select the uploaded image, choose one of the four supported visual questions, and explicitly check the existing SIE processing-consent box. The feature checks for a matching source SHA-256 and preserves the original image. The response is an **unverified visual suggestion**: it does not change the confirmed claim data, approve documents, calculate a payable amount, decide coverage, or write visual text into policy evidence.

## Integrated Visual Bill Verification

After a consented SIE OCR pass on a PNG/JPEG hospital bill, open **Bill line review → Visual bill verification**. Confirm third-party processing consent in **Optional SIE Inference**, then click **Check image visually with SIE**. This invokes exactly one configured vision chat request (unless an unchanged result is reused), independently of OCR, with explicit model-availability and per-call credit quotation checks. The four original manual image Q&A questions remain available separately.

The vision model is asked for a tightly scoped JSON observation: whether the page edges look cropped, whether text appears unreadable, whether a table is cut off, and the visibly legible final amount or `null`. The model is never asked to adjudicate policy terms, interpret treatment or decide reimbursement. Invalid, non-JSON or uncertain model output cannot become a matching bill total.

The deterministic visual comparison reports `POSSIBLY_CROPPED_BILL`, `POSSIBLY_UNREADABLE_IMAGE`, `VISUAL_OCR_TOTAL_DISAGREEMENT`, `TOTAL_NOT_CROSSCHECKABLE`, `VISUAL_UNCERTAINTY` or `VISUAL_MODEL_OUTPUT_UNUSABLE` as applicable. An exact numeric match is named `MATCH_SUGGESTED_NOT_VERIFIED`, never `verified`. The comparison uses the existing OCR bill-review grand total when available and integer paise. It never writes to the extracted text, itemized rows, confirmed facts or bill corrections.

The source-bound result is stored as `documents[].visual_verification`, with original document SHA-256, OCR text SHA-256, model identity, visual observations, warning codes, estimated credits and an optional claimant acknowledgement. Its display is marked stale after OCR/source changes. If a fresh result contains warnings, draft-package approval is blocked until the claimant explicitly inspects the original image and acknowledges the warning; acknowledgement alone does not prove the OCR amount or document authenticity.

The test commands are `node --test test-visual-bill-verification.js test-visual-bill-live-api.js test-sie-image-qa.js` and `npm run verify`. The live API test uses a fake SIE provider and fully fictional PNG and OCR data, not real patient files or remote model traffic.

**Boundaries:** automatic vision on upload is intentionally not enabled (each remote image call requires consent and a capped, authorized request); PDF-to-image VQA is not enabled; hosted model accuracy and Hindi/Hinglish visual responses remain unverified; production acceptance remains blocked.

## Configuration

The feature is **off by default**. Configure a SIE endpoint and explicit available vision chat model:

```sh
SIE_BASE_URL=https://api.superlinked.com
SIE_API_KEY=... # operator-supplied secret, never commit
SIE_IMAGE_QA_MODEL=... # an account-accessible multimodal chat model supporting image input
SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS=0.5 # example limit; operator must approve budget
```

Model selection must come from the configured SIE account's live model catalog, **not** a hardcoded assumption of availability. Only model IDs matching a restricted format are accepted. Before inference the server calls `getModel` to require `state: available` and an image input, followed by a no-charge `estimate('/v1/chat/completions', request)` call. A missing/unparseable quote, unavailable model, absent cap, or quote over the operator cap aborts before any image dispatch. The cap must be positive and at most 200 credits, and applies only to this one visual question. Actual charged credits must be reconciled with provider records; request failure after dispatch may still incur charges. No automatic fallback, retries, or PDF raster conversion are allowed. Vision supports PNG and JPEG only, up to 4 MiB per question. Model language handling has not been independently validated; the four fixed questions are in English.

The protected route is `POST /api/claims/:claimId/sie-image-qa` with `{document_id,question_key,processing_consent:true}`. Questions are restricted to `layout`, `legibility`, `totals`, `completeness`. The route inherits the existing claim write authorization and CSRF controls, and requires the currently valid third-party processing consent record in secure mode. It rejects approved/locked claims and altered or missing uploaded images. The model response is not persisted to the claim; an audit event records source identity and the type of question, not the answer. Text is HTML-escaped in the UI to prevent executing instructions from the image/model.

To test without a live or paid provider:

```sh
node --test test-sie-image-qa.js
npm run verify
```

**Limitations:** no real model-availability, language-quality or image-answer accuracy evaluation was performed. This is NOT a substitute for OCR page-level arithmetic checks, clinical review, source authentication or insurer approval. Do not upload patient images until privacy, processing and vendor agreements allow it.
