// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const crypto=require("node:crypto"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {encryptAtRest,appendAuditEntry}=require("../src/security-foundation");
const {createBackup,readBackup,restoreBackup,rotateStorage}=require("../src/phase7-maintenance");
const uuid="abcde012-3456-789a-bcde-0123456789ab";
function setup(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-backup-"));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const dataDir=path.join(tmp,"data");
 fs.mkdirSync(path.join(dataDir,"cases"),{recursive:true,mode:0o700});
 fs.mkdirSync(path.join(dataDir,"files",uuid),{recursive:true,mode:0o700});
 const storageKey=crypto.randomBytes(32),auditKey=crypto.randomBytes(32),backupKey=crypto.randomBytes(32);
 const docId="bcdef012-3456-789a-bcde-0123456789ab";
 const plaintext=Buffer.from("synthetic patient invoice number: 300.00");
 const ciphertext=encryptAtRest(plaintext,storageKey,"document:"+uuid+":"+docId);
 fs.writeFileSync(path.join(dataDir,"files",uuid,docId),ciphertext,{mode:0o600});
 const audit=[];
 appendAuditEntry(audit,"case_created",{claim_id:uuid,result:"created"},auditKey);
 const claim={id:uuid,created_at:"2026-11-30T00:00:00.000Z",audit,
    documents:[{id:docId,sha256:crypto.createHash("sha256").update(plaintext).digest("hex")}]};
 fs.writeFileSync(path.join(dataDir,"cases",uuid+".json"),
   encryptAtRest(Buffer.from(JSON.stringify(claim)),storageKey,"case:"+uuid),{mode:0o600});
 const global=[];
 appendAuditEntry(global,"case_created",{claim_id:uuid,result:"created"},auditKey);
 fs.writeFileSync(path.join(dataDir,"audit-chain.jsonl"),global.map(x=>JSON.stringify(x)).join("\n")+"\n",{mode:0o600});
 return {tmp,dataDir,storageKey,auditKey,backupKey,claim,plaintext};
}
test("offline encrypted backup verifies and restores exact encrypted claim documents and audits",t=>{
 const x=setup(t);
 const out=path.join(x.tmp,"backup.enc");
 const result=createBackup({...x,out});
 assert.equal(result.files,3);
 const encrypted=fs.readFileSync(out);
 assert.equal(encrypted.subarray(0,7).toString("ascii"),"CSGCM1\0");
 assert.equal(encrypted.includes(x.plaintext),false);
 assert.equal(encrypted.includes(Buffer.from(x.claim.id)),false);
 assert.equal(fs.statSync(out).mode&0o077,0);
 const items=readBackup({...x,input:out});
 assert.equal(items.length,3);
 const dest=path.join(x.tmp,"restored");
 assert.equal(restoreBackup({...x,input:out,destination:dest}).files,3);
 assert.equal(fs.readFileSync(path.join(x.dataDir,"cases",x.claim.id+".json"))
  .equals(fs.readFileSync(path.join(dest,"cases",x.claim.id+".json"))),true);
 assert.throws(()=>restoreBackup({...x,input:out,destination:dest}),/NEW_ABSOLUTE_EMPTY_DESTINATION/);
 assert.throws(()=>createBackup({...x,out}),/ALREADY_EXISTS/);
});
test("backup and restore reject wrong keys, tampering, symlinks and mismatched document digests",t=>{
 const x=setup(t),out=path.join(x.tmp,"backup.enc");
 assert.throws(()=>createBackup({...x,out,backupKey:x.storageKey}),/DISTINCT/);
 const unsafe=path.join(x.dataDir,"files",uuid,"unsafe");
 fs.symlinkSync("/etc/passwd",unsafe);
 assert.throws(()=>createBackup({...x,out}),/INVALID_UPLOAD_FILENAME/);
 fs.unlinkSync(unsafe);
 createBackup({...x,out});
 assert.throws(()=>readBackup({...x,input:out,backupKey:crypto.randomBytes(32)}));
 const bytes=fs.readFileSync(out);bytes[bytes.length-1]^=1;fs.writeFileSync(out,bytes);
 assert.throws(()=>readBackup({...x,input:out}));
 const raw=fs.readFileSync(path.join(x.dataDir,"files",uuid,x.claim.documents[0].id));
 raw[raw.length-1]^=1;fs.writeFileSync(path.join(x.dataDir,"files",uuid,x.claim.documents[0].id),raw);
 assert.throws(()=>createBackup({...x,out:path.join(x.tmp,"invalid.enc")}),/authenticate|INVALID|Unsupported|unable|bad decrypt/i);
});
test("offline storage key rotation requires verified current backup, retains audit, and invalidates old sessions",t=>{
 const x=setup(t),out=path.join(x.tmp,"snapshot.enc");
 const sessions=path.join(x.dataDir,"oidc-sessions");
 fs.mkdirSync(sessions,{mode:0o700});
 fs.writeFileSync(path.join(sessions,"dead.enc"),Buffer.from("old opaque session"),{mode:0o600});
 createBackup({...x,out});
 const newStorageKey=crypto.randomBytes(32);
 assert.throws(()=>rotateStorage({...x,backup:out,newStorageKey:x.storageKey}),/DISTINCT/);
 assert.equal(rotateStorage({...x,backup:out,newStorageKey}).files,3);
 assert.equal(fs.existsSync(sessions),false);
 const original=readBackup({...x,input:out});assert.equal(original.length,3);
 const claims=fs.readFileSync(path.join(x.dataDir,"cases",x.claim.id+".json"));
 assert.throws(()=>require("../src/security-foundation").decryptAtRest(claims,x.storageKey,"case:"+x.claim.id));
 const restored=JSON.parse(require("../src/security-foundation").decryptAtRest(claims,newStorageKey,"case:"+x.claim.id));
 assert.equal(restored.id,x.claim.id);
 assert.throws(()=>rotateStorage({...x,backup:out,newStorageKey:crypto.randomBytes(32)}),/ROTATION_REQUIRES_CURRENT_VERIFIED_BACKUP|bad decrypt|authentication|unable/i);
});
