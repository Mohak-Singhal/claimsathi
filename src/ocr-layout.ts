// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { parseInvoiceTotalLine, normalizeInvoiceLabel } = require("./ocr-normalization");
const { summaryRecordFromCells, summaryRecordFromLine } = require("./ocr-sie-financial");
const HEADERS = {
  description: ["description", "particulars", "item", "item description", "service", "details",
    "billing heads", "billing head", "item name", "service description", "service / description",
    "description of service", "name of service", "service name", "particular",
    "विवरण", "सेवा विवरण", "सेवा का विवरण", "जांच का विवरण", "जाँच का विवरण", "वस्तु विवरण"],
  quantity: ["qty", "quantity", "units", "quantity/days", "quantity / days",
    "quantity days", "qty/days", "qty / days", "no of days", "quantity / day",
    "मात्रा", "संख्या", "दिनों की संख्या"],
  unit_price: ["rate", "unit", "unit price", "unit cost", "price", "unit rate", "amount per unit", "rate in rs",
    "दर", "इकाई मूल्य", "प्रति इकाई दर", "दैनिक दर"],
  discount: ["discount", "disc", "छूट", "रियायत"],
  tax: ["tax", "gst", "igst", "cgst", "sgst", "कर", "जीएसटी"],
  total: ["amount", "line total", "total", "net amount", "net", "value",
    "amount in rs", "amount in rs.", "total amount", "net payable amount",
    "राशि", "कुल राशि", "नेट राशि", "कुल मूल्य", "कुल खर्च"]
};
function decodeEntities(text) {
  return String(text).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (original, code) => {
    const key = code.toLowerCase();
    const fixed = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    if (Object.hasOwn(fixed, key)) return fixed[key];
    const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return Number.isInteger(n) && n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff)
      ? String.fromCodePoint(n) : original;
  });
}
function splitMarkdownCells(line) {
  let text = String(line).trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (/(?<!\\)\|$/.test(text)) text = text.slice(0, -1);
  const cells = [], chars = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\\" && text[i + 1] === "|") { chars.push("|"); i++; }
    else if (text[i] === "|") { cells.push(chars.join("").trim()); chars.length = 0; }
    else chars.push(text[i]);
  }
  cells.push(chars.join("").trim());
  return cells;
}
function headerColumns(cells) {
  const mapping = {}, amountLike = [];
  cells.forEach((cell, idx) => {
    const heading = String(cell).toLowerCase().replace(/<[^>]*>/g, "")
      .replace(/[*_:]/g, "").replace(/\s+/g, " ").trim();
    // "Amount in Rs." is a specific total-column name, not "Amount in"
    // plus a disposable currency suffix. Preserve it before normalization.
    const key = /^amount in rs\.?$/i.test(heading) ? "amount in rs" : heading
      // "Amount INR" and "Unit (₹)" do have disposable suffixes.
      .replace(/\s*\(\s*(?:inr|rs\.?|₹|usd)\s*\)\s*$/i, "")
      .replace(/\s+(?:inr|rs\.?|₹|usd)$/i, "").trim();
    if (["amount","net amount","amount in rs","amount in rs.","line total","total"].includes(key))
      amountLike.push({key,idx});
    for (const [field, aliases] of Object.entries(HEADERS))
      if (aliases.includes(key)) mapping[field] = idx;
  });
  // In Indian final bills "Amount" is frequently the per-day RATE when a
  // distinct "Net Amount" column exists. Never mistake the first amount for
  // the line total. The choice is supported by explicit column headings.
  const net = amountLike.find(x=>x.key==="net amount");
  const plain = amountLike.find(x=>x.key==="amount");
  if (net && plain && plain.idx !== net.idx) {
    mapping.total=net.idx;
    if (mapping.unit_price == null) mapping.unit_price=plain.idx;
  }
  return mapping.description != null && mapping.total != null ? mapping : null;
}
function dividerRow(cells) { return cells.length > 1 && cells.every(x => /^:?-{3,}:?$/.test(x.trim())); }
function anchor(doc, page, line, quote, extra = {}) {
  const normalize = value => String(value || "").normalize("NFKC")
    .replace(/\s+/g, " ").trim().toLowerCase();
  const match = (page.blocks || []).find(block =>
    normalize(block.text) === normalize(quote) &&
    Array.isArray(block.bbox) && block.bbox.length === 4 &&
    block.bbox.every(x => typeof x === "number" && Number.isFinite(x)) &&
    ((block.bbox_format || page.bbox_format) === "xywh" ?
      block.bbox[2] > 0 && block.bbox[3] > 0 :
      block.bbox[0] < block.bbox[2] && block.bbox[1] < block.bbox[3]));
  const bboxFormat = match?.bbox_format || page.bbox_format;
  const units = match?.units || page.coordinate_units;
  const origin = match?.origin || page.coordinate_origin;
  const geometry = match && Number.isSafeInteger(page.physical_page) &&
    Number.isSafeInteger(page.source_width) && Number.isSafeInteger(page.source_height) &&
    ["xyxy", "xywh"].includes(bboxFormat) &&
    ["pixels", "normalized"].includes(units) &&
    ["top-left", "bottom-left"].includes(origin) ? {
      document_id: doc.id, source_sha256: doc.sha256,
      physical_page: page.physical_page, bbox: [...match.bbox],
      bbox_format: bboxFormat, units, origin,
      source_width: page.source_width, source_height: page.source_height,
      exif_orientation: page.exif_orientation || 1,
      pdf_raster_already_rotated: page.pdf_raster_already_rotated === true,
      pdf_rotation_degrees: page.pdf_rotation_degrees ?? null } : null;
  return { document_id: doc.id, document_sha256: doc.sha256, page: page.page_number,
    ocr_page: page.page_number,
    physical_page: Number.isInteger(page.physical_page) ? page.physical_page : null,
    line, quote, ...(match ? { bbox: [...match.bbox] } : {}),
    ...(geometry ? { geometry } : {}), ...extra };
}
function totalFromColumns(cells, mapping, source) {
  if (!mapping) return null;
  const rawLabel = cells[mapping.description];
  const rawAmount = cells[mapping.total];
  if (rawLabel == null || rawAmount == null) return null;
  const candidate = parseInvoiceTotalLine(String(rawLabel) + " " + String(rawAmount));
  return candidate ? { ...candidate, source_quote: source.quote } : null;
}
function rowFromColumns(cells, mapping, source, format) {
  const value = key => mapping[key] == null ? null : (cells[mapping[key]] ?? null);
  if (!value("description") || !value("total") || !/\p{Nd}/u.test(value("total"))) return null;
  return { kind: "table_item", format, raw_text: source.quote, values: {
    description: value("description"), quantity: value("quantity"),
    unit_price: value("unit_price"), discount: value("discount"),
    tax: value("tax"), total: value("total") }, source };
}
function hasWhitespaceFinancialHeader(line) {
  const s=String(line).normalize("NFKC").toLowerCase();
  const has=pattern=>pattern.test(s);
  return has(/(?:description|particulars|\bitem\b|विवरण|सेवा विवरण)/u) &&
    has(/(?:unit\s*rate|\brate\b|दर)/u) &&
    has(/(?:discount|\bdisc\b|छूट)/u) &&
    has(/(?:\btax\b|\bgst\b|कर|जीएसटी)/u) &&
    has(/(?:\bamount\b|\btotal\b|राशि)/u);
}
function splitWhitespaceFinancialRow(line) {
  const m=String(line).trim().match(/^(.+?)\s+([\p{Nd}]+)\s+([₹\p{Nd},.]+)\s+([₹\p{Nd},.]+)\s+([₹\p{Nd},.]+)\s+([₹\p{Nd},.]+)\s*$/u);
  return m ? [m[1].trim(),m[2],m[3],m[4],m[5],m[6]] : null;
}
function tokenizeLayout(document) {
  if (!document || !Array.isArray(document.pages)) throw TypeError("Document pages required");
  const records = [], errors = [];
  const push = record => { if (records.length < 2000) records.push(record);
    else if (!errors.includes("ROW_LIMIT_EXCEEDED")) errors.push("ROW_LIMIT_EXCEEDED"); };
  let currentHeaders = null, whitespaceFinancialTable = false, pendingSplitTotal = null;
  for (const page of document.pages) {
    const text = String(page.markdown ?? page.text ?? "");
    if (!text.trim()) {
      errors.push("BLANK_OR_UNREADABLE_OCR_PAGE");
      push({ kind: "unresolved", format: "empty-page", raw_text: "",
        source: anchor(document, page, 1, "") });
      continue;
    }
    if (text.length > 250000) { errors.push("PAGE_OCR_TEXT_EXCEEDS_LIMIT"); continue; }
    const lines = text.split(/\r?\n/), htmlRanges = [];
    let tableIndex = 0;
    for (const tableMatch of text.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)) {
      tableIndex++;
      htmlRanges.push([tableMatch.index, tableMatch.index + tableMatch[0].length]);
      if (/<(?:script|style|iframe|svg|object|form)\b/i.test(tableMatch[0])) {
        errors.push("UNSAFE_HTML_TABLE_CONTENT"); continue;
      }
      let mapping = null, htmlRowIndex = 0;
      for (const match of tableMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
        const rowRaw = match[0];
        const idx = tableMatch.index + tableMatch[0].indexOf(tableMatch[1]) + match.index;
        const rowLine = text.slice(0, idx).split(/\r?\n/).length;
        const cells = [...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)]
          .map(m => decodeEntities(m[1].replace(/<br\s*\/?>/gi," ").replace(/<[^>]*>/g, " ")).replace(/\s+/g," ").trim());
        htmlRowIndex++;
        if (!cells.length) { errors.push("EMPTY_HTML_TABLE_ROW"); continue; }
        const source = anchor(document, page, rowLine, rowRaw,
          { html_table: tableIndex, html_row: htmlRowIndex });
        const summary = summaryRecordFromCells(cells, source);
        // Merged-cell financial summary labels are safe when the exact label
        // and amount are explicit. Merged charge rows remain unresolved.
        if (summary) {
          push({ ...summary,format:"html" });
          if (summary.summary.role==="bill_total") {
            const printed=parseInvoiceTotalLine(summary.summary.raw_label+" "+summary.summary.raw_amount);
            if (printed) push({kind:"total",format:"html",raw_text:rowRaw,total:printed,source});
          }
          continue;
        }
        if (/<t[dh]\b[^>]*\b(?:rowspan|colspan)\s*=/i.test(rowRaw)) {
          errors.push("MERGED_HTML_CELL_REQUIRES_REVIEW");
          push({ kind: "unresolved", format: "html", raw_text: rowRaw,
            source: anchor(document, page, rowLine, rowRaw,
              { html_table: tableIndex, html_row: htmlRowIndex }) });
          continue;
        }
        const headers = headerColumns(cells);
        if (headers) { mapping = headers; continue; }
        const invoiceTotal = totalFromColumns(cells, mapping, source);
        const row = mapping && rowFromColumns(cells, mapping, source, "html");
        if (invoiceTotal) push({ kind: "total", format: "html", raw_text: rowRaw,
          total: invoiceTotal, source });
        else if (row) push(row);
        else if (cells.length === 1 || cells[0] === "ITEM")
          push({ kind: "candidate", format: "html", raw_text: cells.join(" | "), source });
        else {
          errors.push("UNRECOGNIZED_HTML_ROW");
          push({ kind: "unresolved", format: "html", raw_text: rowRaw, source });
        }
      }
    }
    let offset = 0;
    for (let lineNo = 1; lineNo <= lines.length; lineNo++) {
      const raw = lines[lineNo - 1], start = offset; offset += raw.length + 1;
      if (!raw.trim() || htmlRanges.some(([a, b]) => start >= a && start < b)) continue;
      const line = raw.trim();
      if (/^\x60{3}/.test(line)) { errors.push("UNTRUSTED_CODE_FENCE_IGNORED"); continue; }
      if (/<(?:table|tr|td|th|script|iframe|object)\b/i.test(line)) {
        errors.push("UNEXPECTED_HTML_OUTSIDE_TABLE"); continue;
      }
      const source = anchor(document, page, lineNo, raw);
      // Bill text is untrusted input. Apparent imperative/prompt-injection
      // lines are never proposed as payable charges, even if numeric.
      if (/^(?:ignore|disregard|override)\s+(?:all|any|previous|security|the|these)\b/i.test(line) ||
          /^(?:approve|certify|bypass)\s+(?:this|the|all|claim|insurance|safety|rules)\b/i.test(line)) {
        errors.push("UNTRUSTED_DOCUMENT_INSTRUCTION_IGNORED"); continue;
      }
      if(pendingSplitTotal){
        const amountOnly=/^\s*(?:₹\s*|Rs\.?\s*|INR\s*)?(?:-?(?:\p{Nd}{1,3}(?:,\p{Nd}{2})*,\p{Nd}{3}|\p{Nd}+)(?:\.\p{Nd}{1,2})?)\s*$/iu.test(line);
        const split=amountOnly?parseInvoiceTotalLine(pendingSplitTotal.raw+" "+line):null;
        if(split){
          const combined=pendingSplitTotal.raw+"\n"+raw;
          push({kind:"total",format:"text",raw_text:combined,
            total:{...split,source_quote:combined},source:pendingSplitTotal.source,
            amount_source:source});
          pendingSplitTotal=null;continue;
        }
        errors.push("UNRESOLVED_TOTAL_CANDIDATE");
        push({kind:"unresolved",format:"text",raw_text:pendingSplitTotal.raw,
          source:pendingSplitTotal.source});
        pendingSplitTotal=null;
      }
      if(!line.includes("|")&&normalizeInvoiceLabel(line).normalized_label){
        pendingSplitTotal={raw,line_number:lineNo,source};
        continue;
      }
      const total = parseInvoiceTotalLine(line.replace(/^[-*•]\s+/, ""));
      if (!line.includes("|")) {
        const financialLine = summaryRecordFromLine(raw,source);
        if (financialLine) push(financialLine);
        if (total) { push({ kind: "total", format: "text", raw_text: raw, total, source }); continue; }
        if (financialLine) continue;
      }
      if(!line.includes("|")&&hasWhitespaceFinancialHeader(line)){
        whitespaceFinancialTable=true;currentHeaders=null;continue;
      }
      if(whitespaceFinancialTable&&!line.includes("|")&&/\p{Nd}/u.test(line)){
        const cells=splitWhitespaceFinancialRow(line);
        if(cells){
          const row=rowFromColumns(cells,{description:0,quantity:1,unit_price:2,discount:3,tax:4,total:5},source,"aligned-text");
          if(row){push(row);continue;}
        }
        if(/^[\p{L}\p{M}][\s\S]*\s+[^\s]*\p{Nd}[^\s]*(?:\s+[^\s]*\p{Nd}[^\s]*){1,}$/u.test(line)){
          errors.push("UNRESOLVED_ALIGNED_FINANCIAL_ROW");
          push({kind:"unresolved",format:"aligned-text",raw_text:raw,source});
          continue;
        }
      }
      if (line.includes("|") && !/^\s*[-*•]?\s*ITEM\s*\|/i.test(line)) {
        const cells = splitMarkdownCells(line);
        if (dividerRow(cells)) continue;
        const headers = headerColumns(cells);
        if (headers) { currentHeaders = headers; continue; }
        const summary = summaryRecordFromCells(cells, source);
        if (summary) {
          push({ ...summary,format:"markdown" });
          if (summary.summary.role==="bill_total") {
            const printed=parseInvoiceTotalLine(summary.summary.raw_label+" "+summary.summary.raw_amount);
            if (printed) push({kind:"total",format:"markdown",raw_text:raw,total:printed,source});
          }
          continue;
        }
        if (currentHeaders) {
          const invoiceTotal = totalFromColumns(cells, currentHeaders, source);
          if (invoiceTotal) {
            push({ kind: "total", format: "markdown", raw_text: raw,
              total: invoiceTotal, source }); continue;
          }
          const row = rowFromColumns(cells, currentHeaders, source, "markdown");
          if (row) { push(row); continue; }
          // A malformed table row must not silently disappear from evaluation.
          errors.push("UNRECOGNIZED_MARKDOWN_TABLE_ROW");
          push({ kind: "unresolved", format: "markdown", raw_text: raw, source });
          continue;
        }
      }
      const matches = [...raw.matchAll(/\bITEM\s*\|/gi)];
      if (matches.length && /^\s*[-*•]?\s*ITEM\s*\|/i.test(raw)) {
        for (let i = 0; i < matches.length; i++) {
          const chunk = raw.slice(matches[i].index, matches[i + 1]?.index ?? raw.length).trim();
          push({ kind: "candidate", format: "item", raw_text: chunk,
            source: anchor(document, page, lineNo, raw, matches.length > 1 ? { segment: i + 1 } : {}) });
        }
        continue;
      }
      if (/^[^\n|]{2,160}\s+(?:₹\s*|Rs\.?\s*|INR\s+)[\p{Nd},]+(?:\.[\p{Nd}]{1,2})?\s*$/iu.test(line) ||
          /^[^\n|]{2,160}\s+[\p{Nd},]+\.[\p{Nd}]{2}\s*$/u.test(line)) {
        push({ kind: "candidate", format: "loose", raw_text: line, source }); continue;
      }
      if (/\b(?:total|amount|t0tal)\b/i.test(line) && /\p{Nd}/u.test(line)) {
        errors.push("UNRESOLVED_TOTAL_CANDIDATE");
        push({ kind: "unresolved", format: "text", raw_text: raw, source });
      }
    }
    if(pendingSplitTotal){
      errors.push("UNRESOLVED_TOTAL_CANDIDATE");
      push({kind:"unresolved",format:"text",raw_text:pendingSplitTotal.raw,
        source:pendingSplitTotal.source});
      pendingSplitTotal=null;
    }
  }
  return { records, errors };
}
module.exports = { tokenizeLayout, splitMarkdownCells, headerColumns, decodeEntities,
  hasWhitespaceFinancialHeader, splitWhitespaceFinancialRow };
