// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Proactive retention scan. Actual erasure of external backups/provider copies
// is outside this process and requires separate operational verification.
const fs=require("node:fs"),path=require("node:path");
const {decryptAtRest,appendAuditEntry,verifyAuditChain,retentionExpiry,retentionExpired,
  loadExternalStorageKey}=require("./security-foundation");
const UUID=/^[a-f0-9-]{36}$/;
function sweepExpiredClaims({dataDir,storageKey,auditKey,days,now=Date.now(),dryRun=true}){
  if(typeof dataDir!=="string"||!path.isAbsolute(dataDir)||
     !Buffer.isBuffer(storageKey)||storageKey.length!==32||
     !Buffer.isBuffer(auditKey)||auditKey.length!==32||storageKey.equals(auditKey)||
     !Number.isSafeInteger(days)||days<1)
    throw Error("RETENTION_REQUIRES_PRIVATE_STORE_KEYS_AND_REVIEWED_DAYS");
  const root=fs.lstatSync(dataDir),caseDir=path.join(dataDir,"cases"),docsDir=path.join(dataDir,"files");
  if(!root.isDirectory()||root.isSymbolicLink())throw Error("RETENTION_DATA_DIR_INVALID");
  const checkDir=d=>{
    const stat=fs.lstatSync(d);
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error("RETENTION_PATH_UNSAFE");
  };
  checkDir(caseDir);checkDir(docsDir);
  const globalLog=path.join(dataDir,"audit-chain.jsonl");
  const audit=fs.existsSync(globalLog)?()=>{
    if(!fs.lstatSync(globalLog).isFile()||fs.lstatSync(globalLog).isSymbolicLink())
      throw Error("RETENTION_AUDIT_LOG_UNSAFE");
    return fs.readFileSync(globalLog,"utf8").split("\n").filter(Boolean).map(JSON.parse);
  }:()=>[];
  const existing=audit();
  if(!verifyAuditChain(existing,auditKey))throw Error("RETENTION_GLOBAL_AUDIT_INVALID");
  const expired=[],errors=[];
  for(const name of fs.readdirSync(caseDir)){
    if(!/^[a-f0-9-]{36}\.json$/.test(name)||!UUID.test(name.slice(0,-5))){
      errors.push({file:name,reason:"UNEXPECTED_CASE_FILENAME"});continue;
    }
    const id=name.slice(0,-5),file=path.join(caseDir,name);
    try{
      const stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.isSymbolicLink())throw Error("UNSAFE_CASE_FILE");
      const claim=JSON.parse(decryptAtRest(fs.readFileSync(file),storageKey,"case:"+id));
      if(claim.id!==id||!verifyAuditChain(claim.audit||[],auditKey))throw Error("INVALID_CASE_OR_AUDIT");
      const expiry=claim.retention_expires_at||retentionExpiry(claim.created_at,days);
      if(retentionExpired(expiry,now)){
        const folder=path.join(docsDir,id);
        if(fs.existsSync(folder)){
          checkDir(folder);
          for(const doc of fs.readdirSync(folder)){
            if(!UUID.test(doc))throw Error("UNEXPECTED_DOCUMENT_NAME");
            const s=fs.lstatSync(path.join(folder,doc));
            if(!s.isFile()||s.isSymbolicLink())throw Error("UNSAFE_DOCUMENT_PATH");
          }
        }
        expired.push({id,file,folder});
      }
    }catch(e){errors.push({file:name,reason:String(e.message||e).slice(0,100)});}
  }
  if(!dryRun){
    if(errors.length)throw Error("RETENTION_SCAN_ERRORS_BLOCK_DELETION");
    for(const item of expired){
      const row=appendAuditEntry(existing,"retention_data_purged",
        {claim_id:item.id,result:"retention_expired"},auditKey,new Date(now).toISOString());
      fs.appendFileSync(globalLog,JSON.stringify(row)+"\n",{mode:0o600});
      if(fs.existsSync(item.folder))fs.rmSync(item.folder,{recursive:true,force:false});
      fs.unlinkSync(item.file);
    }
  }
  return {examined:fs.readdirSync(caseDir).length+(dryRun?0:expired.length),
    expired:expired.length,deleted:dryRun?0:expired.length,errors,dry_run:dryRun};
}
if(require.main===module){
  try{
    const [mode,dir]=process.argv.slice(2);
    if(!["dry-run","apply"].includes(mode)||!dir||process.argv.length!==4)
      throw Error("Usage: node phase7-retention.js dry-run|apply <absolute-data-dir>");
    if(process.env.CLAIMSATHI_RETENTION_REVIEWED!=="true")
      throw Error("REVIEWED_RETENTION_POLICY_REQUIRED");
    const result=sweepExpiredClaims({dataDir:path.resolve(dir),
      storageKey:loadExternalStorageKey(process.env.CLAIMSATHI_STORAGE_KEY_FILE),
      auditKey:loadExternalStorageKey(process.env.CLAIMSATHI_AUDIT_KEY_FILE),
      days:Number(process.env.CLAIMSATHI_RETENTION_DAYS),dryRun:mode!=="apply"});
    console.log("RETENTION_SCAN",JSON.stringify(result));
    if(result.errors.length)process.exitCode=2;
  }catch(e){console.error("RETENTION_FAILED",String(e.message||e).slice(0,180));process.exitCode=2;}
}
module.exports={sweepExpiredClaims};
