// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {createSessionStore}=require("../src/phase7-session-store");
test("encrypted OIDC session survives restart; logout deletion and TTL survive restart",t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-sessions-"));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 let now=1000;
 const key=crypto.randomBytes(32),directory=path.join(tmp,"sessions");
 const id=crypto.randomBytes(32).toString("hex");
 const row={csrf:crypto.randomBytes(32).toString("hex"),expiresAt:8000,
   principal:{user_id:"synthetic-user",tenant_id:"tenant-a",role:"claimant"}};
 const a=createSessionStore({directory,key,now:()=>now});
 a.set(id,row);
 const filenames=fs.readdirSync(directory);
 assert.equal(filenames.length,1);
 assert.equal(filenames[0].includes(id),false);
 const data=fs.readFileSync(path.join(directory,filenames[0]));
 assert.equal(data.subarray(0,7).toString("ascii"),"CSGCM1\0");
 assert.equal(data.includes(Buffer.from("synthetic-user")),false);
 const b=createSessionStore({directory,key,now:()=>now});
 assert.deepEqual(b.get(id),row);
 assert.equal(b.count(),1);
 assert.throws(()=>createSessionStore({directory,key:crypto.randomBytes(32)}).get(id));
 b.delete(id);
 assert.equal(a.get(id),null);
 a.set(id,row);
 now=8000;
 assert.equal(b.get(id),null);
 assert.equal(b.count(),0);
 assert.deepEqual(fs.readdirSync(directory),[]);
});
test("encrypted session store rejects invalid identifiers, symbolic links and insecure files",t=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-session-guards-"));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
 const key=crypto.randomBytes(32),directory=path.join(tmp,"store");
 const store=createSessionStore({directory,key});
 assert.throws(()=>store.get("../escape"),/INVALID_SESSION_IDENTIFIER/);
 assert.throws(()=>store.set("bad",{principal:{}}),/INVALID_SESSION_IDENTIFIER/);
 const id=crypto.randomBytes(32).toString("hex");
 const row={csrf:crypto.randomBytes(32).toString("hex"),expiresAt:Date.now()+60000,
   principal:{user_id:"synthetic",tenant_id:"tenant",role:"claimant"}};
 store.set(id,row);
 const file=path.join(directory,fs.readdirSync(directory)[0]);
 fs.chmodSync(file,0o644);
 assert.throws(()=>store.get(id),/SESSION_FILE_INSECURE/);
 fs.chmodSync(file,0o600);
 const data=fs.readFileSync(file);data[data.length-1]^=42;fs.writeFileSync(file,data);
 assert.throws(()=>store.get(id));
 const linked=path.join(tmp,"link");
 fs.symlinkSync(directory,linked);
 assert.throws(()=>createSessionStore({directory:linked,key}),/SESSION_STORE_DIRECTORY_MUST_BE_PRIVATE/);
});
