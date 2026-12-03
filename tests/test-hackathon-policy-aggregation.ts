// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {evaluateFictionalPolicy}=require("../src/fictional-policy-demo");
const root=PROJECT_ROOT;
const original=JSON.parse(fs.readFileSync(path.join(root,"data/hackathon-fictional/sie-case2-policy.json"),"utf8"));
function assess(policy,rows){
 const items=rows.map(([description,amount],i)=>({
  line_id:"R"+(i+1),description,quantity:1,
  unit_amount_rupees:amount,amount_rupees:amount,
  source_quantity_verified:false
 }));
 const sum=rows.reduce((s,row)=>s+BigInt(row[1].replace(".","")),0n);
 const invoice={synthetic_only:true,policy_id:policy.policy_id,
  invoice_id:"FS-INV-2026-GROUPTEST",date:null,items,
  bill_total_rupees:(sum/100n).toString()+"."+(sum%100n).toString().padStart(2,"0")};
 return evaluateFictionalPolicy({policy,invoice,
  policySource:{reference:"group-policy.json",sha256:"1".repeat(64)},
  invoiceSource:{reference:"group-invoice.json",sha256:"2".repeat(64)}});
}
const grouped=()=>{
 const p=structuredClone(original);
 const c=p.clauses.find(x=>x.category==="medical_practitioner_fees");
 c.grouping_mode="source_order";
 c.evidence_text="Entirely fictional plan: the consultant cap is shared across all bill rows, assigned by source order; never reset for an additional row.";
 return p;
};
test("without explicit aggregation policy, repeated consultant items still hold",()=>{
 const a=assess(original,[["CONS FEE","3000.00"],["CONS FEE","2000.00"]]);
 assert.equal(a.status,"CLARIFICATION_REQUIRED");
 assert.equal(a.reason,"UNMATCHED_BILL_LINES");
 assert.equal(a.illustrative_after_policy_paise,null);
});
test("explicit fictional category aggregation consumes one cap across both rows",()=>{
 const a=assess(grouped(),[["CONS FEE","3000.00"],["CONS FEE","2000.00"]]);
 assert.equal(a.status,"FICTIONAL_RULES_APPLIED_HUMAN_REVIEW_REQUIRED");
 assert.deepEqual(a.rows.map(x=>x.illustrative_line_allowed_paise),
  ["140000","0"]);
 assert.equal(a.after_line_caps_and_exclusions_paise,"140000");
 assert.equal(a.deductible_paise,"100000");
 assert.equal(a.illustrative_copay_paise,"4000");
 assert.equal(a.illustrative_after_policy_paise,"36000");
 assert.deepEqual(a.rows.map(x=>x.selected_fictional_clause.grouping_mode),
  ["source_order","source_order"]);
 assert.equal(a.insurer_approved_payable_paise,null);
});
test("aggregation handles paise boundaries without fractional-rupee drift",()=>{
 const a=assess(grouped(),[["CONS FEE","1000.01"],["CONS FEE","599.99"]]);
 assert.deepEqual(a.rows.map(x=>x.illustrative_line_allowed_paise),
  ["100001","39999"]);
 assert.equal(a.after_line_caps_and_exclusions_paise,"140000");
 assert.equal(a.illustrative_after_policy_paise,"36000");
});
test("unknown grouping modes and non-cap rules are prohibited",()=>{
 const p=grouped();
 p.clauses[0].grouping_mode="round_robin";
 assert.throws(()=>assess(p,[["CONS FEE","500.00"]]),/FICTIONAL_CLAUSE_INVALID/);
 const q=grouped();q.clauses.find(x=>x.category==="medical_practitioner_fees").rule="allow";
 assert.throws(()=>assess(q,[["CONS FEE","500.00"]]),/FICTIONAL_CLAUSE_INVALID/);
});
test("grouping does not bypass duplicate line IDs or mismatched totals",()=>{
 const a=grouped();
 const items=[{line_id:"R1",description:"CONS FEE",quantity:1,
  amount_rupees:"1000.00",unit_amount_rupees:"1000.00"},
  {line_id:"R1",description:"CONS FEE",quantity:1,
  amount_rupees:"1000.00",unit_amount_rupees:"1000.00"}];
 assert.throws(()=>evaluateFictionalPolicy({
  policy:a,invoice:{synthetic_only:true,policy_id:a.policy_id,
   invoice_id:"FS-INV-2026-GROUPTEST",date:null,items,
   bill_total_rupees:"2000.00"},
  policySource:{reference:"p.json",sha256:"1".repeat(64)},
  invoiceSource:{reference:"i.json",sha256:"2".repeat(64)}
 }),/FICTIONAL_LINE_INVALID/);
});
