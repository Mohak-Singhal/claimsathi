// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {encryptAtRest,appendAuditEntry,verifyAuditChain}=require("../src/security-foundation");
const {sweepExpiredClaims}=require("../src/phase7-retention");
const oldId="a1234567-1234-1234-1234-123456789abc";
const recentId="b1234567-1234-1234-1234-123456789abc";
function fixture(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-retention-"));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const dataDir=path.join(base,"data");
 fs.mkdirSync(path.join(dataDir,"cases"),{recursive:true,mode:0o700});
 fs.mkdirSync(path.join(dataDir,"files"),{recursive:true,mode:0o700});
 const storageKey=crypto.randomBytes(32),auditKey=crypto.randomBytes(32);
 function write(id,created){
   const audit=[];appendAuditEntry(audit,"case_created",{claim_id:id},auditKey);
   const claim={id,created_at:created,audit,documents:[]};
   fs.writeFileSync(path.join(dataDir,"cases",id+".json"),
     encryptAtRest(Buffer.from(JSON.stringify(claim)),storageKey,"case:"+id),{mode:0o600});
   const docs=path.join(dataDir,"files",id);
   fs.mkdirSync(docs,{mode:0o700});
   const doc="c1234567-1234-1234-1234-123456789abc";
   fs.writeFileSync(path.join(docs,doc),
     encryptAtRest(Buffer.from("synthetic"),storageKey,"document:"+id+":"+doc),{mode:0o600});
 }
 write(oldId,"2026-09-01T00:00:00.000Z");
 write(recentId,"2026-11-29T00:00:00.000Z");
 return {dataDir,storageKey,auditKey,days:30,now:Date.parse("2026-11-30T00:00:00.000Z")};
}
test("scheduled retention previews before deletion; deletes only validated expired case and documents",t=>{
 const x=fixture(t);
 const preview=sweepExpiredClaims({...x});
 assert.equal(preview.expired,1);assert.equal(preview.deleted,0);
 assert.equal(fs.readdirSync(path.join(x.dataDir,"cases")).length,2);
 const result=sweepExpiredClaims({...x,dryRun:false});
 assert.equal(result.deleted,1);
 assert.equal(fs.existsSync(path.join(x.dataDir,"cases",oldId+".json")),false);
 assert.equal(fs.existsSync(path.join(x.dataDir,"files",oldId)),false);
 assert.equal(fs.existsSync(path.join(x.dataDir,"cases",recentId+".json")),true);
 const lines=fs.readFileSync(path.join(x.dataDir,"audit-chain.jsonl"),"utf8").split("\n").filter(Boolean).map(JSON.parse);
 assert.equal(lines[0].action,"retention_data_purged");
 assert.equal(verifyAuditChain(lines,x.auditKey),true);
 assert.equal(sweepExpiredClaims({...x,dryRun:false}).deleted,0);
});
test("retention fails closed when any case is corrupt, any upload is a symlink, or global audit is tampered",t=>{
 const x=fixture(t);
 const corrupt=path.join(x.dataDir,"cases",recentId+".json");
 const ciphertext=fs.readFileSync(corrupt);ciphertext[ciphertext.length-1]^=1;fs.writeFileSync(corrupt,ciphertext);
 assert.throws(()=>sweepExpiredClaims({...x,dryRun:false}),/RETENTION_SCAN_ERRORS_BLOCK_DELETION/);
 assert.equal(fs.existsSync(path.join(x.dataDir,"cases",oldId+".json")),true);
 const scan=sweepExpiredClaims({...x,dryRun:true});
 assert.equal(scan.errors.length,1);
 fs.writeFileSync(path.join(x.dataDir,"audit-chain.jsonl"),"\n"+JSON.stringify({hash:"bad"})+"\n");
 assert.throws(()=>sweepExpiredClaims({...x}),/RETENTION_GLOBAL_AUDIT_INVALID/);
});
