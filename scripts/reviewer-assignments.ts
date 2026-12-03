// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline Phase 4D reviewer assignment and annotation collection.
// Commands:
// assign <unlabeled.json> <roster.json> <new-output-directory>
// adjudications <unlabeled.json> <plan.json> <submitted-primary-directory> <new-output-directory> <sealed-directory>
// assemble <unlabeled.json> <plan.json> <submitted-directory> <new-annotations.json>
// NEVER publish packets/tokens/annotations or real claim data.
const fs=require("node:fs");
const path=require("node:path");
const {generateAssignments,checkPlan,createAdjudicationPackets,assembleAnnotations}=require("../src/reviewer-assignments");
function read(file){return JSON.parse(fs.readFileSync(file,"utf8"));}
function writeNew(file,value){
  const target=path.resolve(file);
  if(fs.existsSync(target)) throw Error("Refusing to overwrite reviewer artifact");
  fs.writeFileSync(target,JSON.stringify(value,null,2)+"\n",{encoding:"utf8",mode:0o600,flag:"wx"});
}
function createPrivateDir(directory){
  const location=path.resolve(directory);
  fs.mkdirSync(location,{recursive:false,mode:0o700});
  fs.chmodSync(location,0o700);
  return location;
}
function packetsFromDirectory(directory){
  const files=fs.readdirSync(directory).filter((name)=>name.endsWith(".json"));
  if(!files.length) throw Error("No reviewer submissions found");
  return files.map((name)=>{
    const file=path.join(directory,name);
    if(!fs.lstatSync(file).isFile())throw Error("Reviewer submission must be a regular non-symlink file");
    return read(file);
  });
}
function enforceDifferent(paths){
  const p=paths.map(x=>path.resolve(x));
  if(new Set(p).size!==p.length)throw Error("Distinct input/output locations are required");
}
function main(){
  const [mode,...args]=process.argv.slice(2);
  if(mode==="assign"&&args.length===3){
    enforceDifferent(args);
    const m=read(args[0]),roster=read(args[1]);
    const {plan,packets,sealed_adjudicator_packets}=generateAssignments(m,roster);
    const destination=createPrivateDir(args[2]);
    writeNew(path.join(destination,"assignment-plan.json"),plan);
    const primary=createPrivateDir(path.join(destination,"primary-private"));
    const sealed=createPrivateDir(path.join(destination,"adjudicator-sealed-do-not-distribute"));
    for(const packet of packets)
      writeNew(path.join(primary,packet.reviewer_id+".json"),packet);
    for(const packet of sealed_adjudicator_packets)
      writeNew(path.join(sealed,packet.reviewer_id+".json"),packet);
    console.log("Assigned",plan.assignments.length,"synthetic cases across",roster.reviewers.length,
      "pseudonymous reviewer IDs. Third-reviewer tokens sealed; credentials NOT verified.");
  }else if(mode==="adjudications"&&args.length===5){
    enforceDifferent(args);
    const m=read(args[0]),plan=read(args[1]);
    checkPlan(plan,m);
    const pending=createAdjudicationPackets(plan,m,packetsFromDirectory(args[2]));
    const sealed=path.resolve(args[4]);
    const target=createPrivateDir(args[3]);
    const required=new Set(pending.disagreements);
    const output=new Map();
    for(const filename of fs.readdirSync(sealed).filter(x=>x.endsWith(".json"))){
      const packet=read(path.join(sealed,filename));
      if(packet.protocol!=="OFFLINE_REVIEWER_SUBMISSION_TEMPLATE_V1" ||
         packet.manifest_sha256!==plan.frozen_manifest_sha256 ||
         packet.reviewer_identity_verified!==false ||
         !Array.isArray(packet.items))throw Error("Untrusted sealed adjudicator packet");
      const subset=packet.items.filter((i)=>required.has(i.id));
      for(const i of subset){
        const assignment=plan.assignments.find((a)=>a.id===i.id)?.roles.adjudication;
        const {tokenHash}=require("../src/reviewer-assignments");
        if(i.role!=="adjudication" || assignment?.reviewer_id!==packet.reviewer_id ||
           tokenHash(i.token)!==assignment.token_sha256)
          throw Error("Sealed adjudicator capability mismatch");
        if(output.has(i.id)) throw Error("Duplicate sealed adjudicator assignment");
        output.set(i.id,true);
      }
      if(subset.length)writeNew(path.join(target,packet.reviewer_id+".json"),{...packet,items:subset});
    }
    if(output.size!==required.size)throw Error("Missing sealed adjudicator assignment");
    console.log("Adjudication templates issued for",required.size,
      "disagreement cases. No primary labels included.");
  }else if(mode==="assemble"&&args.length===4){
    enforceDifferent(args);
    const m=read(args[0]),plan=read(args[1]);
    const output=assembleAnnotations(plan,m,packetsFromDirectory(args[2]));
    writeNew(args[3],output);
    console.log("Collected",output.annotations.length,
      "pre-inference synthetic annotations. Human identity/independence NOT verified.");
  }else throw Error("Usage: assign <manifest> <roster> <new-folder> | adjudications <manifest> <plan> <primary-submissions-folder> <new-folder> <sealed-folder> | assemble <manifest> <plan> <all-submissions-folder> <new-annotations.json>");
}
try{main();}catch(e){console.error(String(e.message||e));process.exitCode=1;}
