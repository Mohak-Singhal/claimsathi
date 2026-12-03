// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Geometric OCR layout adapter. Source words and bounding boxes are immutable;
 * "rows" are reviewable groupings, not authenticated facts or text quotes.
 * No access to model truth/ground-truth labels is required to build rows.
 */
function parseTesseractTsv(source, { imageWidth, imageHeight, maxWords = 30000 } = {}) {
  if (!Number.isInteger(imageWidth) || imageWidth < 1 || imageWidth > 30000 ||
      !Number.isInteger(imageHeight) || imageHeight < 1 || imageHeight > 30000)
    throw Error("OCR_SPATIAL_IMAGE_SIZE_INVALID");
  if (typeof source !== "string" || source.length > 8_000_000)
    throw Error("OCR_SPATIAL_TSV_INVALID");
  const lines = source.split(/\r?\n/);
  if (!/^level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext$/.test(lines[0]?.trim() || ""))
    throw Error("OCR_SPATIAL_TSV_HEADER_INVALID");
  const words = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const cells = line.split("\t");
    if (cells.length < 12 || !/^\d+$/.test(cells[0])) continue;
    if (Number(cells[0]) !== 5) continue;
    const text = cells.slice(11).join("\t").trim();
    if (!text || text.length > 500) continue;
    const [left, top, width, height] = cells.slice(6, 10).map(Number);
    const confidence = Number(cells[10]);
    if (![left, top, width, height, confidence].every(Number.isFinite) ||
        ![left, top, width, height].every(Number.isInteger) ||
        left < 0 || top < 0 || width <= 0 || height <= 0 ||
        left + width > imageWidth || top + height > imageHeight) continue;
    words.push({ text, bbox: [left, top, left + width, top + height],
      center_y: top + height / 2,
      confidence: confidence >= 0 && confidence <= 100 ? confidence / 100 : null,
      tsv_line: words.length + 1 });
    if (words.length > maxWords) throw Error("OCR_SPATIAL_WORD_LIMIT");
  }
  return words;
}
function parseCghsCode(raw) {
  if (typeof raw !== "string") return null;
  // A *suggested* narrow alias, never a silently corrected source code.
  const m = /^LB([0O])(\d{2})(?=$|[^a-z0-9])/i.exec(raw);
  if (!m) return null;
  const original = m[0].replace(/[^A-Z0-9]+$/gi, "").toUpperCase();
  return { raw_code: original, proposed_code: "LB0" + m[2],
    code_status: m[1] === "0" ? "SOURCE_TOKEN_EXACT" :
      "CONFUSABLE_O_ZERO_REQUIRES_SOURCE_REVIEW" };
}
function reconstructSpatialRateRows(words, { imageWidth, imageHeight,
  minColumnRatio = 0.48, maxColumnRatio = 0.88, expectedColumns = 3 } = {}) {
  if (!Array.isArray(words) || !Number.isInteger(imageWidth) || !Number.isInteger(imageHeight) ||
      imageWidth < 1 || imageHeight < 1 || !Number.isInteger(expectedColumns) ||
      expectedColumns < 1 || expectedColumns > 12 ||
      !(minColumnRatio >= 0 && maxColumnRatio <= 1 && maxColumnRatio > minColumnRatio))
    throw Error("OCR_SPATIAL_ROW_CONFIG_INVALID");
  const result = [], seen = new Set();
  const anchors = words.map(word => ({ word, code: parseCghsCode(word.text) }))
    .filter(x => x.code);
  for (const { word: anchor, code } of anchors) {
    const other = words.filter(word =>
      word !== anchor &&
      word.center_y >= anchor.bbox[1] - Math.max(5, (anchor.bbox[3] - anchor.bbox[1]) * 0.65) &&
      word.center_y <= anchor.bbox[3] + Math.max(5, (anchor.bbox[3] - anchor.bbox[1]) * 0.65) &&
      word.bbox[0] >= imageWidth * minColumnRatio &&
      word.bbox[0] <= imageWidth * maxColumnRatio &&
      /^\d{1,6}$/.test(word.text));
    const sorted = other.sort((a, b) => a.bbox[0] - b.bbox[0]);
    const enough = sorted.length === expectedColumns &&
      sorted.every((word, index) => index === 0 ||
        word.bbox[0] >= sorted[index - 1].bbox[2] + 4);
    const duplicate = seen.has(code.proposed_code);
    seen.add(code.proposed_code);
    result.push({ ...code, amount_strings: enough ? sorted.map(w => w.text) : null,
      anchor_bbox: [...anchor.bbox],
      amount_bboxes: enough ? sorted.map(w => [...w.bbox]) : [],
      raw_tokens: [anchor.text, ...sorted.map(w => w.text)],
      original_word_positions: [anchor.tsv_line, ...sorted.map(w => w.tsv_line)],
      duplicate_code: duplicate,
      status: duplicate ? "DUPLICATE_SOURCE_CODE_REVIEW_REQUIRED" :
        !enough ? "MISSING_OR_AMBIGUOUS_RATE_CELLS" :
        code.code_status !== "SOURCE_TOKEN_EXACT" ?
          "CODE_ALIAS_AND_SOURCE_IMAGE_REVIEW_REQUIRED" :
          "OCR_WORD_GEOMETRY_NOT_SOURCE_IMAGE_VERIFIED" });
  }
  return { rows: result, source_word_count: words.length,
    anchor_count: anchors.length, review_required: true,
    errors: anchors.length === 0 ? ["NO_SOURCE_CODE_ANCHORS"] : [] };
}
module.exports = { parseTesseractTsv, parseCghsCode, reconstructSpatialRateRows };