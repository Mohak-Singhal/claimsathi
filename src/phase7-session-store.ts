// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Single-process encrypted disk session store. Not a distributed session database.
// Every opaque cookie identifier is represented on disk only by its SHA256 digest.
// An authenticated GCM envelope prevents disclosure and detects modifications.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {encryptAtRest,decryptAtRest}=require("./security-foundation");
function createSessionStore({directory,key,now=Date.now}){
  if(typeof directory!=="string"||!path.isAbsolute(directory)||
     !Buffer.isBuffer(key)||key.length!==32)throw Error("SESSION_STORE_REQUIRES_ABSOLUTE_PATH_AND_32_BYTE_KEY");
  if(fs.existsSync(directory)){
    const stat=fs.lstatSync(directory);
    if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)
      throw Error("SESSION_STORE_DIRECTORY_MUST_BE_PRIVATE_AND_NOT_SYMLINK");
  }else fs.mkdirSync(directory,{recursive:true,mode:0o700});
  fs.chmodSync(directory,0o700);
  const digest=id=>{
    if(typeof id!=="string"||!/^[0-9a-f]{64}$/.test(id))throw Error("INVALID_SESSION_IDENTIFIER");
    return crypto.createHash("sha256").update(id,"utf8").digest("hex");
  };
  const target=id=>path.join(directory,digest(id)+".enc");
  function read(id){
    const file=target(id);
    if(!fs.existsSync(file))return null;
    const s=fs.lstatSync(file);
    if(!s.isFile()||s.isSymbolicLink()||(s.mode&0o077)!==0)throw Error("SESSION_FILE_INSECURE");
    const plaintext=decryptAtRest(fs.readFileSync(file),key,"session:"+digest(id));
    const row=JSON.parse(plaintext.toString("utf8"));
    if(!row||typeof row.expiresAt!=="number"||!Number.isFinite(row.expiresAt)||
       typeof row.csrf!=="string"||!/^[0-9a-f]{64}$/.test(row.csrf)||
       !row.principal||!["claimant","reviewer","administrator"].includes(row.principal.role)||
       typeof row.principal.user_id!=="string"||!row.principal.user_id||
       typeof row.principal.tenant_id!=="string"||!row.principal.tenant_id)
      throw Error("SESSION_RECORD_CORRUPTED");
    if(row.expiresAt<=now()){fs.unlinkSync(file);return null;}
    return row;
  }
  function put(id,row){
    const file=target(id);
    const payload=encryptAtRest(Buffer.from(JSON.stringify(row),"utf8"),key,"session:"+digest(id));
    const tmp=path.join(directory,"."+crypto.randomUUID()+".tmp");
    try{
      const fd=fs.openSync(tmp,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY,0o600);
      try{fs.writeFileSync(fd,payload);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
      fs.renameSync(tmp,file);
    }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  }
  function remove(id){const file=target(id);if(fs.existsSync(file))fs.unlinkSync(file);}
  function prune(){
    let count=0;
    for(const name of fs.readdirSync(directory)){
      if(!/^[0-9a-f]{64}\.enc$/.test(name)) {
        if(name.startsWith("."))continue;
        throw Error("SESSION_STORE_UNEXPECTED_FILE");
      }
      const file=path.join(directory,name),stat=fs.lstatSync(file);
      if(!stat.isFile()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)
        throw Error("SESSION_STORE_FILE_INSECURE");
      // Format-bound envelopes can be validated here without knowing cookie ID:
      // GCM AAD binds the digest; read by digest directly using its stored name.
      const digestId=name.slice(0,-4);
      const row=JSON.parse(decryptAtRest(fs.readFileSync(file),key,"session:"+digestId).toString("utf8"));
      if(!Number.isFinite(row.expiresAt))throw Error("SESSION_EXPIRY_CORRUPTED");
      if(row.expiresAt<=now())fs.unlinkSync(file);
      else count++;
    }
    return count;
  }
  return Object.freeze({get:read,set:put,delete:remove,prune,count:prune,
    persistent:true,directory});
}
module.exports={createSessionStore};
