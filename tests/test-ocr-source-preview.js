"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { isServable, validateSourceRequest, sanitiseFilename, sourceHeaders,
  clampPage, pdfFragment, validateCropRegion, fieldStatusFor, FIELD_STATUS,
  SERVABLE } = require("../src/ocr-source-preview");

const CLAIM = "22222222-2222-2222-2222-222222222222";
const DOC = "33333333-3333-3333-3333-333333333333";

test("only PDF, PNG and JPEG may be served as source evidence", () => {
  assert.equal(isServable("application/pdf"), true);
  assert.equal(isServable("image/png"), true);
  assert.equal(isServable("image/jpeg"), true);
  assert.equal(isServable("text/html"), false);
  assert.equal(isServable("image/svg+xml"), false);
  assert.equal(isServable("application/x-shockwave-flash"), false);
  assert.deepEqual(Object.keys(SERVABLE).sort(), ["application/pdf", "image/jpeg", "image/png"]);
});

test("invalid claim or document references are rejected before any read", () => {
  assert.equal(validateSourceRequest({ claimId: "../../etc", documentId: DOC }).ok, false);
  assert.equal(validateSourceRequest({ claimId: CLAIM, documentId: "../x" }).ok, false);
  assert.equal(validateSourceRequest({ claimId: CLAIM, documentId: DOC }).code, "DOCUMENT_NOT_FOUND");
  const unsupported = validateSourceRequest({ claimId: CLAIM, documentId: DOC,
    document: { mime_type: "text/html" } });
  assert.equal(unsupported.ok, false);
  assert.equal(unsupported.code, "SOURCE_PREVIEW_UNSUPPORTED_TYPE");
  const ok = validateSourceRequest({ claimId: CLAIM, documentId: DOC,
    document: { mime_type: "image/png" } });
  assert.equal(ok.ok, true);
  assert.equal(ok.kind, "image");
});

test("untrusted filenames are stripped and encoded, never echoed raw", () => {
  assert.equal(sanitiseFilename("../../etc/passwd"), "passwd");
  assert.equal(sanitiseFilename("/tmp/a\"b\\c.png"), "c.png");
  assert.equal(sanitiseFilename("a\"b.png"), "a_b.png");
  assert.equal(sanitiseFilename(""), "source-document");
  assert.equal(sanitiseFilename(".."), "source-document");
  assert.ok(sanitiseFilename("x".repeat(500)).length <= 120);
});

test("source responses are inline, non-cacheable and cannot be sniffed as HTML", () => {
  const h = sourceHeaders({ mimeType: "application/pdf", filename: "bill scan.pdf", pageCount: 2 });
  assert.equal(h["content-type"], "application/pdf");
  assert.match(h["content-disposition"], /^inline; filename="bill scan.pdf"/);
  assert.match(h["content-disposition"], /filename\*=UTF-8''/);
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.match(h["cache-control"], /no-store/);
  assert.equal(h["x-frame-options"], "SAMEORIGIN");
  assert.match(h["content-security-policy"], /default-src 'none'/);
  assert.equal(h["x-source-page-count"], "2");
  assert.throws(() => sourceHeaders({ mimeType: "text/html" }), /UNSUPPORTED_TYPE/);
});

test("page navigation is clamped into the document", () => {
  assert.equal(clampPage(0, 3), 1);
  assert.equal(clampPage(-4, 3), 1);
  assert.equal(clampPage("2", 3), 2, "a numeric string from an input field is still clamped");
  assert.equal(clampPage("x", 3), 1);
  assert.equal(clampPage(9, 3), 3);
  assert.equal(clampPage(2, 3), 2);
  assert.equal(clampPage(5, null), 1);
});

test("PDF fragments clamp zoom and never inject arbitrary text", () => {
  assert.equal(pdfFragment({ page: 2, zoom: 900, pageCount: 4 }), "#page=2&zoom=400");
  assert.equal(pdfFragment({ page: 2, zoom: 10, pageCount: 4 }), "#page=2&zoom=50");
  assert.equal(pdfFragment({ page: 99, pageCount: 2 }), "#page=2");
  assert.equal(pdfFragment({ page: 1 }), "#page=1", "no zoom is added when none was requested");
  assert.equal(pdfFragment({}), "");
  assert.equal(pdfFragment({ page: 1, zoom: "abc" }), "#page=1");
});

test("crop bounds accept a real box and reject hostile geometry", () => {
  const ok = validateCropRegion({ bbox: [100, 200, 400, 260], sourceWidth: 1000,
    sourceHeight: 1400, margin: 0.05 });
  assert.equal(ok.ok, true);
  assert.equal(ok.x, 85);
  assert.equal(ok.y, 197);
  assert.equal(ok.width, 330);
  assert.equal(ok.height, 66);
  assert.deepEqual(ok.margin_px, { x: 15, y: 3 });
  assert.equal(validateCropRegion({ bbox: [400, 260, 100, 200], sourceWidth: 1000,
    sourceHeight: 1400 }).code, "CROP_BBOX_INVERTED");
  assert.equal(validateCropRegion({ bbox: [0, 0, 5000, 5000], sourceWidth: 1000,
    sourceHeight: 1400 }).code, "CROP_BBOX_OUT_OF_BOUNDS");
  assert.equal(validateCropRegion({ bbox: [0, 0, NaN, 10], sourceWidth: 1000,
    sourceHeight: 1400 }).code, "CROP_BBOX_NON_FINITE");
  assert.equal(validateCropRegion({ bbox: [0, 0, 100, 100], sourceWidth: 0,
    sourceHeight: 0 }).code, "CROP_SOURCE_DIMENSIONS_UNKNOWN");
  assert.equal(validateCropRegion({ bbox: [10, 10, 12, 12], sourceWidth: 1000,
    sourceHeight: 1400 }).code, "CROP_TOO_SMALL");
  assert.equal(validateCropRegion({ bbox: [0, 0, 1000, 1400], sourceWidth: 1000,
    sourceHeight: 1400, maxPixels: 1000 }).code, "CROP_TOO_LARGE");
  assert.equal(validateCropRegion({}).code, "CROP_BBOX_MISSING_OR_MALFORMED");
});

test("only a recorded review action yields a human-confirmed field status", () => {
  assert.equal(fieldStatusFor({ value: "100", quoted: true }), FIELD_STATUS.EXTRACTED_UNVERIFIED);
  assert.equal(fieldStatusFor({ value: "100", conflict: true }), FIELD_STATUS.OCR_CONFLICT);
  assert.equal(fieldStatusFor({ value: "100", labelNormalized: true }), FIELD_STATUS.LABEL_NORMALIZED);
  assert.equal(fieldStatusFor({ value: "100", arithmeticConsistent: true }),
    FIELD_STATUS.ARITHMETIC_CONSISTENT);
  assert.equal(fieldStatusFor({ value: null }), FIELD_STATUS.SOURCE_NOT_LOCATED);
  assert.equal(fieldStatusFor({ rescanRequired: true }), FIELD_STATUS.UNREADABLE_RESCAN_REQUIRED);
  assert.equal(fieldStatusFor({ value: "100", review: { action: "confirm" } }),
    FIELD_STATUS.CLAIMANT_CONFIRMED);
  assert.equal(fieldStatusFor({ value: "100", review: { action: "correct" } }),
    FIELD_STATUS.CLAIMANT_CORRECTED);
  // An arithmetic match alone must never read as source-verified.
  assert.notEqual(fieldStatusFor({ value: "100", arithmeticConsistent: true }),
    FIELD_STATUS.CLAIMANT_CONFIRMED);
});
