// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Benchmark-only parser: strict, evidenced Hindi/English GST table layout.
// Does not infer GST, amount payable, insurer coverage, or missing line totals.
const {rupeesToPaise}=require('./hyperbots');
function asciiDigits(value){return String(value).replace(/[०-९]/g,d=>String(d.codePointAt(0)-0x0966));}
function literalText(value){return String(value).replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/\s+/g,' ').trim();}
function parsePrintedAmount(value){
 const plain=asciiDigits(literalText(value)).replace(/\*\*/g,'').replace(/^₹\s*/, '').trim();
 const token=plain.replace(/\s+/g,'');
 const parts=token.match(/^([0-9][0-9,]*)(?:\.([0-9]{1,2}))?$/);
 if(!parts)throw Error('Unverifiable printed amount');
 const whole=parts[1];
 if(whole.includes(',')&&!/^\d{1,3}(?:,\d{2})*,\d{3}$/.test(whole)&&!/^\d{1,3}(?:,\d{3})+$/.test(whole))throw Error('Invalid monetary grouping');
 return rupeesToPaise(whole.replaceAll(',','')+(parts[2]!==undefined?'.'+parts[2]:''));
}
function parseHindiInvoiceOcr(input){
 const text=String(input||'');
 const rows=[],holds=[],evidence=[];
 for(const table of text.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
  const body=table[1],heads=[...body.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(m=>literalText(m[1]));
  if(heads.length!==8||!/विवरण|description/i.test(heads[1])||!/कर योग्य मूल्य|taxable value/i.test(heads[7]))continue;
  for(const item of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)){
   const cells=[...item[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>literalText(m[1]));
   if(!cells.length)continue;
   if(cells.length!==8){holds.push('incomplete_table_row');continue;}
   const description=cells[1];
   if(!description||!/^[0-9]+$/.test(asciiDigits(cells[0]).trim())){holds.push('row_index_or_description_unverifiable');continue;}
   try{
    const amount=parsePrintedAmount(cells[7]);
    rows.push({description,reported_total_paise:amount});
    evidence.push({kind:'table_cell',column_header:heads[7],ocr_cell_text:cells[7],source_row:cells[0]});
   }catch{holds.push('taxable_value_unverifiable');}
  }
 }
 let stated_total_paise=null,totalEvidence=null;
 // The taxable subtotal is a different source value from the GST-inclusive
 // grand total. Compare rather than coerce one into the other.
 const taxableMatches=[];
 for(const line of text.split(/\r?\n/)) {
  const clean=line.replace(/\*\*/g,'').trim();
  const m=clean.match(/^(?:Taxable\s+Value(?:\s*\/\s*कर\s+योग्य\s+मूल्य)?|कर\s+योग्य\s+मूल्य)\s*:\s*(.+?)\s*$/i);
  if(!m)continue;
  try{taxableMatches.push({value:parsePrintedAmount(m[1]),source:line});}
  catch{holds.push('printed_taxable_subtotal_unverifiable');}
 }
 let printed_taxable_subtotal_paise=null;
 if(taxableMatches.length && new Set(taxableMatches.map(x=>x.value)).size===1)
  printed_taxable_subtotal_paise=taxableMatches[0].value;
 else if(taxableMatches.length>1)holds.push('conflicting_printed_taxable_subtotals');
 let taxable_subtotal_consistency='NOT_COMPARABLE';
 if(printed_taxable_subtotal_paise!==null && !holds.includes('taxable_value_unverifiable') && rows.length) {
  const extractedSum=rows.reduce((n,r)=>n+BigInt(r.reported_total_paise),0n).toString();
  taxable_subtotal_consistency=extractedSum===printed_taxable_subtotal_paise?'CONSISTENT':'REVIEW_MISMATCH';
  if(taxable_subtotal_consistency==='REVIEW_MISMATCH') holds.push('taxable_subtotal_mismatch_requires_review');
 }
 const matches=[];
 for(const line of text.split(/\r?\n/)){
  const clean=line.replace(/\*\*/g,'').trim();
  const match=clean.match(/^(?:Grand\s+Total(?:\s*\/\s*कुल\s+देय\s+राशि)?|कुल\s+देय\s+राशि)\s*:\s*(.+?)\s*$/i);
  if(!match)continue;
  try{matches.push({value:parsePrintedAmount(match[1]),source:line});}
  catch{holds.push('printed_total_unverifiable');}
 }
 if(matches.length===1){stated_total_paise=matches[0].value;totalEvidence={kind:'printed_total',ocr_line:matches[0].source};}
 else if(matches.length>1){const distinct=new Set(matches.map(x=>x.value));if(distinct.size===1){stated_total_paise=matches[0].value;totalEvidence={kind:'duplicate_matching_total',ocr_lines:matches.map(x=>x.source)};}else holds.push('conflicting_printed_totals');}
 else holds.push('printed_total_missing');
 return {items:rows,stated_total_paise,printed_taxable_subtotal_paise,taxable_subtotal_consistency,holds,evidence,totalEvidence,review_required:true,source:'original_hosted_ocr_text'};
}
module.exports={asciiDigits,literalText,parsePrintedAmount,parseHindiInvoiceOcr};
