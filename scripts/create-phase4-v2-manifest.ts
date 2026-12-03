// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Fresh synthetic descriptions authored independently of SIE predictions.
// Each description is a terminology scenario, not policy truth or payer advice.
const crypto=require("node:crypto"),fs=require("node:fs");
const {assertUnlabeledManifest}=require("../src/prospective-expense-benchmark");
const cases=[
"Two-bed shared suite occupancy tariff on the hospital invoice",
"Per-diem semi-private accommodation provided to admitted patient",
"Hospital overnight room accommodation for the third night",
"Inpatient private cabin rent charged for three calendar dates",
"Critical-care unit bed usage for forty-eight hours",
"High-dependency intensive care occupancy charge",
"ICCU monitor-bed tariff charged to admitted patient",
"Per-night critical care unit facility fee",
"Nurse round visits to patient at bedside during inpatient ward stay",
"Registered nursing monitoring charge for hospital patient",
"Day-shift nurse supervision billed during inpatient treatment",
"General ward nursing assistance for intravenous observation",
"Visiting physician inpatient consultation visit fee",
"Consultant specialist opinion billed during hospital stay",
"Outpatient doctor's examination and consultation charge",
"Senior physician visit recorded on inpatient account",
"On-duty resident doctor routine ward visit fee",
"Resident duty medical officer bedside assessment charge",
"RMO check-up visit during the night shift",
"Resident medical officer rounds billed separately",
"Appendectomy surgery procedure fee on operating bill",
"Orthopaedic operative procedure charge",
"Surgeon professional fee for surgical intervention",
"Endoscopic surgical intervention procedure tariff",
"Surgical theatre hourly facility usage bill",
"Hospital operating-room occupancy charge for procedure",
"OT complex use for elective operation",
"Operating suite rental charge for a laparoscopic surgery",
"Anaesthesiology professional charge for procedure",
"Regional spinal anaesthesia service provided in theatre",
"General anesthesia administration during surgery",
"Anaesthetist supervision charge billed by the hospital",
"Serum electrolyte panel processed in hospital lab",
"Abdominal sonography imaging investigation billed",
"Blood chemistry analysis performed by diagnostic laboratory",
"Computed tomography imaging procedure charge",
"Inpatient antibiotic tablets supplied by hospital dispensary",
"Insulin vials dispensed from hospital pharmacy counter",
"Pain-relief drug dosage supplied to admitted patient",
"Intravenous prescribed pharmaceutical medicine billed per unit",
"Sterile single-use surgical caps and gowns consumed in theatre",
"Disposable wound bandages and sterile cotton supplies",
"Single-use IV cannula and tubing material supply",
"Syringe needles and gauze pads issued during treatment",
"Infusion-pump medical equipment rental during inpatient care",
"Bedside patient monitor machine rental per day",
"Pulse-oximeter equipment supplied for clinical monitoring",
"Temporary electrocardiography machine usage hire",
"Orthopaedic fixation plate implanted during bone surgery",
"Internal heart valve prosthesis inserted in operation",
"Surgical hernia mesh fitted inside patient",
"Implantable intraocular lens placed during cataract procedure",
"Emergency vehicle transport from residence to hospital",
"Patient transport by ambulance between two hospitals",
"Advanced life-support ambulance trip fee",
"Hospital ambulance pick-up and drop-off charge",
"Hospital patient registration counter processing fee",
"Inpatient file-opening administrative charge",
"Front desk admission paperwork processing fee",
"Hospital records and registration form fee",
"Visitor overnight sleeping cot supplied for patient's brother",
"Meal token issued to accompanying family companion",
"Guest bedside attendant lodging charge during admission",
"Relative's overnight bed rental on hospital account",
"Therapeutic patient meal tray during ward stay",
"Special liquid diet served to admitted patient",
"Hospital inpatient meal plan service charge",
"Daily patient food and ward diet allowance",
"Blood work conducted three days prior to inpatient admission",
"Outpatient consultation two weeks before eventual hospitalization",
"Prescribed scan carried out prior to hospital admission",
"Diagnostic panel billed during pre-admission evaluation",
"Pharmacy refill obtained seven days following patient discharge",
"Medical review appointment after leaving inpatient hospital",
"Follow-up diagnostic blood test after discharge from hospital",
"Rehabilitation check-up during post-discharge recuperation",
"Oxygen flowmeter treatment supplied during inpatient stay",
"Mechanical ventilator assisted breathing support charge",
"Medical oxygen cylinder consumption billed by hospital",
"Respiratory ventilation support procedure during critical illness",
"Whole-blood transfusion administered during surgery",
"Packed blood components processing charge at hospital blood bank",
"Transfusion compatibility testing and blood crossmatch fee",
"Red cell transfusion procedure charge during inpatient stay",
];
if(cases.length!==84)throw Error("Exactly 84 fresh synthetic invoice phrases required");
const normalized=new Set(cases.map(x=>x.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()));
if(normalized.size!==cases.length)throw Error("Repeated synthetic phrase in candidate set");
// Deterministic shuffle prevents adjacent category-group cues in judge batches.
const ordered=cases.map(query=>({
  query,sort:crypto.createHash("sha256").update(query).digest("hex"),
})).sort((a,b)=>a.sort.localeCompare(b.sort));
const manifest={schema_version:"1.0",synthetic_only:true,purpose:"prospective_expense_terminology",
  split:"new_blind",cases:ordered.map((row,i)=>({id:"phase4-v2-"+String(i+1).padStart(3,"0"),query:row.query}))};
assertUnlabeledManifest(manifest);
const [target,priorFile]=process.argv.slice(2);
if(!target||process.argv.length>4)throw Error("Usage: create-phase4-v2-manifest <new-manifest> [previous-exposed-manifest]");
if(priorFile){
  const prior=JSON.parse(fs.readFileSync(priorFile));
  const old=new Set(prior.cases.map(x=>x.query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()));
  if(manifest.cases.some(x=>old.has(x.query.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim())))
    throw Error("New examples overlap prior exposed benchmark by normalized exact text");
}
fs.writeFileSync(target,JSON.stringify(manifest,null,2)+"\n",{flag:"wx",mode:0o600});
console.log("FRESH_SYNTHETIC_84_MANIFEST_WRITTEN",manifest.cases.length,
  "no human representativeness claim");
