// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Strict image-OCR-to-review extraction for *fictional* generated PNGs.
 * Takes only Vision OCR output; the caller's gold labels never reach parsing.
 * Every resulting case, including fully extracted ones, requires human review.
 */
const crypto=require("node:crypto");
const {paise}=require("./financial-ledger");
const SHA=b=>crypto.createHash("sha256").update(b).digest("hex");
const decimal=/^(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}$/;
const id=/^FS\/[DH]\/26-\d{3}$/;
const LABEL=/^[A-Z][A-Z0-9 /&().+-]{2,70}$/;
function money(str){
 if(!decimal.test(str||""))throw Error("IMAGE_OCR_AMBIGUOUS_AMOUNT");
 const v=str.replaceAll(",","");
 const n=paise(v);
 if(n<0n||n>100000000000n)throw Error("IMAGE_OCR_AMOUNT_RANGE");
 return {value:v,paise:n};
}
function parseText(raw){
 if(typeof raw!=="string"||raw.length>16000||raw.length<55)
  throw Error("IMAGE_OCR_TEXT_OUT_OF_RANGE");
 const lines=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 const heading=lines.some(x=>/^FICTIONAL HOSPITAL BILL$/i.test(x));
 const synthetic=lines.some(x=>/SYNTHETIC TEST ONLY\s*-\s*NO PATIENT DATA/i.test(x));
 if(!heading||!synthetic)throw Error("IMAGE_OCR_SYNTHETIC_MARKER_MISSING");
 const refs=lines.filter(x=>/^Bill ref\b/i.test(x));
 if(refs.length!==1)throw Error("IMAGE_OCR_REFERENCE_MISSING_OR_DUPLICATE");
 const match=/^Bill ref\s+(FS\/[DH]\/26-\d{3})$/i.exec(refs[0]);
 if(!match||!id.test(match[1].toUpperCase()))
  throw Error("IMAGE_OCR_REFERENCE_INVALID");
 const items=[],unparsedMoney=[];
 let total=null,seenTotal=false;
 for(const line of lines){
  if(/^TOTAL\b/i.test(line)){
   if(seenTotal)throw Error("IMAGE_OCR_MULTIPLE_TOTALS");
   seenTotal=true;
   const m=/^TOTAL\s+([\d,.]+)$/i.exec(line);
   if(!m)throw Error("IMAGE_OCR_TOTAL_UNREADABLE");
   total=money(m[1]);continue;
  }
  const pair=/^([A-Z][A-Z0-9 /&().+-]{2,70}?)\s+([\d,.]+)$/i.exec(line);
  if(pair && LABEL.test(pair[1].toUpperCase()) && decimal.test(pair[2])){
   if(seenTotal)throw Error("IMAGE_OCR_TRAILING_FINANCIAL_ROW");
   if(items.length>=35)throw Error("IMAGE_OCR_TOO_MANY_ROWS");
   const amount=money(pair[2]);
   items.push({description:pair[1].toUpperCase().replace(/\s+/g," "),
     amount_rupees:amount.value,amount_paise:amount.paise.toString(),
     evidence_line:line,quantity_verified:false});
  }else if(/\d[\d,.]*\.\d{2}/.test(line)){
   // Any unparsed monetary token could represent a missing/changed line.
   unparsedMoney.push(line);
  }
 }
 if(unparsedMoney.length)throw Error("IMAGE_OCR_UNACCOUNTED_MONEY");
 if(!total)throw Error("IMAGE_OCR_TOTAL_REQUIRED");
 if(items.length<3)throw Error("IMAGE_OCR_TOO_FEW_ROWS");
 const sum=items.reduce((s,item)=>s+BigInt(item.amount_paise),0n);
 if(sum!==total.paise)throw Error("IMAGE_OCR_TOTAL_MISMATCH");
 return {
  schema:"claimsathi-fictional-image-ocr-structured-v1",
  synthetic_only:true,
  invoice_reference:match[1].toUpperCase(),
  items,total_rupees:total.value,total_paise:total.paise.toString(),
  row_count:items.length,
  status:"LOCAL_IMAGE_OCR_STRUCTURED_REVIEW_REQUIRED",
  trust_level:"UNVERIFIED_MACHINE_OCR_FROM_RENDERED_FICTIONAL_IMAGE",
  human_source_visual_confirmation_required:true,
  ready_for_insurer_submission:false,
  local_export_approved:false,
  insurer_payable_paise:null,
  new_sie_calls:0,
  outgoing_claimant_message:null,
  outgoing_insurer_message:null
 };
}
function scoreAgainstReference(parsed,expected){
 const matched=new Set();
 let pairMatches=0,descriptionMatches=0;
 if(parsed){
  for(const e of expected.items){
   const key=e.description+"|"+e.amount_rupees;
   const i=parsed.items.findIndex((p,j)=>!matched.has(j) &&
    p.description+"|"+p.amount_rupees===key);
   if(i>=0){matched.add(i);pairMatches++;}
   if(parsed.items.some(p=>p.description===e.description))descriptionMatches++;
  }
 }
 const refCorrect=parsed?.invoice_reference===expected.invoice_reference;
 const totalCorrect=parsed?.total_rupees===expected.total_rupees;
 const exact=!!parsed&&refCorrect&&totalCorrect&&
  pairMatches===expected.items.length&&parsed.items.length===expected.items.length;
 return {
  field_invoice_reference_exact:refCorrect,
  field_total_exact:totalCorrect,
  line_descriptions_recognized:descriptionMatches,
  line_description_amount_pairs_exact:pairMatches,
  expected_line_count:expected.items.length,
  observed_line_count:parsed?.items.length??0,
  all_image_fields_exact:exact,
  structured_but_not_exact:!!parsed&&!exact
 };
}
module.exports={parseText,scoreAgainstReference,SHA};
