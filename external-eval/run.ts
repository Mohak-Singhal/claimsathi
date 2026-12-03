// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// No network, model inference or document text output. Input paths must be explicitly provided.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {validateManifest,evaluate,sha256}=require('./benchmark');
function main(args=process.argv.slice(2)){
  if(args.length!==4)throw Error('Usage: node external-eval/run.js MANIFEST.json ROOT PREDICTIONS.json work/external-eval/UNIQUE-RUN');
  const [manifestPath,root,predictionPath,prefix]=args;
  const out=path.resolve(prefix), work=path.resolve(__dirname,'../work')+path.sep;
  if(!out.startsWith(work))throw Error('Output must be inside ignored work/');
  const files=[out+'.json',out+'.md'];
  if(files.some(x=>fs.existsSync(x)))throw Error('Immutable report already exists');
  const manifestBytes=fs.readFileSync(manifestPath),predictionBytes=fs.readFileSync(predictionPath);
  const manifest=JSON.parse(manifestBytes),predictions=JSON.parse(predictionBytes);
  validateManifest(manifest,path.resolve(root));
  const results=['development','holdout'].map(split=>evaluate(manifest,predictions,{split}));
  const payload={schema_version:'1.0',kind:'OFFLINE_PREDICTIONS_EVALUATION_NOT_INDEPENDENT_VALIDATION',input_integrity:{manifest_sha256:sha256(manifestBytes),predictions_sha256:sha256(predictionBytes)},source_registry_id:manifest.source_registry_id,processing_authority:manifest.processing_authority,results};
  const markdown=['# External OCR benchmark — offline results','',`Benchmark: ${manifest.benchmark}; source: ${manifest.dataset_id} @ ${manifest.source_revision}`,'','No hosted requests were made by this runner. Model IDs and request IDs are reproduced only if provided in prediction records. This is not independent production validation.','', '| Split | Population | Measured | Missing | Errors | Holds | Field F1 | CER | WER | Exact totals |','|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',...results.map(r=>`| ${r.split} | ${r.population.population} | ${r.population.measured} | ${r.population.missing_predictions} | ${r.population.provider_errors} | ${r.population.quality_holds} | ${r.fields?.f1??'N/A'} | ${r.ocr?.cer??'N/A'} | ${r.ocr?.wer??'N/A'} | ${r.population.exact_financial_totals}/${r.population.labelled} |`),'','All denominators retain rejected, missing and quality-held inputs. Missing annotation labels are not scored as correct.'];
  fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
  // Exclusive creation: never overwrite benchmark evidence.
  fs.writeFileSync(files[0],JSON.stringify(payload,null,2)+'\n',{flag:'wx',mode:0o600});
  fs.writeFileSync(files[1],markdown.join('\n')+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({reports:files,benchmark:manifest.benchmark,development:results[0].population,holdout:results[1].population}));
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};
