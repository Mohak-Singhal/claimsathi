"use strict";
/* Deterministic clean-checkout tests.
 * An ordinary Git checkout must never need ignored real-patient images,
 * private model responses, historical invoices, or external SIE calls.
 * Excluded provenance tests remain in "npm test" and MUST run where the
 * associated restricted, immutable evidence archive is mounted.
 */
const {spawnSync}=require("node:child_process");
const EXCLUDED=Object.freeze([
 "test-ocr-phase1-discovery.js",
 "test-ocr-phase1-hosted.js",
 "test-ocr-phase1-production-gate.js"
]);
function portableCommand(scripts){
 const command=scripts?.test;
 if(typeof command!=="string"||
    !/^node scripts\/run-with-canonical-tmp\.js --test --test-concurrency=1 /.test(command))
   throw Error("PORTABLE_TEST_SCRIPT_CONTRACT_CHANGED");
 const args=command.trim().split(/\s+/).slice(1);
 const removed=[];
 const kept=args.filter(arg=>{
  if(EXCLUDED.includes(arg)){removed.push(arg);return false;}
  return true;
 });
 if(removed.length!==EXCLUDED.length||kept.filter(x=>/^test-.*\.js$/.test(x)).length<50)
  throw Error("PORTABLE_EVIDENCE_TEST_SELECTION_INVALID");
 return {args:kept,excluded:removed,
  test_count:kept.filter(x=>/^test-.*\.js$/.test(x)).length};
}
function main(){
 const selected=portableCommand(require("../package.json").scripts);
 console.log("PORTABLE_TEST_SUITE",JSON.stringify({
  files:selected.test_count,
  excluded_historical_evidence_replays:selected.excluded,
  private_historical_evidence_required:false,
  hosted_sie_calls_initiated_by_runner:false
 }));
 const result=spawnSync(process.execPath,selected.args,{
  stdio:"inherit",cwd:require("node:path").resolve(__dirname,".."),
  env:process.env
 });
 process.exitCode=result.status===0?0:1;
}
if(require.main===module)try{main()}catch(e){
 console.error("PORTABLE_TEST_SUITE_ERROR",
  /^[A-Z0-9_]{6,100}$/.test(e?.message||"")?e.message:"PORTABLE_TEST_CONFIG_ERROR");
 process.exitCode=1;
}
module.exports={portableCommand,EXCLUDED};
