// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const {execFileSync}=require("node:child_process");
const {generateAssignments,assembleAnnotations}=require("../src/reviewer-assignments");
const {freezeManifest,verifyFreeze}=require("../src/prospective-expense-benchmark");
const manifest=()=>({schema_version:"1.0",synthetic_only:true,
  purpose:"prospective_expense_terminology",split:"new_blind",
  cases:Array.from({length:42},(_,i)=>({id:"secure-case-"+String(i+1).padStart(3,"0"),
    query:"Distinct synthetic invoice review phrase number "+String(i+1).padStart(3,"0")}))});
const roster={schema_version:"1.0",reviewers:["reviewer-opaque-01","reviewer-opaque-02","reviewer-opaque-03","reviewer-opaque-04"]};
function fill(packet){
  return {...packet,items:packet.items.map(i=>({...i,category:"diagnostics",
    note:"Evidence grounded synthetic expense taxonomy review note.",
    independently_reviewed:true}))};
}
test("CLI seals adjudication, issues just disputes and produces frozen label commitment",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-4d-offline-"));
  try{
    const m=manifest();const mf=path.join(dir,"manifest.json"),rf=path.join(dir,"roster.json");
    fs.writeFileSync(mf,JSON.stringify(m));fs.writeFileSync(rf,JSON.stringify(roster));
    const script=path.join(PROJECT_ROOT,"scripts/reviewer-assignments.js");
    const destination=path.join(dir,"assignment");
    execFileSync(process.execPath,[script,"assign",mf,rf,destination]);
    const primary=path.join(destination,"primary-private");
    const sealed=path.join(destination,"adjudicator-sealed-do-not-distribute");
    const planFile=path.join(destination,"assignment-plan.json");
    assert.equal(fs.statSync(primary).mode&0o777,0o700);
    assert.equal(fs.statSync(planFile).mode&0o777,0o600);
    assert.equal(fs.statSync(sealed).mode&0o777,0o700);
    assert.throws(()=>execFileSync(process.execPath,[script,"assign",mf,rf,destination],{stdio:"pipe"}));
    const reviewDir=path.join(dir,"primary-reviews");fs.mkdirSync(reviewDir);
    for(const name of fs.readdirSync(primary)){
      const packet=fill(JSON.parse(fs.readFileSync(path.join(primary,name))));
      const target=packet.items.find(i=>i.id===m.cases[0].id&&i.role==="reviewer_b");
      if(target)target.category="medicines";
      fs.writeFileSync(path.join(reviewDir,name),JSON.stringify(packet));
    }
    const issued=path.join(dir,"third-issued");
    execFileSync(process.execPath,[script,"adjudications",mf,planFile,reviewDir,issued,sealed]);
    const issuedFiles=fs.readdirSync(issued);
    let selected=[];
    for(const file of issuedFiles){
      const packet=JSON.parse(fs.readFileSync(path.join(issued,file)));
      selected.push(...packet.items);
      assert.equal(packet.reviewer_identity_verified,false);
      assert.ok(packet.items.every(i=>i.role==="adjudication"&&i.category===null));
    }
    assert.deepEqual(selected.map(i=>i.id),[m.cases[0].id]);
    const merged=path.join(dir,"merged");fs.mkdirSync(merged);
    for(const file of fs.readdirSync(reviewDir))
      fs.copyFileSync(path.join(reviewDir,file),path.join(merged,"primary-"+file));
    for(const file of issuedFiles){
      const packet=fill(JSON.parse(fs.readFileSync(path.join(issued,file))));
      fs.writeFileSync(path.join(merged,"third-"+file),JSON.stringify(packet));
    }
    const output=path.join(dir,"annotations.json");
    execFileSync(process.execPath,[script,"assemble",mf,planFile,merged,output]);
    assert.equal(fs.statSync(output).mode&0o777,0o600);
    const assembled=JSON.parse(fs.readFileSync(output));
    assert.equal(assembled.annotations.length,42);
    assert.equal(assembled.annotations[0].adjudication.category,"diagnostics");
    assert.equal(JSON.stringify(assembled).includes('"token"'),false);
    const frozen=freezeManifest(m,{annotations:assembled});
    assert.equal(verifyFreeze(frozen),true);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("CLI never reads symlinked reviewer submissions",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-4d-symlink-"));
  try{
    const m=manifest(),{plan}=generateAssignments(m,roster);
    const mf=path.join(dir,"manifest.json"),pf=path.join(dir,"plan.json");
    fs.writeFileSync(mf,JSON.stringify(m));fs.writeFileSync(pf,JSON.stringify(plan));
    const submit=path.join(dir,"submissions");fs.mkdirSync(submit);
    const outside=path.join(dir,"external.json");fs.writeFileSync(outside,"{}");
    fs.symlinkSync(outside,path.join(submit,"review.json"));
    const script=path.join(PROJECT_ROOT,"scripts/reviewer-assignments.js");
    const output=path.join(dir,"no-output.json");
    assert.throws(()=>execFileSync(process.execPath,
      [script,"assemble",mf,pf,submit,output],{stdio:"pipe"}));
    assert.equal(fs.existsSync(output),false);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
