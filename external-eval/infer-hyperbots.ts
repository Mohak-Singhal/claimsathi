// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Explicit opt-in hosted SIE OCR for four verified publisher-synthetic test images.
// Strict allowlist prevents this script from processing arbitrary or patient-bearing files.
const fs=require('node:fs'),path=require('node:path');
const {validateManifest,sha256,relativeFile}=require('./benchmark');
const {DATASET_REVISION}=require('./hyperbots');
const {createSIEProvider}=require('../src/sie-provider');
const {extractDocument,parseBillText}=require('../src/document-intelligence');
const ALLOWLIST=Object.freeze({
 'hi-0001':'91aabc85d73d276f25258f5eeec50492f5330109ea18af3a83d7c0f54efa3fea',
 'hi-0008':'e59aa8dbcd2192292e0cdc51ac14955dc88ab21724852689fc5160aae1ea762f',
 'hi-0106':'806ea1624f4cdd5f3ae912007481daf317f6988cf2afef1bf8717b529dad7dbe',
 'hi-0120':'229e80488a82bdd4acb7f2659c24aba79eac0cb40fd2195f67dc5dbcc3d23a42',
});
const MODEL='lightonai/LightOnOCR-2-1B';
function verifyApproved(manifest,root){
 validateManifest(manifest,root);
 if(manifest.dataset_id!=='hyperbots_hindi'||manifest.source_registry_id!=='hyperbots_hindi'||manifest.source_revision!==DATASET_REVISION||manifest.processing_authority!=='synthetic_local'||manifest.synthetic_only!==true)throw Error('Not the approved pinned synthetic Hyperbots source');
 if(manifest.documents.length!==4 || manifest.documents.some(d=>ALLOWLIST[d.id]!==d.sha256||d.mime_type!=='image/jpeg'))throw Error('Unrecognized source image checksum or document set; no hosted upload allowed');
 return true;
}
function cleanPrediction(doc,document){
 const parsed=parseBillText(document);
 return {status:document.quality_hold?.status==='RESCAN_REQUIRED'?'QUALITY_HOLD':'MEASURED',
   model_id:document.extraction.engine,request_id:document.usage?.request_id||null,
   latency_ms:document.quality_hold?.status==='RESCAN_REQUIRED'?null:document.latency_ms,
   output:{items:parsed.items.map(i=>({description:i.description,reported_total_paise:i.reported_total_paise})),stated_total_paise:parsed.reconciliation.stated_total_paise??null},
   error_category:null};
}
async function run(args=process.argv.slice(2)){
 if(args.length!==4||args[3]!=='--ack-publisher-synthetic-only')throw Error('Usage: node external-eval/infer-hyperbots.js MANIFEST.json ROOT work/external-eval/UNIQUE-PREFIX --ack-publisher-synthetic-only');
 const [manifestPath,rootArg,prefix]=args,root=path.resolve(rootArg),out=path.resolve(prefix);
 if(!out.startsWith(path.resolve(__dirname,'../work')+path.sep))throw Error('Outputs must stay in work/');
 const manifest=JSON.parse(fs.readFileSync(manifestPath));verifyApproved(manifest,root);
 const inputHash=sha256(fs.readFileSync(manifestPath));
 if(!process.env.SIE_API_KEY && fs.existsSync(path.join(__dirname,'../.env.local')) && process.loadEnvFile)process.loadEnvFile(path.join(__dirname,'../.env.local'));
 if(!process.env.SIE_API_KEY)throw Error('No hosted SIE credentials');
 const base=process.env.SIE_BASE_URL||'https://api.superlinked.com';
 if(new URL(base).origin!=='https://api.superlinked.com')throw Error('Only official hosted SIE allowed');
 const response=await fetch('https://api.superlinked.com/v1/models',{headers:{authorization:'Bearer '+process.env.SIE_API_KEY},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Hosted model catalog unavailable');
 const catalog=await response.json();
 if(!(Array.isArray(catalog.data)?catalog.data:catalog.models||[]).some(x=>x.id===MODEL))throw Error('Pinned OCR model unavailable');
 const provider=createSIEProvider({env:{...process.env,SIE_BASE_URL:base,SIE_OCR_IMAGE_MODEL:MODEL}}),predictions={};
 fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700});
 if(fs.existsSync(out+'.json'))throw Error('Immutable output exists');
 try{
  for(const doc of manifest.documents){
   const bytes=fs.readFileSync(relativeFile(root,doc.path));
   console.log(JSON.stringify({event:'starting',id:doc.id,sha256:doc.sha256}));
   const checkpoint=out+'-'+doc.id+'.json';if(fs.existsSync(checkpoint))throw Error('Checkpoint already exists');
   let result;
   try{
    const extracted=await extractDocument({id:doc.id,filename:path.basename(doc.path),mimeType:doc.mime_type,buffer:bytes,provider,expectedPageCount:1});
    result=cleanPrediction(doc,extracted);
    // Preserve original OCR evidence locally, not in aggregate reports.
    fs.writeFileSync(out+'-'+doc.id+'-ocr.txt',extracted.pages.map(p=>p.text).join('\f'),{flag:'wx',mode:0o600});
   }catch(e){result={status:'PROVIDER_ERROR',model_id:MODEL,request_id:null,latency_ms:null,error_category:'provider',error_name:/^[A-Za-z][A-Za-z0-9]{0,40}$/.test(e?.name||'')?e.name:'Error'};}
   predictions[doc.id]=result;
   fs.writeFileSync(checkpoint,JSON.stringify({id:doc.id,model_id:MODEL,manifest_sha256:inputHash,prediction:result},null,2)+'\n',{flag:'wx',mode:0o600});
   console.log(JSON.stringify({event:'complete',id:doc.id,status:result.status,request_id:result.request_id,latency_ms:result.latency_ms}));
  }
  fs.writeFileSync(out+'.json',JSON.stringify(predictions,null,2)+'\n',{flag:'wx',mode:0o600});
  return predictions;
 }finally{await provider.close();}
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={ALLOWLIST,MODEL,verifyApproved,cleanPrediction,run};
