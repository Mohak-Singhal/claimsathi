// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Diagnostic only, NEVER a substitute for the strict benchmark field scorer.
// Row-index comparisons can suggest recognition errors; they cannot prove
// layout association from plain OCR text alone.
const {sha256}=require('./benchmark');
const {parseHindiInvoiceOcr}=require('./hindi-invoice-parser');
function summarizeEvidence(doc, prediction, ocrText) {
  if (!doc || !prediction || prediction.status !== 'MEASURED' ||
      !Array.isArray(doc.reference?.items) || typeof ocrText !== 'string')
    throw Error('Measured document, labelled rows, and original OCR are required');
  const parsed=parseHindiInvoiceOcr(ocrText);
  const expected=doc.reference.items, actual=parsed.items;
  const sameCount=expected.length===actual.length;
  const diagnostic={
    id:doc.id,split:doc.split,source_sha256:doc.sha256,
    original_ocr_sha256:sha256(Buffer.from(ocrText)),
    expected_rows:expected.length,extracted_rows:actual.length,
    source_table_row_count_equal:sameCount,
    alignment_assumption:sameCount?'ROW_POSITION_ONLY_NOT_VERIFIED_TABLE_ASSOCIATION':'UNALIGNED_ROW_COUNT',
    possible_recognition_mismatches:0,possible_monetary_recognition_mismatches:0,
    exact_description_and_amount_rows:0,unattributed_missing_rows:0,
    parser_holds:parsed.holds,
    taxable_subtotal_consistency:parsed.taxable_subtotal_consistency,
    printed_taxable_subtotal_present:parsed.printed_taxable_subtotal_paise!==null,
    printed_grand_total_exact:parsed.stated_total_paise===doc.reference.stated_total_paise,
    printed_total_status:parsed.stated_total_paise===null?'MISSING_OR_UNVERIFIABLE':parsed.stated_total_paise===doc.reference.stated_total_paise?'EXACT':'MISMATCH_REQUIRES_SOURCE_REVIEW',
  };
  if(!sameCount){diagnostic.unattributed_missing_rows=Math.max(0,expected.length-actual.length);return diagnostic;}
  for(let i=0;i<expected.length;i++) {
    const textExact=expected[i].description===actual[i].description;
    const amountExact=expected[i].reported_total_paise===actual[i].reported_total_paise;
    if(textExact&&amountExact) diagnostic.exact_description_and_amount_rows++;
    if(!textExact) diagnostic.possible_recognition_mismatches++;
    if(!amountExact) diagnostic.possible_monetary_recognition_mismatches++;
  }
  return diagnostic;
}
module.exports={summarizeEvidence};
