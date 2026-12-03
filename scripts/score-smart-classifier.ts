#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const fs=require("node:fs"),path=require("node:path");
const {scoreModel}=require("../src/smart-classifier-benchmark");
const args=process.argv.slice(2);
const value=flag=>{const i=args.indexOf(flag);return i<0?null:args[i+1]||null;};
function load(file){
 const target=path.resolve(file),stats=fs.lstatSync(target);
 if(!stats.isFile()||stats.isSymbolicLink())throw Error("BENCHMARK_SOURCE_NOT_REGULAR_FILE");
 return JSON.parse(fs.readFileSync(target,"utf8"));
}
try{
 const datasetFile=value("--dataset")||path.resolve(__dirname,"../data/evals/insurance-intelligence/expense-heldout.json");
 const dataset=load(datasetFile);
 const predictionsFile=value("--predictions");
 const result=scoreModel(dataset,predictionsFile?load(predictionsFile):null);
 const output={protocol:"CLAIMSATHI_SMART_CLASSIFIER_OFFLINE_EVALUATION_V1",
  evaluated_at:new Date().toISOString(),model_predictions_provided:Boolean(predictionsFile),
  gold_file_kind:"historical_synthetic_labels_not_fresh_blind",result};
 const target=value("--output");
 if(target){
  const file=path.resolve(target);
  fs.writeFileSync(file,JSON.stringify(output,null,2)+"\n",{flag:"wx",mode:0o600});
  console.log("OFFLINE_BENCHMARK_REPORT",file,"STATUS",result.status);
 }else console.log(JSON.stringify(output,null,2));
}catch(error){
 console.error("BENCHMARK_FAILED",error.message);
 process.exitCode=2;
}
