// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { headerColumns } = require("./ocr-layout");
const { exactPaise } = require("./ocr-verification");

/**
 * Review-only geometry candidates for arbitrary OCR invoice tables. Never
 * merge these into verified bill items or human confirmations. A constructed
 * table row is NOT an exact OCR source quote or proof of a source image value.
 */
function reconstructInvoiceTableCandidates(document) {
  if (!document || !Array.isArray(document.pages)) throw Error("SPATIAL_INVOICE_DOCUMENT_REQUIRED");
  const candidates = [], issues = [];
  for (const page of document.pages) {
    const blocks = page.blocks;
    if (!Array.isArray(blocks) || !blocks.length) continue;
    if (blocks.length > 20000) {
      issues.push({ page: page.page_number, code: "SPATIAL_WORD_LIMIT_REVIEW_REQUIRED" });
      continue;
    }
    const words = [];
    for (const [index, block] of blocks.entries()) {
      if (!block || typeof block.text !== "string" || block.text.length > 80 ||
          block.text.includes("\n") || !Array.isArray(block.bbox) || block.bbox.length !== 4 ||
          !block.bbox.every(x => Number.isFinite(x)) ||
          block.bbox[0] >= block.bbox[2] || block.bbox[1] >= block.bbox[3]) continue;
      const text = block.text.trim();
      if (!text) continue;
      words.push({
        text, centerX: (block.bbox[0] + block.bbox[2]) / 2,
        centerY: (block.bbox[1] + block.bbox[3]) / 2,
        height: block.bbox[3] - block.bbox[1],
        bbox: [...block.bbox],
        word_index: index, confidence: Number.isFinite(block.confidence) ? block.confidence : null
      });
    }
    if (words.length < 6) continue;
    const sorted = words.sort((a, b) => a.centerY - b.centerY || a.centerX - b.centerX);
    const heights = sorted.map(w => w.height).sort((a,b)=>a-b);
    const medianHeight = heights[Math.floor(heights.length / 2)];
    if (!(medianHeight > 0)) continue;
    const groups = [];
    for (const word of sorted) {
      const last = groups.at(-1);
      if (last && Math.abs(word.centerY - last.centerY) <= Math.min(
          Math.max(medianHeight * .55, 1), medianHeight * 1.5)) {
        last.words.push(word);
        last.centerY = (last.centerY * (last.words.length - 1) + word.centerY) / last.words.length;
      } else groups.push({ centerY: word.centerY, words: [word] });
    }
    let headers = null;
    for (const group of groups) {
      const rowWords = group.words.sort((a,b) => a.centerX - b.centerX);
      const labels = rowWords.map(word => word.text);
      const header = headerColumns(labels);
      if (header) {
        const positions = Object.entries(header).map(([key,index]) =>
          ({ key, centerX: rowWords[index].centerX })).sort((a,b)=>a.centerX-b.centerX);
        if (new Set(positions.map(x => x.centerX)).size === positions.length)
          headers = positions;
        continue;
      }
      if (!headers) continue;
      if (candidates.length >= 150) {
        issues.push({page: page.page_number, code: "SPATIAL_CANDIDATE_LIMIT_REVIEW_REQUIRED"});
        break;
      }
      const columns = Object.fromEntries(headers.map(x => [x.key, []]));
      const geometry = Object.fromEntries(headers.map(x => [x.key, []]));
      for (const word of rowWords) {
        let nearest = headers[0].key, distance = Infinity;
        for (const headerCol of headers) {
          const d = Math.abs(word.centerX - headerCol.centerX);
          if (d < distance) { nearest = headerCol.key; distance = d; }
        }
        columns[nearest].push(word.text);
        geometry[nearest].push({ token: word.text, word_index: word.word_index,
          bbox: [...word.bbox], confidence: word.confidence });
      }
      const values = Object.fromEntries(Object.entries(columns).map(([k,v]) => [k,v.join(" ").trim() || null]));
      // Lines with no money and no description may be subheadings; never turn
      // them into an invoice item by guessing from neighbouring rows.
      if (!values.description && !values.total) continue;
      const status = !values.description || !values.total ?
        "SPATIAL_ROW_INCOMPLETE_REQUIRES_REVIEW" : "SPATIAL_WORD_GROUP_ONLY_NOT_IMAGE_VERIFIED";
      let amount = null;
      try { amount = exactPaise(values.total); }
      catch { /* retain raw OCR token without inventing an amount */ }
      candidates.push({
        status, source_document_id: document.id,
        source_document_sha256: document.sha256,
        ocr_page: page.page_number, physical_page: page.physical_page ?? null,
        original_ocr_word_groups: geometry,
        raw_values: values, possible_total_paise: amount,
        source_quote_is_contiguous: false,
        source_verified: false, human_confirmed: false,
        needs_claimant_original_image_review: true
      });
    }
  }
  return { candidates, issues, source_verified: false };
}
module.exports = { reconstructInvoiceTableCandidates };