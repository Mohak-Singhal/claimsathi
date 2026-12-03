// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline evidence-only reparse: preserves actual SIE model and request IDs.
const fs=require('node:fs'),path=require('node:path');
const {sha256}=require('./benchmark');
const {verifyApproved}=require('./infer-hyperbots');
const {parseHindiInvoiceOcr}=require('./hindi-invoice-parser');
function main(args=process.argv.slice(2)){
 if(args.length!==5)throw Error('Usage: node external-eval/reparse-hyperbots.js MANIFEST.json SOURCE_ROOT ORIGINAL-PREDICTIONS.json ORIGINAL-OCR-PREFIX work/external-eval/UNIQUE-OUTPUT');
 const [manifestPath,root,originalPath,evidencePrefix,output]=args;
 const out=path.resolve(output),work=path.resolve(__dirname,'../work')+path.sep;
 if(!out.startsWith(work))throw Error('Output must stay in work/');
 const target=out+'.json',auditPath=out+'-audit.json';
 if(fs.existsSync(target)||fs.existsSync(auditPath))throw Error('Immutable output already exists');
 const manifest=JSON.parse(fs.readFileSync(manifestPath));verifyApproved(manifest,path.resolve(root));
 const originals=JSON.parse(fs.readFileSync(originalPath));
 if(Object.keys(originals).sort().join(',')!==manifest.documents.map(d=>d.id).sort().join(','))throw Error('Original inference does not cover the pinned manifest');
 const updated={},audit=[];
 const parserSHA=sha256(fs.readFileSync(path.join(__dirname,'hindi-invoice-parser.js')));
 for(const doc of manifest.documents){
  const original=originals[doc.id];if(!original||!['MEASURED','QUALITY_HOLD','PROVIDER_ERROR'].includes(original.status))throw Error('Invalid original inference status');
  if(original.status!=='MEASURED'){updated[doc.id]=original;continue;}
  if(original.model_id!=='lightonai/LightOnOCR-2-1B'||typeof original.request_id!=='string'||!original.request_id)throw Error('Missing actual pinned model/request ID');
  const evidencePath=path.resolve(evidencePrefix+'-'+doc.id+'-ocr.txt');
  if(!evidencePath.startsWith(work))throw Error('OCR evidence must stay in work/');
  const evidence=fs.readFileSync(evidencePath);
  const parsed=parseHindiInvoiceOcr(evidence.toString('utf8'));
  updated[doc.id]={...original,output:{items:parsed.items,stated_total_paise:parsed.stated_total_paise},error_category:null};
  audit.push({id:doc.id,source_sha256:doc.sha256,original_ocr_sha256:sha256(evidence),model_id:original.model_id,request_id:original.request_id,parser_sha256:parserSHA,rows:parsed.items.length,holds:parsed.holds,review_required:true});
 }
 fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
 fs.writeFileSync(target,JSON.stringify(updated,null,2)+'\n',{flag:'wx',mode:0o600});
 fs.writeFileSync(auditPath,JSON.stringify({schema_version:'1.0',kind:'OFFLINE_SAME_OCR_EVIDENCE_REPARSE',source_revision:manifest.source_revision,original_predictions_sha256:sha256(fs.readFileSync(originalPath)),parser_sha256:parserSHA,run:audit},null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({output:target,audit:auditPath,parser_sha256:parserSHA,documents:audit.length,hosted_requests_added:0}));
}
if(require.main===module){try{main();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};
