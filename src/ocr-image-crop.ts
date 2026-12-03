"use strict";
const crypto = require("node:crypto");
const sharp = require("sharp");
const { canonicalSourceRegion } = require("./ocr-source-preview");
const sha256 = (bytes: Buffer): string => crypto.createHash("sha256").update(bytes).digest("hex");

// Original bytes or a SHA-verified rasterized PDF page only. Never convert a
// textual OCR guess into a crop. Image decoding runs with libvips pixel limits.
type CropSourceOptions = {
  bytes?: unknown;
  geometry?: unknown;
  documentId?: string;
  sourceSha256?: string;
  physicalPage?: number;
  maxPixels?: number;
  margin?: number;
  parentSourceSha256?: string | null;
};

async function cropSourceRegion({ bytes, geometry, documentId, sourceSha256,
  physicalPage = 1, maxPixels = 8_000_000, margin = 0.04,
  parentSourceSha256 = null }: CropSourceOptions = {}) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 24 * 1024 * 1024)
    throw Object.assign(Error("Invalid crop source bytes"), { code: "CROP_SOURCE_INVALID" });
  if (sha256(bytes) !== sourceSha256)
    throw Object.assign(Error("Source image hash changed"), { code: "CROP_SOURCE_HASH_MISMATCH" });
  const src = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" });
  const metadata = await src.metadata();
  if (!["png", "jpeg"].includes(metadata.format) || !metadata.width || !metadata.height)
    throw Object.assign(Error("Unsupported image type"), { code: "CROP_IMAGE_UNSUPPORTED" });
  const region = canonicalSourceRegion({ geometry, documentId,
    sha256: parentSourceSha256 || sourceSha256, physicalPage,
    sourceWidth: metadata.width, sourceHeight: metadata.height,
    exifOrientation: metadata.orientation || 1, margin, maxPixels });
  if (!region.ok) throw Object.assign(Error(region.code), { code: region.code });
  const cropped = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" })
    .autoOrient().extract({ left: region.x, top: region.y,
      width: region.width, height: region.height }).png().toBuffer();
  const croppedMeta = await sharp(cropped).metadata();
  if (croppedMeta.width !== region.width || croppedMeta.height !== region.height)
    throw Object.assign(Error("Crop dimensions changed"), { code: "CROP_OUTPUT_DIMENSIONS_INVALID" });
  return { bytes: cropped, sha256: sha256(cropped), format: "png", region,
    source_sha256: sourceSha256, parent_source_sha256: parentSourceSha256 || sourceSha256,
    crop_width: region.width, crop_height: region.height };
}
module.exports = { cropSourceRegion };
