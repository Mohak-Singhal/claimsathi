"use strict";
// Conservative, deterministic PII screen. NOT a guarantee that free-form clinical
// text is anonymized. New cross-provider flows send enum codes, not document text.
const rules: ReadonlyArray<readonly [string,RegExp]> = [
 ["email",/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi],
 ["aadhaar",/\b(?:\d[ -]?){11}\d\b/g],
 ["pan",/\b[A-Z]{5}[0-9]{4}[A-Z]\b/gi],
 ["phone",/(?<!\d)(?:\+91[\s-]?)?[6-9]\d{9}(?!\d)/g],
 ["patient_field",/\b(?:patient\s*name|insured\s*name|patient\s*id|policy\s*(?:number|no\.?|id)|claim\s*(?:number|no\.?|id)|uhid|mrn)\s*[:=\-]\s*[^\n,;]{2,100}/gi],
 ["date_of_birth",/\b(?:dob|date\s*of\s*birth)\s*[:=\-]\s*[^\n,;]{2,40}/gi],
 ["bank_identifier",/\b(?:ifsc|account\s*(?:no\.?|number)|upi\s*id)\s*[:=\-]\s*[^\n,;]{2,100}/gi]
];
function scanPII(source: unknown){
 const text=String(source??"");if(text.length>30000)throw Error("PRIVACY_INPUT_TOO_LONG");
 const spans: Array<{start:number;end:number;label:string}> = [];
 for(const [label,expr] of rules){
  const regex=new RegExp(expr.source,expr.flags);
  for(const match of text.matchAll(regex)){spans.push({start:match.index,end:match.index+match[0].length,label});if(spans.length>1000)throw Error("PRIVACY_TOO_MANY_SPANS");}
 }
 spans.sort((a,b)=>a.start-b.start||b.end-a.end);
 const merged: Array<{start:number;end:number;label:string}> = [];
 for(const span of spans){
  const previous=merged.at(-1);
  if(previous&&span.start<previous.end){previous.end=Math.max(previous.end,span.end);continue;}
  merged.push({...span});
 }
 let at=0,out="";
 for(const span of merged){out+=text.slice(at,span.start)+"[REDACTED_"+span.label.toUpperCase()+"]";at=span.end;}
 out+=text.slice(at);
 return {text:out,detected:merged.length>0,span_count:merged.length,
  categories:[...new Set(merged.map(x=>x.label))],original_preserved:true,
  warning:"Rules cannot reliably detect names, clinical details or every identifier; external processing requires separate authorization."};
}
function safeDecisionPayload(checks: unknown){
 if(!Array.isArray(checks)||checks.length>24)throw Error("READINESS_CHECKLIST_INVALID");
 const permitted=new Set(["bill_missing","bill_ocr_pending","bill_review_pending","bill_discrepancy","bill_visual_warning",
 "expense_disagreement","policy_schedule_missing","policy_wording_missing","discharge_summary_missing_conditional",
 "source_integrity_unverified","financial_rule_review_pending","expert_review_pending","no_blockers_detected"]);
 const codes = checks.map((x: unknown) => typeof x === "string" ? x :
   (x && typeof x === "object" && "code" in x ? x.code : undefined));
 if(codes.some(c=>typeof c!=="string" || !permitted.has(c)))throw Error("READINESS_CODES_NOT_ALLOWLISTED");
 const result={protocol:"CLAIMSATHI_READINESS_ENUMS_ONLY_V1",codes:[...new Set(codes)].sort()};
 if(scanPII(JSON.stringify(result)).detected)throw Error("READINESS_PII_PAYLOAD_BLOCKED");
 return result;
}
module.exports={scanPII,safeDecisionPayload};
