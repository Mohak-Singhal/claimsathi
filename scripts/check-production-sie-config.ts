#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/* Offline production SIE configuration audit.
 * Does not load .env.local, print source environment values, contact SIE,
 * perform inference, set budgets, or approve a release.
 */
const {reviewSIEProductionEnv}=require("../src/sie-production-config");
function main(argv=process.argv.slice(2),env=process.env){
 if(argv.length)throw Error("SIE_CONFIG_AUDIT_NO_ARGS_ALLOWED");
 const result=reviewSIEProductionEnv(env);
 process.stdout.write(JSON.stringify(result,null,2)+"\n");
 if(result.status!=="CONFIG_PRECHECK_PASS_NOT_RELEASE_APPROVAL")process.exitCode=2;
}
if(require.main===module)try{main();}catch(err){
 const code=err?.message==="SIE_CONFIG_AUDIT_NO_ARGS_ALLOWED"?err.message:
   "SIE_CONFIG_AUDIT_FAILED";
 console.error(code);process.exitCode=2;
}
module.exports={main};
