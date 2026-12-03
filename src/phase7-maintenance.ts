// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline, synthetic-tested encrypted backup and restore tool.
// No automatic key inclusion, network upload, or overwrite of an occupied store.
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {loadExternalStorageKey,encryptAtRest,decryptAtRest,verifyAuditChain}=require("./security-foundation");
const uuid=/^[a-f0-9-]{36}$/;
const hash=buf=>crypto.createHash("sha256").update(buf).digest("hex");
const BACKUP_CONTEXT="claimsathi:offline-backup:v1";
const LIMIT=128*1024*1024;
function requireDir(dir){
  if(typeof dir!=="string"||!path.isAbsolute(dir))throw Error("ABSOLUTE_DIRECTORY_REQUIRED");
  if(!fs.existsSync(dir))throw Error("DATA_DIRECTORY_DOES_NOT_EXIST");
  const s=fs.lstatSync(dir);
  if(!s.isDirectory()||s.isSymbolicLink())throw Error("DATA_DIRECTORY_MUST_NOT_BE_SYMLINK");
}
function assertPath(file){
  const s=fs.lstatSync(file);
  if(!s.isFile()||s.isSymbolicLink())throw Error("STORAGE_ITEM_MUST_BE_REGULAR");
  return s.size;
}
function assertSeparateKeys(storage,audit,backup){
  if(![storage,audit,backup].every(x=>Buffer.isBuffer(x)&&x.length===32)||
     storage.equals(audit)||storage.equals(backup)||audit.equals(backup))
    throw Error("BACKUP_AUDIT_AND_STORAGE_KEYS_MUST_BE_DISTINCT");
}
function entries(dataDir){
  requireDir(dataDir);
  if(fs.existsSync(path.join(dataDir,"maintenance.lock")))throw Error("MAINTENANCE_LOCK_PRESENT");
  const files=[];
  const caseDir=path.join(dataDir,"cases"),docs=path.join(dataDir,"files");
  for(const dir of [caseDir,docs]){
    requireDir(dir);
  }
  const seen=new Set();
  const record=(rel)=>{
    if(seen.has(rel))throw Error("DUPLICATE_STORAGE_ITEM");
    seen.add(rel);
    const file=path.join(dataDir,rel);
    const size=assertPath(file);
    if(size>LIMIT)throw Error("BACKUP_SINGLE_FILE_TOO_LARGE");
    files.push({name:rel,bytes:fs.readFileSync(file)});
  };
  for(const name of fs.readdirSync(caseDir)){
    if(!/^[a-f0-9-]{36}\.json$/.test(name)||!uuid.test(name.slice(0,-5)))
      throw Error("INVALID_CASE_ENTRY");
    record("cases/"+name);
  }
  for(const name of fs.readdirSync(docs)){
    if(!uuid.test(name))throw Error("INVALID_UPLOAD_FOLDER");
    const folder=path.join(docs,name);
    const s=fs.lstatSync(folder);
    if(!s.isDirectory()||s.isSymbolicLink())throw Error("INVALID_UPLOAD_FOLDER");
    for(const doc of fs.readdirSync(folder)){
      if(!uuid.test(doc))throw Error("INVALID_UPLOAD_FILENAME");
      record("files/"+name+"/"+doc);
    }
  }
  if(fs.existsSync(path.join(dataDir,"audit-chain.jsonl")))record("audit-chain.jsonl");
  let total=0;
  for(const f of files){total+=f.bytes.length;if(total>LIMIT)throw Error("BACKUP_SIZE_LIMIT_EXCEEDED");}
  return files.sort((a,b)=>a.name.localeCompare(b.name));
}
function verifyContents(items,storageKey,auditKey){
  const indexed=new Map();
  for(const item of items){
    if(!item||typeof item.name!=="string"||!Buffer.isBuffer(item.bytes)||
       indexed.has(item.name))throw Error("INVALID_BACKUP_RECORD");
    if(!/^(?:cases\/[a-f0-9-]{36}\.json|files\/[a-f0-9-]{36}\/[a-f0-9-]{36}|audit-chain\.jsonl)$/.test(item.name))
      throw Error("INVALID_BACKUP_PATH");
    indexed.set(item.name,item.bytes);
  }
  for(const [name,bytes] of indexed){
    if(name==="audit-chain.jsonl"){
      const rows=bytes.toString("utf8").split("\n").filter(Boolean).map(JSON.parse);
      if(!verifyAuditChain(rows,auditKey))throw Error("GLOBAL_AUDIT_CHAIN_INVALID");
      continue;
    }
    if(name.startsWith("cases/")){
      const id=name.slice(6,-5);
      const plaintext=decryptAtRest(bytes,storageKey,"case:"+id);
      const claim=JSON.parse(plaintext.toString("utf8"));
      if(claim.id!==id||!verifyAuditChain(claim.audit||[],auditKey))
        throw Error("CASE_AUDIT_INVALID");
      for(const doc of claim.documents||[]){
        if(!uuid.test(doc.id))throw Error("DOCUMENT_IDENTIFIER_INVALID");
        const source=indexed.get("files/"+id+"/"+doc.id);
        if(!source||!/^[a-f0-9]{64}$/.test(doc.sha256||"")||
           hash(decryptAtRest(source,storageKey,"document:"+id+":"+doc.id))!==doc.sha256)
          throw Error("DOCUMENT_HASH_OR_CIPHERTEXT_INVALID");
      }
    }else{
      const [,id,doc]=name.split("/");
      decryptAtRest(bytes,storageKey,"document:"+id+":"+doc);
    }
  }
  return true;
}
function createBackup({dataDir,out,storageKey,auditKey,backupKey}){
  assertSeparateKeys(storageKey,auditKey,backupKey);
  if(typeof out!=="string"||!path.isAbsolute(out))throw Error("BACKUP_OUTPUT_MUST_BE_ABSOLUTE");
  if(fs.existsSync(out))throw Error("BACKUP_OUTPUT_ALREADY_EXISTS");
  const items=entries(dataDir);verifyContents(items,storageKey,auditKey);
  const snapshot={schema:"CSBACKUP1",created_at:new Date().toISOString(),
    files:items.map(x=>({name:x.name,sha256:hash(x.bytes),data:x.bytes.toString("base64")}))};
  const encrypted=encryptAtRest(Buffer.from(JSON.stringify(snapshot)),backupKey,BACKUP_CONTEXT);
  const fd=fs.openSync(out,"wx",0o600);
  try{fs.writeFileSync(fd,encrypted);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  return {files:items.length,encrypted_bytes:encrypted.length};
}
function readBackup({input,storageKey,auditKey,backupKey}){
  assertSeparateKeys(storageKey,auditKey,backupKey);
  if(typeof input!=="string"||!path.isAbsolute(input))throw Error("BACKUP_PATH_MUST_BE_ABSOLUTE");
  if(assertPath(input)>LIMIT*2)throw Error("BACKUP_SIZE_LIMIT_EXCEEDED");
  const data=decryptAtRest(fs.readFileSync(input),backupKey,BACKUP_CONTEXT);
  const backup=JSON.parse(data.toString("utf8"));
  if(backup.schema!=="CSBACKUP1"||!Array.isArray(backup.files))throw Error("INVALID_BACKUP_SCHEMA");
  let total=0;
  const files=backup.files.map(r=>{
    if(!r||typeof r.data!=="string"||typeof r.sha256!=="string"||
       !/^[a-f0-9]{64}$/.test(r.sha256))throw Error("INVALID_BACKUP_ENTRY");
    const bytes=Buffer.from(r.data,"base64");
    if(bytes.toString("base64")!==r.data||hash(bytes)!==r.sha256)
      throw Error("BACKUP_FILE_HASH_MISMATCH");
    total+=bytes.length;
    if(total>LIMIT)throw Error("BACKUP_SIZE_LIMIT_EXCEEDED");
    return {name:r.name,bytes};
  });
  verifyContents(files,storageKey,auditKey);
  return files;
}
function restoreBackup({input,destination,storageKey,auditKey,backupKey}){
  const files=readBackup({input,storageKey,auditKey,backupKey});
  if(typeof destination!=="string"||!path.isAbsolute(destination)||fs.existsSync(destination))
    throw Error("RESTORE_REQUIRES_NEW_ABSOLUTE_EMPTY_DESTINATION");
  const parent=path.dirname(destination);
  requireDir(parent);
  fs.mkdirSync(destination,{mode:0o700});
  try{
    for(const root of ["cases","files"])fs.mkdirSync(path.join(destination,root),{mode:0o700});
    for(const f of files){
      const target=path.join(destination,f.name);
      if(!target.startsWith(destination+path.sep))throw Error("BACKUP_PATH_ESCAPE");
      fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
      fs.writeFileSync(target,f.bytes,{flag:"wx",mode:0o600});
    }
    verifyContents(entries(destination),storageKey,auditKey);
  }catch(e){fs.rmSync(destination,{recursive:true,force:true});throw e;}
  return {files:files.length,destination};
}
// Offline storage-key rotation; separate backup must be verified first.
// Existing OIDC sessions are intentionally invalidated (not migrated) on rotation.
function rotateStorage({dataDir,backup,storageKey,newStorageKey,auditKey,backupKey}){
  assertSeparateKeys(storageKey,auditKey,backupKey);
  if(!Buffer.isBuffer(newStorageKey)||newStorageKey.length!==32||
     newStorageKey.equals(storageKey)||newStorageKey.equals(auditKey)||newStorageKey.equals(backupKey))
    throw Error("ROTATION_NEW_KEY_MUST_BE_DISTINCT");
  const verified=readBackup({input:backup,storageKey,auditKey,backupKey});
  const original=entries(dataDir);
  if(verified.length!==original.length||original.some((f,i)=>
     f.name!==verified[i].name||hash(f.bytes)!==hash(verified[i].bytes)))
    throw Error("ROTATION_REQUIRES_CURRENT_VERIFIED_BACKUP");
  const known=new Set(["cases","files","audit-chain.jsonl","oidc-sessions"]);
  if(fs.readdirSync(dataDir).some(n=>!known.has(n)))
    throw Error("ROTATION_UNEXPECTED_DATA_DIRECTORY_CONTENT");
  const parent=path.dirname(dataDir),base=path.basename(dataDir);
  const staging=path.join(parent,"."+base+"-rotation-"+crypto.randomUUID());
  const prior=path.join(parent,"."+base+"-prior-"+crypto.randomUUID());
  if(fs.existsSync(staging)||fs.existsSync(prior))throw Error("ROTATION_STAGING_COLLISION");
  fs.mkdirSync(staging,{mode:0o700});
  let swapped=false,priorMoved=false;
  try{
    fs.mkdirSync(path.join(staging,"cases"),{mode:0o700});
    fs.mkdirSync(path.join(staging,"files"),{mode:0o700});
    for(const f of original){
      const file=path.join(staging,f.name);
      fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
      let bytes=f.bytes;
      if(f.name.startsWith("cases/")){
        const id=f.name.slice(6,-5);
        bytes=encryptAtRest(decryptAtRest(f.bytes,storageKey,"case:"+id),
          newStorageKey,"case:"+id);
      }else if(f.name.startsWith("files/")){
        const [,id,doc]=f.name.split("/");
        bytes=encryptAtRest(decryptAtRest(f.bytes,storageKey,"document:"+id+":"+doc),
          newStorageKey,"document:"+id+":"+doc);
      }
      fs.writeFileSync(file,bytes,{flag:"wx",mode:0o600});
    }
    verifyContents(entries(staging),newStorageKey,auditKey);
    fs.renameSync(dataDir,prior);priorMoved=true;
    fs.renameSync(staging,dataDir);swapped=true;
    verifyContents(entries(dataDir),newStorageKey,auditKey);
    // A separate encrypted backup was mandatory before the swap;
    // it remains available for operator-controlled rollback under the old key.
    // Cleanup is best-effort after a verified, committed directory swap.
    // A partial filesystem cleanup must NEVER trigger a rollback from a
    // partially deleted old directory.
    let old_directory_cleanup_required=false;
    try{fs.rmSync(prior,{recursive:true,force:false});}
    catch{old_directory_cleanup_required=true;}
    priorMoved=false;
    return {files:original.length,rotated:true,all_old_sessions_invalidated:true,
      old_directory_cleanup_required};
  }catch(e){
    if(priorMoved){
      if(swapped){
        const failed=path.join(parent,"."+base+"-failed-"+crypto.randomUUID());
        fs.renameSync(dataDir,failed);
        fs.renameSync(prior,dataDir);
        fs.rmSync(failed,{recursive:true,force:true});
      }else fs.renameSync(prior,dataDir);
    }
    throw e;
  }finally{
    if(fs.existsSync(staging))fs.rmSync(staging,{recursive:true,force:true});
  }
}
function cli(argv,env=process.env){
  const [mode,...args]=argv;
  const storageKey=loadExternalStorageKey(env.CLAIMSATHI_STORAGE_KEY_FILE);
  const auditKey=loadExternalStorageKey(env.CLAIMSATHI_AUDIT_KEY_FILE);
  const backupKey=loadExternalStorageKey(env.CLAIMSATHI_BACKUP_KEY_FILE);
  if(mode==="backup"&&args.length===2)
    return createBackup({dataDir:path.resolve(args[0]),out:path.resolve(args[1]),storageKey,auditKey,backupKey});
  if(mode==="verify"&&args.length===1)
    return {files:readBackup({input:path.resolve(args[0]),storageKey,auditKey,backupKey}).length,verified:true};
  if(mode==="restore"&&args.length===2)
    return restoreBackup({input:path.resolve(args[0]),destination:path.resolve(args[1]),storageKey,auditKey,backupKey});
  if(mode==="rotate-storage"&&args.length===2)
    return rotateStorage({dataDir:path.resolve(args[0]),backup:path.resolve(args[1]),storageKey,auditKey,backupKey,
      newStorageKey:loadExternalStorageKey(env.CLAIMSATHI_NEW_STORAGE_KEY_FILE)});
  throw Error("Usage: backup <existing-data-dir> <new-output.enc> | verify <backup.enc> | restore <backup.enc> <new-data-dir> | rotate-storage <offline-data-dir> <verified-backup.enc>; external protected STORAGE/AUDIT/BACKUP key files required");
}
if(require.main===module){
  try{const result=cli(process.argv.slice(2));console.log("OFFLINE_BACKUP_OPERATION_OK",JSON.stringify(result));}
  catch(e){console.error("OFFLINE_BACKUP_FAILED",String(e.message||e).slice(0,180));process.exitCode=2;}
}
module.exports={entries,verifyContents,createBackup,readBackup,restoreBackup,rotateStorage};
