// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/**
 * Deterministic INR financial consistency checks on *unverified OCR text*.
 * No inferred missing tax/discount/payment, no auto-acceptance of claims.
 * Accept a strict paise converter dependency to avoid verification cycles.
 */
function sourceKey(source) {
  return [source?.document_sha256,source?.page,source?.line,
    source?.html_table||"",source?.html_row||"",source?.segment||""].join(":");
}
function reconcileSIEHospitalLayout(records, exactPaise) {
  if (!Array.isArray(records) || typeof exactPaise!=="function")
    throw new TypeError("OCR_LAYOUT_AND_MONEY_CONVERTER_REQUIRED");
  const financial_summaries=[],sections=[],errors=[];
  const summaryMap=new Map();
  let group=[],groupIncomplete=false;
  let currentSectionPage=null;
  let observedChargeSum=0n,observedChargeRows=0,invalidChargeRows=0,unresolvedTableRows=0;
  const parse = (raw,allowNegative=false) => {
    try { return exactPaise(raw,{allowNegative}); }
    catch { return null; }
  };
  const flushSection = summary => {
    const valid=group.length>0 && !groupIncomplete;
    const observed=valid?group.reduce((sum,x)=>sum+BigInt(x.reported_total_paise),0n):null;
    const stated=summary?.amount_paise==null?null:BigInt(summary.amount_paise);
    const difference=observed!=null && stated!=null?stated-observed:null;
    sections.push({
      label:summary.label,raw_label:summary.raw_label,
      stated_amount_paise:summary.amount_paise,
      observed_rows:group.length,
      observed_row_sum_paise:observed?.toString()??null,
      difference_paise:difference?.toString()??null,
      comparison_status:observed==null||stated==null?
        "INSUFFICIENT_INFORMATION_REVIEW_REQUIRED":
        difference===0n?"OBSERVED_SECTION_SUM_MATCH_SOURCE_UNVERIFIED":
          "SECTION_TOTAL_MISMATCH_REVIEW_REQUIRED",
      source:summary.source,human_confirmation_required:true
    });
    group=[];groupIncomplete=false;currentSectionPage=null;
  };
  for(const record of records) {
    // Cross-page grouped rows only if they are explicitly continued; never
    // assert that a cropped page contains all rows of a full patient invoice.
    if(record?.kind==="table_item") {
      const amount=parse(record.values?.total);
      if(currentSectionPage!==null && record.source?.page!==currentSectionPage)
        groupIncomplete=true;
      currentSectionPage=record.source?.page||null;
      if(amount==null){groupIncomplete=true;invalidChargeRows++;}
      else {
        group.push({reported_total_paise:amount,source_key:sourceKey(record.source)});
        observedChargeSum+=BigInt(amount);observedChargeRows++;
      }
    } else if(record?.kind==="unresolved") {
      if(["html","markdown"].includes(record.format))unresolvedTableRows++;
      if(group.length)groupIncomplete=true;
    } else if(record?.kind==="summary") {
      const raw=record.summary;
      const decoded=parse(raw.raw_amount,true);
      const entry={
        code:raw.code,role:raw.role,label:raw.label,raw_label:raw.raw_label,
        raw_amount:raw.raw_amount,amount_paise:decoded,
        source:record.source,verification_status:
          decoded===null?"INVALID_SOURCE_AMOUNT_REVIEW_REQUIRED":
            "OCR_SOURCE_REVIEW_REQUIRED",
        human_confirmed:false
      };
      financial_summaries.push(entry);
      if(decoded===null)errors.push("INVALID_EXPLICIT_FINANCIAL_AMOUNT");
      if(entry.role==="section") {
        flushSection(entry);
      } else {
        const prior=summaryMap.get(entry.code)||[];
        prior.push(entry);
        summaryMap.set(entry.code,prior);
      }
    }
  }
  // Do not invent a trailing section subtotal for records not followed by
  // an explicit printed subtotal. They remain unverified candidate lines.
  const trailing_unassigned_charge_rows=group.length;
  const code = key => {
    const matches=summaryMap.get(key)||[];
    if(!matches.length)return null;
    const values=new Set(matches.map(x=>x.amount_paise));
    if(values.size!==1||matches.some(x=>x.amount_paise===null)){
      errors.push("CONFLICTING_OR_INVALID_"+key);
      return null;
    }
    return matches[0].amount_paise;
  };
  const subtotal=code("CHARGE_SUBTOTAL");
  const deposit=code("DEPOSIT_AMOUNT");
  const discount=code("DISCOUNT");
  const due=code("BALANCE_DUE");
  const paid=code("TOTAL_PAID_AMOUNT");
  let settlement_status="INSUFFICIENT_INFORMATION_REVIEW_REQUIRED";
  let calculated_balance_paise=null,difference_paise=null;
  if([subtotal,deposit,discount,due].every(x=>x!==null)){
    const expected=BigInt(subtotal)-BigInt(deposit)-BigInt(discount);
    calculated_balance_paise=expected.toString();
    difference_paise=(BigInt(due)-expected).toString();
    settlement_status=difference_paise==="0"?
      "PRINTED_SETTLEMENT_ARITHMETICALLY_CONSISTENT_SOURCE_UNVERIFIED":
      "PRINTED_SETTLEMENT_MISMATCH_REVIEW_REQUIRED";
  }
  if(paid!==null&&deposit!==null&&paid!==deposit)
    errors.push("PAID_AND_DEPOSIT_AMOUNT_DIFFER_SOURCE_REVIEW_REQUIRED");
  const chargeDifference=subtotal!==null && observedChargeRows>0 &&
    !invalidChargeRows && !unresolvedTableRows?
    BigInt(subtotal)-observedChargeSum:null;
  const chargeStatus=chargeDifference===null?
    "INSUFFICIENT_OR_INCOMPLETE_CHARGE_LINES_REVIEW_REQUIRED":
    chargeDifference===0n?"OBSERVED_CHARGES_MATCH_PRINTED_SUBTOTAL_SOURCE_UNVERIFIED":
      "OBSERVED_CHARGES_DIFFER_FROM_SUBTOTAL_REVIEW_REQUIRED";
  return {
    schema_version:"1.0",
    provenance:"UNVERIFIED_SUPERLINKED_SIE_OCR_SOURCE_TEXT",
    currency:"INR",human_confirmation_required:true,
    financial_summaries,section_subtotals:sections,
    trailing_unassigned_charge_rows,
    charge_reconciliation:{
      status:chargeStatus,
      observed_item_count:observedChargeRows,
      invalid_amount_row_count:invalidChargeRows,
      unresolved_table_row_count:unresolvedTableRows,
      sum_of_recognized_charge_rows_paise:observedChargeRows?observedChargeSum.toString():null,
      printed_charge_subtotal_paise:subtotal,
      difference_paise:chargeDifference?.toString()??null,
      source_verified:false,complete_original_document_verified:false
    },
    settlement_reconciliation:{
      status:settlement_status,
      source_subtotal_paise:subtotal,source_advance_paise:deposit,
      source_discount_paise:discount,source_balance_due_paise:due,
      calculated_balance_paise,difference_paise,
      check:"subtotal_minus_deposit_minus_discount_equals_balance_if_all_four_explicitly_printed",
      missing_fields:[["CHARGE_SUBTOTAL",subtotal],["DEPOSIT_AMOUNT",deposit],
        ["DISCOUNT",discount],["BALANCE_DUE",due]].filter(([,v])=>v===null).map(([k])=>k),
      source_verified:false,human_confirmed:false
    },
    errors,review_status:"SOURCE_AND_CLAIMANT_REVIEW_REQUIRED"
  };
}
module.exports={reconcileSIEHospitalLayout,sourceKey};
