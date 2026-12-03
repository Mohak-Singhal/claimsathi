// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Offline, operator-only billing settlement with independent provider evidence.
 * Never calls SIE, replays a request, prints a statement, or erases an event.
 * WARNING: operator attestation must refer to a REAL SIE usage export/support
 * response; this script cannot independently verify the provider's statement.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {createSIEBudgetController}=require("../src/sie-budget-controller");
const {loadExternalStorageKey}=require("../src/security-foundation");
function main(args=process.argv.slice(2),env=process.env) {
  if(args.length!==10 || args[0]!=="--attempt" ||
     args[2]!=="--charged" || args[4]!=="--statement-file" ||
     args[6]!=="--reviewer" || args[8]!=="--confirm" ||
     args[9]!=="REVIEWED_PROVIDER_STATEMENT")throw Error("SIE_RECONCILIATION_ARGS_INVALID");
  const id=args[1],charged=args[3],statementFile=args[5],reviewer=args[7];
  if(!/^[a-f0-9-]{36}$/.test(id)||!path.isAbsolute(statementFile))
    throw Error("SIE_RECONCILIATION_PATH_OR_ID_INVALID");
  const fd=fs.openSync(statementFile,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  let statement;
  try {
    const stat=fs.fstatSync(fd);
    if(!stat.isFile() || (stat.mode&0o077)!==0 || stat.size<10 ||
       stat.size>20*1024*1024)
      throw Error("SIE_RECONCILIATION_STATEMENT_PERMISSIONS_INVALID");
    statement=fs.readFileSync(fd);
  }finally{fs.closeSync(fd);}
  if(!env.CLAIMSATHI_AUDIT_KEY_FILE)throw Error("SIE_RECONCILIATION_AUDIT_KEY_REQUIRED");
  const key=loadExternalStorageKey(env.CLAIMSATHI_AUDIT_KEY_FILE);
  const directory=path.resolve(env.DATA_DIR||path.join(__dirname,"../data"),"sie-usage");
  const controller=createSIEBudgetController({
    directory,auditKey:key,limits:{
      call:env.CLAIMSATHI_SIE_CALL_MAX_CREDITS,
      user:env.CLAIMSATHI_SIE_USER_MAX_CREDITS,
      tenant:env.CLAIMSATHI_SIE_TENANT_MAX_CREDITS,
      global:env.CLAIMSATHI_SIE_GLOBAL_MAX_CREDITS
    }
  });
  const statementSha=crypto.createHash("sha256").update(statement).digest("hex");
  // Strictly append operator attestation; NEVER rewrite the prior unknown row.
  const result=controller.reconcile({id,charged,statementSha,reviewer});
  console.log(JSON.stringify({status:"SIE_BILLING_OPERATOR_RECONCILIATION_RECORDED",
    attempt_id:result.attempt_id,event:result.event,
    settled_credits:result.settled_credits,
    provider_statement_sha256:statementSha,
    note:"Operator-attested; no live provider verification performed by this script.",
    provider_calls:0,patient_data_transferred:false}));
}
if(require.main===module)try{main();}catch(err){
  const safe=typeof err?.message==="string"&&/^SIE_[A-Z0-9_]{6,100}$/.test(err.message)?
    err.message:"SIE_RECONCILIATION_ABORTED";
  console.error(safe);
  process.exitCode=2;
}
module.exports={main};
