// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Pure helpers for serving and framing the ORIGINAL uploaded document for
// human verification. No filesystem access happens here: the server resolves
// bytes through the existing authorised storage layer and only uses these
// functions to validate and describe the response.

const SERVABLE = Object.freeze({
  "application/pdf": { ext: "pdf", kind: "pdf" },
  "image/png": { ext: "png", kind: "image" },
  "image/jpeg": { ext: "jpg", kind: "image" },
});

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function isServable(mimeType) {
  return Object.prototype.hasOwnProperty.call(SERVABLE, String(mimeType || ""));
}

function validateSourceRequest({ claimId, documentId, document = null, mimeType = null } = {}) {
  if (typeof claimId !== "string" || !UUID.test(claimId))
    return { ok: false, code: "INVALID_CLAIM_REFERENCE" };
  if (typeof documentId !== "string" || !UUID.test(documentId))
    return { ok: false, code: "INVALID_DOCUMENT_REFERENCE" };
  if (!document) return { ok: false, code: "DOCUMENT_NOT_FOUND" };
  const mime = mimeType || document.mime_type;
  if (!isServable(mime)) return { ok: false, code: "SOURCE_PREVIEW_UNSUPPORTED_TYPE" };
  return { ok: true, mime_type: mime, kind: SERVABLE[mime].kind };
}

// RFC 5987/6266-safe inline disposition. The stored name is user supplied, so
// it is stripped to a conservative ASCII fallback plus an encoded UTF-8 form.
function sanitiseFilename(name, fallback = "source-document") {
  const base = String(name == null ? "" : name).split(/[\\/]/).pop();
  const ascii = base.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_").trim();
return ascii && ascii !== "." && ascii !== ".." ? ascii.slice(0, 120) : fallback;
}

