// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/**
 * Recognize only exact, explicit printed Indian hospital-billing summaries.
 * Never infer a financial amount, section, patient identifier, or OCR correction.
 * This module is independent of providers: SIE returns untrusted Markdown/HTML.
 */
const SUMMARY_LABELS = Object.freeze([
  [/^total (?:room rent services|icu services|professional fee|room services|icu charges|operation theatre services|pharmacy|investigations|laboratory|consultations|procedure charges|ward services)$/i,
    "section","SECTION_TOTAL"],
  [/^(?:sub ?total|gross amount|billed amount|total charges|total of all charges|total bill charges)$/i,
    "charges","CHARGE_SUBTOTAL"],
  [/^(?:grand total|total amount|bill total|net amount|final bill amount)$/i,
    "bill_total","BILL_TOTAL"],
  [/^(?:deposit amt|deposit amount|advance amount|advance paid|deposit received|collected amount|payment received)$/i,
    "payment","DEPOSIT_AMOUNT"],
  [/^(?:total paid amount|amount paid|paid amount)$/i,"payment","TOTAL_PAID_AMOUNT"],
  [/^(?:discount amt|discount amount|discount)$/i,"discount","DISCOUNT"],
  [/^(?:tax|gst|total tax)$/i,"tax","TAX"],
  [/^(?:has to pay|amount before discount)$/i,"interim_due","PRE_DISCOUNT_DUE"],
  [/^(?:payable amount|net payable|balance due|balance|remaining amount|outstanding amount)$/i,
    "balance","BALANCE_DUE"],
  [/^(?:round amount|round off|rounding)$/i,"rounding","ROUNDING_ADJUSTMENT"]
]);

function cleanLabel(input) {
  return String(input || "").normalize("NFKC").replace(/<[^>]*>/g, " ")
    .replace(/[*_]/g, "").replace(/[():]/g, " ").replace(/[-–]\s*$/g, "")
    .replace(/\s+/g, " ").trim();
}
function classifySummaryLabel(value) {
  const label = cleanLabel(value);
  const match = SUMMARY_LABELS.find(([expression]) => expression.test(label));
  return match ? {raw_label:String(value),label,role:match[1],code:match[2]} : null;
}
function moneyCell(input) {
  const raw = String(input ?? "").trim().replace(/\u00a0/g," ");
  // Remove printed currency indicator only. No OCR typo repair and no
  // scientific notation, slash dates, or arithmetic operators accepted.
  const bare = raw.replace(/^(?:₹|Rs\.?|INR)\s*/i,"").trim();
  return /^-?(?:\d{1,3}(?:,\d{2})*,\d{3}|\d+)(?:\.\d{1,2})?$/.test(bare) ? bare : null;
}
function summaryRecordFromCells(cells,source) {
  if(!Array.isArray(cells)||cells.length<2||cells.length>32)return null;
  const labels=cells.map((value,index)=>({index,found:classifySummaryLabel(value)}))
    .filter(x=>x.found);
  if(labels.length!==1)return null;
  const labelled=labels[0];
  // The printed amount must be the last nonempty cell after its label.
  const right=cells.map((cell,i)=>({i,text:String(cell).trim()}))
    .filter(x=>x.i>labelled.index && x.text);
  if(right.length!==1)return null;
  const amount=moneyCell(right[0].text);
  return amount==null?null:{kind:"summary",format:"table",
    summary:{...labelled.found,raw_amount:amount},
    raw_text:source.quote,source};
}
function summaryRecordFromLine(input,source) {
  const text=String(input||"").trim().replace(/^[-*•]\s+/,"");
  const match=text.match(/^(.{2,85}?)\s*(?:[:=]\s*|\s+)((?:₹|Rs\.?|INR)?\s*-?(?:[\d,]+)(?:\.\d{1,2})?)\s*$/i);
  if(!match)return null;
  const label=classifySummaryLabel(match[1]);
  const amount=moneyCell(match[2]);
  if(!label||amount==null)return null;
  return {kind:"summary",format:"text",summary:{...label,raw_amount:amount},
    raw_text:source.quote,source};
}
module.exports={classifySummaryLabel,moneyCell,summaryRecordFromCells,summaryRecordFromLine};
