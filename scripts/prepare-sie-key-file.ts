#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

/**
 * One-time, local-only bridge: existing mode-0600 .env.local SIE key ->
 * mode-0600 key file expected by production SIE transport.
 *
 * This NEVER starts the app, enables paid inference, approves the development
 * credential as a production account, or copies any key to tracked content.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {loadEnvironment}=require("./p0-sie-nonbillable-check");
const {readSIECredential}=require("../src/sie-credential");

function sameKey(a,b){
 const x=crypto.createHash("sha256").update(a).digest();
 const y=crypto.createHash("sha256").update(b).digest();
 return crypto.timingSafeEqual(x,y);
}

function prepareSIEKeyFile(root=path.resolve(__dirname,"..")){
 const source=path.join(root,".env.local");
 const env=loadEnvironment(source);
 if(env.SIE_BASE_URL!=="https://api.superlinked.com")
   throw Error("SIE_SOURCE_OFFICIAL_ENDPOINT_REQUIRED");
 const key=env.SIE_API_KEY;
 if(typeof key!=="string"||key.length<8||key.length>4096||/\s/u.test(key))
   throw Error("SIE_SOURCE_CREDENTIAL_INVALID");
 const privateDir=path.join(root,"work","production-sie-secrets");
 const parent=path.dirname(privateDir);
 if(!fs.existsSync(parent))throw Error("SIE_PRIVATE_WORK_DIRECTORY_MISSING");
 if(fs.lstatSync(parent).isSymbolicLink())
   throw Error("SIE_PRIVATE_WORK_DIRECTORY_SYMLINK");
 fs.mkdirSync(privateDir,{mode:0o700,recursive:true});
 const dirStat=fs.lstatSync(privateDir);
 if(!dirStat.isDirectory()||dirStat.isSymbolicLink()||
    (dirStat.mode&0o077)!==0)
   throw Error("SIE_PRIVATE_SECRETS_DIRECTORY_INSECURE");
 const destination=path.join(privateDir,"sie-api-key");
 if(fs.existsSync(destination) || fs.lstatSync(destination,{throwIfNoEntry:false})){
  // Never overwrite an existing (possibly operator-provisioned) secret.
  const existing=readSIECredential({NODE_ENV:"production",SIE_API_KEY_FILE:destination});
  if(!sameKey(existing,key))throw Error("SIE_PROTECTED_KEY_ALREADY_DIFFERS");
  return {credential_file:destination,
    protected_file_present:true,created_now:false,
    source:"existing_ignored_local_development_key",
    production_account_approved:false,live_dispatch_enabled:false,
    provider_calls:0};
 }
 const fd=fs.openSync(destination,"wx",0o600);
 try{
  fs.writeSync(fd,key+"\n");
  fs.fsyncSync(fd);
 }finally{fs.closeSync(fd);}
 if(readSIECredential({NODE_ENV:"production",SIE_API_KEY_FILE:destination})!==key)
   throw Error("SIE_PROTECTED_KEY_VERIFICATION_FAILED");
 return {credential_file:destination,
    protected_file_present:true,created_now:true,
    source:"existing_ignored_local_development_key",
    production_account_approved:false,live_dispatch_enabled:false,
    provider_calls:0};
}
function main(args=process.argv.slice(2)){
 if(args.length!==1 || args[0]!=="--from-env-local")
   throw Error("SIE_KEY_IMPORT_EXPLICIT_SOURCE_REQUIRED");
 const result=prepareSIEKeyFile();
 process.stdout.write(JSON.stringify(result,null,2)+"\n");
}
if(require.main===module)try{main();}catch(err){
 const code=/^SIE_[A-Z0-9_]+$/.test(err?.message||"")?err.message:
   "SIE_KEY_IMPORT_REFUSED";
 console.error(code);
 process.exitCode=2;
}
module.exports={prepareSIEKeyFile,main};
