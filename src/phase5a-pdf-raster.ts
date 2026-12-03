// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { PDFDocument } = require("pdf-lib");
const sharp = require("sharp");
const { parseBillText } = require("./document-intelligence");
const run = promisify(execFile);
const sha256 = (x) => crypto.createHash("sha256").update(x).digest("hex");
// A typical A4 bill rasterized with a 1,600-pixel long edge has only ~137
// effective DPI. The explicit detail profile preserves smaller vector glyphs
// without inventing pixels in an already low-resolution photograph. Bound
// decompressed pixels before sending any image to OCR.
const RASTER_PROFILES = Object.freeze({
  standard: { long_edge_px: 1600, max_pixels: 8_000_000 },
  detail: { long_edge_px: 3200, max_pixels: 8_000_000 },
});
function rasterScaleTo(page, profile = "standard") {
  const limits = RASTER_PROFILES[profile];
  if (!limits) throw Error("PDF_RASTER_PROFILE_UNSUPPORTED");
  const { width, height } = page.getSize();
  if (![width, height].every(x => Number.isFinite(x) && x > 0))
    throw Error("PDF_RASTER_PAGE_GEOMETRY_INVALID");
  const long = Math.max(width, height), short = Math.min(width, height);
  const ratio = short / long;
  const pixelBound = Math.floor(Math.sqrt((limits.max_pixels - 16000) / ratio));
  const scaleTo = Math.min(limits.long_edge_px, pixelBound);
  if (!Number.isInteger(scaleTo) || scaleTo < 200)
    throw Error("PDF_RASTER_PAGE_GEOMETRY_UNSUPPORTED");
  return scaleTo;
}
async function rasterizePdfPages(pdfBytes, { pages = null, profile = "standard" } = {}) {
  if (!Object.hasOwn(RASTER_PROFILES, profile))
    throw Error("PDF_RASTER_PROFILE_UNSUPPORTED");
  if (!Buffer.isBuffer(pdfBytes) || pdfBytes.length > 20 * 1024 * 1024) throw Error("PDF_RASTER_INPUT_INVALID");
  const pdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const count = pdf.getPageCount();
  if (!count || count > 8) throw Error("PDF_RASTER_PAGE_LIMIT");
  // A targeted retry never rasterizes unaffected pages. Missing/ambiguous
  // mapping must be resolved by the caller rather than falling back to page 1.
  if (pages !== null && (!Array.isArray(pages) || !pages.length ||
      pages.length > 8 || !pages.every(n => Number.isInteger(n) && n >= 1 && n <= count)))
    throw Error("PDF_RASTER_TARGET_PAGES_INVALID");
  const targetPages = pages === null ? Array.from({ length: count }, (_, i) => i + 1)
    : [...new Set(pages)].sort((a, b) => a - b);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "claimsathi-pdf-raster-"));
  try {
    await fs.chmod(dir, 0o700);
    const filename = path.join(dir, "document.pdf");
    await fs.writeFile(filename, pdfBytes, { mode: 0o600, flag: "wx" });
    const images = [];
    for (const page of targetPages) {
      const prefix = path.join(dir, `page-${page}`);
      const pdfPage = pdf.getPage(page - 1);
      const scaleTo = rasterScaleTo(pdfPage, profile);
      await run("pdftoppm", ["-f", String(page), "-l", String(page),
        "-singlefile", "-scale-to", String(scaleTo), "-png", filename, prefix],
        { timeout: 30000, maxBuffer: 1024 * 1024 });
      const bytes = await fs.readFile(prefix + ".png");
      if (bytes.length > 8 * 1024 * 1024 ||
          bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
        throw Error("PDF_RASTER_IMAGE_INVALID");
      const metadata = await sharp(bytes, { limitInputPixels: 8_000_000, failOn: "error" }).metadata();
      if (!metadata.width || !metadata.height ||
          metadata.width * metadata.height > 8_000_000)
        throw Error("PDF_RASTER_PIXEL_LIMIT");
      images.push({ bytes, sha256: sha256(bytes), page,
        physical_page: page, raster_profile: profile,
        raster_scale_to_px: scaleTo, raster_width_px: metadata.width,
        raster_height_px: metadata.height,
        pdf_rotation_degrees: pdfPage.getRotation().angle });
    }
    if (images.length !== targetPages.length) throw Error("PDF_RASTER_PAGE_MISMATCH");
    return { page_count: count, images };
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
function choosePdfOcrReviewCandidate({pdfSha256,primary,secondary}) {
  const parse = (text) => parseBillText({id:"provisional",sha256:pdfSha256,pages:String(text||"").split(/\f/).map((t,i)=>({page_number:i+1,text:t,confidence:null}))});
  const a=parse(primary.text),b=parse(secondary.text);
  const improve=b.items.length>a.items.length && b.reconciliation.status==="RECONCILED" &&
    b.items.every(x=>x.calculated_total_paise!=null && x.discrepancy_paise==="0" && !x.duplicate);
  // A candidate that makes the bill balance is not proof that its OCR is true.
  // Never replace primary extraction with competing model text without review.
  return {selected:"primary",review_candidate:improve?"raster_review":null,
    reason:improve?"more_complete_reconciled_candidate_requires_claimant_review":"raster_candidate_not_more_complete",
    primary_item_count:a.items.length,raster_item_count:b.items.length,review_required:true};
}
module.exports={rasterizePdfPages,rasterScaleTo,RASTER_PROFILES,choosePdfOcrReviewCandidate};