function sourceHeaders({ mimeType, filename = null, pageCount = null } = {}) {
  if (!isServable(mimeType)) throw Error("SOURCE_PREVIEW_UNSUPPORTED_TYPE");
  const safe = sanitiseFilename(filename);
  const encoded = encodeURIComponent(safe).replace(/['()*]/g, (c) =>
    "%" + c.charCodeAt(0).toString(16).toUpperCase());
  const headers = {
    "content-type": mimeType,
    "content-disposition": `inline; filename="${safe}"; filename*=UTF-8''${encoded}`,
    "cache-control": "no-store, max-age=0",
    pragma: "no-cache",
    "x-content-type-options": "nosniff",
    // Same-origin embedding only; the app itself is never frameable.
    "x-frame-options": "SAMEORIGIN",
    // Not sandboxed: the browser's built-in PDF viewer must still render, and
    // nosniff plus a fixed content-type means this is never interpreted as HTML.
    "content-security-policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
    "referrer-policy": "no-referrer",
  };
  if (Number.isInteger(pageCount) && pageCount > 0) headers["x-source-page-count"] = String(pageCount);
  return headers;
}

function clampPage(page, pageCount) {
  const count = Number.isInteger(pageCount) && pageCount > 0 ? pageCount : 1;
  const parsed = Number(page);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return parsed > count ? count : parsed;
}

// Browser-native PDF viewers honour these fragment parameters; no CSP change
// and no plugin are required.
function pdfFragment({ page = null, zoom = null, pageCount = null } = {}) {
  const parts = [];
  if (page != null) parts.push("page=" + clampPage(page, pageCount));
  // null/"" means "leave the viewer zoom alone" — Number(null) is 0, which
  // would otherwise be clamped up to a 50% override on every open.
  const z = zoom == null || zoom === "" ? NaN : Number(zoom);
  if (Number.isFinite(z)) parts.push("zoom=" + Math.min(400, Math.max(50, Math.round(z))));
  return parts.length ? "#" + parts.join("&") : "";
}

// A crop may only be requested from real coordinates the OCR model produced.
// Hostile or degenerate geometry is rejected rather than clamped silently.
function validateCropRegion({ bbox, sourceWidth, sourceHeight, margin = 0.04,
  maxPixels = 8_000_000 } = {}) {
  const reject = (code) => ({ ok: false, code });
  if (!Array.isArray(bbox) || bbox.length !== 4) return reject("CROP_BBOX_MISSING_OR_MALFORMED");
  if (!bbox.every((v) => typeof v === "number" && Number.isFinite(v))) return reject("CROP_BBOX_NON_FINITE");
  if (!Number.isFinite(sourceWidth) || !Number.isFinite(sourceHeight) ||
      sourceWidth <= 0 || sourceHeight <= 0) return reject("CROP_SOURCE_DIMENSIONS_UNKNOWN");
  const [x0, y0, x1, y1] = bbox;
  if (x1 <= x0 || y1 <= y0) return reject("CROP_BBOX_INVERTED");
  if (x1 > sourceWidth * 1.001 || y1 > sourceHeight * 1.001) return reject("CROP_BBOX_OUT_OF_BOUNDS");
  const mx = Math.round((x1 - x0) * margin);
  const my = Math.round((y1 - y0) * margin);
  const left = Math.max(0, Math.round(x0) - mx);
  const top = Math.max(0, Math.round(y0) - my);
  const right = Math.min(Math.round(sourceWidth), Math.round(x1) + mx);
  const bottom = Math.min(Math.round(sourceHeight), Math.round(y1) + my);
  const width = right - left;
  const height = bottom - top;
  if (width < 8 || height < 8) return reject("CROP_TOO_SMALL");
  if (width * height > maxPixels) return reject("CROP_TOO_LARGE");
  return { ok: true, x: left, y: top, width, height, margin_px: { x: mx, y: my },
    region_fraction: { x: left / sourceWidth, y: top / sourceHeight,
      width: width / sourceWidth, height: height / sourceHeight } };
}

// No OCR box is credible without an explicit coordinate contract and source
// identity. Legacy bare bbox arrays intentionally cannot produce highlights.
function canonicalSourceRegion({ geometry, documentId, sha256, physicalPage,
  sourceWidth, sourceHeight, maxPixels = 8_000_000, margin = 0.04,
  exifOrientation = 1 } = {}) {
  const reject = (code) => ({ ok: false, code });
  if (!geometry || typeof geometry !== "object" || !Array.isArray(geometry.bbox))
    return reject("SOURCE_GEOMETRY_UNVERIFIED");
  if (!/^[a-f0-9]{64}$/.test(String(sha256 || "")) ||
    geometry.source_sha256 !== sha256 || geometry.document_id !== documentId)
    return reject("SOURCE_GEOMETRY_IDENTITY_MISMATCH");
  if (!Number.isSafeInteger(physicalPage) || physicalPage < 1 ||
    geometry.physical_page !== physicalPage)
    return reject("SOURCE_GEOMETRY_PAGE_UNVERIFIED");
  if (!Number.isSafeInteger(sourceWidth) || !Number.isSafeInteger(sourceHeight) ||
    sourceWidth < 1 || sourceHeight < 1 ||
    geometry.source_width !== sourceWidth || geometry.source_height !== sourceHeight)
    return reject("SOURCE_GEOMETRY_DIMENSIONS_MISMATCH");
  const format = geometry.bbox_format, units = geometry.units;
  if (!["xyxy", "xywh"].includes(format) ||
      !["pixels", "normalized"].includes(units) ||
      !["top-left", "bottom-left"].includes(geometry.origin))
    return reject("SOURCE_GEOMETRY_CONVENTION_UNKNOWN");
  if (!Array.isArray(geometry.bbox) || geometry.bbox.length !== 4 ||
    !geometry.bbox.every(x => typeof x === "number" && Number.isFinite(x)))
    return reject("SOURCE_GEOMETRY_BBOX_INVALID");
  let [a,b,c,d] = geometry.bbox;
  if (format === "xywh") { c += a; d += b; }
  if (units === "normalized") {
    if (geometry.bbox.some(v => v < 0 || v > 1)) return reject("SOURCE_GEOMETRY_NORMALIZED_INVALID");
    a *= sourceWidth; c *= sourceWidth; b *= sourceHeight; d *= sourceHeight;
  }
  if (geometry.origin === "bottom-left") [b,d] = [sourceHeight - d, sourceHeight - b];
  if (c <= a || d <= b || a < 0 || b < 0 || c > sourceWidth || d > sourceHeight)
    return reject("SOURCE_GEOMETRY_OUT_OF_BOUNDS");
  // Coordinate transform is performed before pixel crop. The image is oriented
  // once by sharp, so EXIF mirrored transforms are rejected unless separately
  // demonstrated and tested. For PDF raster pages use orientation=1: Poppler
  // has already applied the source page's PDF rotation.
  let rotation = 0;
  if (exifOrientation === 3) rotation = 180;
  else if (exifOrientation === 6) rotation = 90;
  else if (exifOrientation === 8) rotation = 270;
  else if (exifOrientation !== 1) return reject("SOURCE_GEOMETRY_EXIF_UNSUPPORTED");
  if (rotation === 90) [a,b,c,d] = [sourceHeight-d,a,sourceHeight-b,c];
  if (rotation === 180) [a,b,c,d] = [sourceWidth-c,sourceHeight-d,sourceWidth-a,sourceHeight-b];
  if (rotation === 270) [a,b,c,d] = [b,sourceWidth-c,d,sourceWidth-a];
  const orientedWidth = rotation % 180 ? sourceHeight : sourceWidth;
  const orientedHeight = rotation % 180 ? sourceWidth : sourceHeight;
  const crop = validateCropRegion({ bbox: [a,b,c,d], sourceWidth: orientedWidth,
    sourceHeight: orientedHeight, maxPixels, margin });
  if (!crop.ok) return crop;
  return { ...crop, bbox: [a,b,c,d], original_bbox: [...geometry.bbox],
    original_format: format, original_units: units, original_origin: geometry.origin,
    source_width: sourceWidth, source_height: sourceHeight,
    oriented_width: orientedWidth, oriented_height: orientedHeight,
    exif_orientation: exifOrientation, applied_rotation_degrees: rotation,
    physical_page: physicalPage, source_sha256: sha256,
    document_id: documentId };
}

// The verification vocabulary is explicit so the UI and the API cannot drift
// into ad-hoc strings.
const FIELD_STATUS = Object.freeze({
  EXTRACTED_UNVERIFIED: "EXTRACTED_UNVERIFIED",
  LABEL_NORMALIZED: "LABEL_NORMALIZED",
  ARITHMETIC_CONSISTENT: "ARITHMETIC_CONSISTENT",
  OCR_CONFLICT: "OCR_CONFLICT",
  SOURCE_NOT_LOCATED: "SOURCE_NOT_LOCATED",
  MANUAL_REVIEW_REQUIRED: "MANUAL_REVIEW_REQUIRED",
  CLAIMANT_CONFIRMED: "CLAIMANT_CONFIRMED",
  CLAIMANT_CORRECTED: "CLAIMANT_CORRECTED",
  UNREADABLE_RESCAN_REQUIRED: "UNREADABLE_RESCAN_REQUIRED",
});

const HUMAN_ONLY = new Set([FIELD_STATUS.CLAIMANT_CONFIRMED, FIELD_STATUS.CLAIMANT_CORRECTED]);

// Derived, never asserted: only an explicit recorded review action may yield a
// human-confirmed status.
function fieldStatusFor({ value = null, review = null, conflict = false,
  labelNormalized = false, arithmeticConsistent = false, quoted = false,
  rescanRequired = false } = {}) {
  if (review) return review.action === "correct" || review.action === "add"
    ? FIELD_STATUS.CLAIMANT_CORRECTED : FIELD_STATUS.CLAIMANT_CONFIRMED;
  if (rescanRequired) return FIELD_STATUS.UNREADABLE_RESCAN_REQUIRED;
  if (conflict) return FIELD_STATUS.OCR_CONFLICT;
  if (value == null) return quoted ? FIELD_STATUS.MANUAL_REVIEW_REQUIRED : FIELD_STATUS.SOURCE_NOT_LOCATED;
  if (labelNormalized) return FIELD_STATUS.LABEL_NORMALIZED;
  if (arithmeticConsistent) return FIELD_STATUS.ARITHMETIC_CONSISTENT;
  return quoted ? FIELD_STATUS.EXTRACTED_UNVERIFIED : FIELD_STATUS.SOURCE_NOT_LOCATED;
}

module.exports = { SERVABLE, FIELD_STATUS, HUMAN_ONLY, isServable, validateSourceRequest,
  sanitiseFilename, sourceHeaders, clampPage, pdfFragment, validateCropRegion, canonicalSourceRegion, fieldStatusFor };
