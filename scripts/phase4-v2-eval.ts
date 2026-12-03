// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Usage: node scripts/phase4-v2-eval.js freeze|infer|score <files...>
// Separate AI judge annotations must be fully committed before hosted inference.
// Output files are new-only, private and never overwritten.
const fs=require("node:fs");
const path=require("node:path");
const {createSIEProvider}=require("../src/sie-provider");
const {freezeV2,verifyV2,inferV2,scoreV2}=require("../src/phase4-v2-benchmark");
const read=x=>JSON.parse(fs.readFileSync(x,"utf8"));
function saveNew(target,obj){
  const f=path.resolve(target);
  if(fs.existsSync(f))throw Error("Refusing to overwrite frozen v2 artifact");
  fs.writeFileSync(f,JSON.stringify(obj,null,2)+"\n",{flag:"wx",mode:0o600});
}
function separate(xs){
  if(xs.some(x=>!x) ||new Set(xs.map(x=>path.resolve(x))).size!==xs.length)
    throw Error("Distinct input and output paths required");
}
async function main(){
  const [mode,...files]=process.argv.slice(2);
  if(mode==="freeze"&&files.length===3){
    separate(files);saveNew(files[2],freezeV2(read(files[0]),read(files[1])));
    console.log("PHASE4_V2_FROZEN_NO_GOLD_IN_INFERENCE");
  }else if(mode==="infer"&&files.length===2){
    separate(files);const frozen=read(files[0]);verifyV2(frozen);
    if(fs.existsSync(files[1]))throw Error("Inference output already exists");
    const env={...process.env,SIE_EMBEDDING_MODEL:frozen.model_ids.embedding,
      SIE_RERANKER_MODEL:frozen.model_ids.reranker};
    const provider=createSIEProvider({env,rankedShortlistSize:frozen.config.ranked_shortlist_size});
    const status=await provider.status();
    if(status.mode!=="hosted-sie"||!status.ready)
      throw Error("Real hosted SIE required");
    const predictions=await inferV2(frozen,provider);
    saveNew(files[1],predictions);
    const failures=predictions.queries.filter(x=>x.error).length;
    console.log("HOSTED_V2_INFERENCE",predictions.queries.length,"failures",failures);
    if(failures)process.exitCode=2;
  }else if(mode==="score"&&files.length===4){
    separate(files);
    const result=scoreV2(read(files[0]),read(files[1]),read(files[2]));
    saveNew(files[3],result);
    console.log("AI_JUDGE_ONLY_RAW",result.raw_reranker_correct+"/"+result.cases,
      "HYBRID",result.hybrid_correct+"/"+result.cases,
      "NUMERIC_95",result.hybrid_numerical_95_met,
      "QUALIFIED",result.qualified_phase4_accepted);
    if(result.hosted_request_failures)process.exitCode=2;
  }else throw Error("Usage: freeze <manifest> <ai-annotations> <new-frozen> | infer <frozen> <new-predictions> | score <frozen> <predictions> <ai-annotations> <new-score>");
}
main().catch(e=>{console.error("V2_ERROR",String(e.message||e).slice(0,220));process.exitCode=2;});
