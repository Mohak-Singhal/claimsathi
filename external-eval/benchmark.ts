// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline, consent-gated evaluation. No external calls or sensitive text in reports.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { extractionMetrics } = require('../src/phase5a-ocr-evaluation');
const CATEGORIES = Object.freeze(['real_clinical','medical_ocr','indian_invoice','synthetic_hospital_bill']);
const INVOICE_FIELDS = Object.freeze(['description','reported_total_paise']);
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const safeId = s => typeof s === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(s);
function validMetric(tp,fp,fn) {
  const precision = tp + fp ? tp / (tp + fp) : 0;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  return { tp, fp, fn, precision, recall, f1: precision + recall ? 2*precision*recall/(precision+recall) : 0 };
}
function relativeFile(root, file) {
  if (typeof file !== 'string' || !file || path.isAbsolute(file)) throw Error('Unsafe relative dataset path');
  const resolved = path.resolve(root, file), rel = path.relative(root, resolved);
  if (!rel || rel === '..' || rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) throw Error('Dataset path escapes root');
  const rootReal = fs.realpathSync(root), actual = fs.realpathSync(resolved);
  if (actual !== rootReal && !actual.startsWith(rootReal + path.sep)) throw Error('Symlink escapes dataset root');
  if (!fs.statSync(actual).isFile()) throw Error('Dataset path is not a file');
  return actual;
}
const money = v => typeof v === 'string' && /^(0|[1-9]\d*)$/.test(v) && BigInt(v) <= BigInt(Number.MAX_SAFE_INTEGER);
function validateManifest(manifest, root) {
  if (manifest?.schema_version !== '1.0' || !CATEGORIES.includes(manifest.benchmark) || !safeId(manifest.dataset_id) || !Array.isArray(manifest.documents) || !manifest.documents.length) throw Error('Invalid external benchmark manifest');
  if (!['authorized_local','authorized_hosted','synthetic_local'].includes(manifest.processing_authority) || !safeId(manifest.source_registry_id) || typeof manifest.source_revision !== 'string' || !manifest.source_revision.trim()) throw Error('Missing source provenance or processing authority');
  if (manifest.processing_authority !== 'synthetic_local' && (!manifest.authorization_reference || !manifest.authorization_scope)) throw Error('Non-synthetic processing requires documented authorization and scope');
  if (manifest.processing_authority === 'authorized_hosted' && (!manifest.hosted_approval_reference || !manifest.hosted_approval_scope)) throw Error('Hosted processing requires documented approval and scope');
  if (manifest.processing_authority === 'synthetic_local' && !manifest.synthetic_only) throw Error('Synthetic authorization requires exclusively synthetic provenance');
  const ids = new Set(), hashes = new Set(), groups = new Map();
  for (const doc of manifest.documents) {
    if (!safeId(doc?.id) || ids.has(doc.id)) throw Error('Missing or duplicate document ID');
    ids.add(doc.id);
    if (!['development','holdout'].includes(doc.split) || !safeId(doc.group_id)) throw Error('Document requires split and leakage group');
    if (groups.has(doc.group_id) && groups.get(doc.group_id) !== doc.split) throw Error('Leakage group crosses development and holdout');
    groups.set(doc.group_id, doc.split);
    if (!/^[a-f0-9]{64}$/.test(doc.sha256 || '')) throw Error('Missing SHA-256 digest');
    const actual = sha256(fs.readFileSync(relativeFile(root, doc.path)));
    if (actual !== doc.sha256) throw Error('Source integrity mismatch: '+doc.id);
    if (hashes.has(actual)) throw Error('Duplicate source file content');
    hashes.add(actual);
    if (!['image/png','image/jpeg','image/tiff','application/pdf','text/plain'].includes(doc.mime_type)) throw Error('Unsupported MIME type');
    if (!['labelled','unlabelled','rejected'].includes(doc.annotation_status)) throw Error('Missing annotation status');
    if (doc.annotation_status === 'labelled') {
      if (!doc.reference || typeof doc.reference !== 'object' || Array.isArray(doc.reference)) throw Error('Missing reference labels');
      if (manifest.benchmark === 'medical_ocr' && typeof doc.reference.text !== 'string') throw Error('Missing OCR transcript');
      if (manifest.benchmark === 'real_clinical' && (!doc.reference.fields || typeof doc.reference.fields !== 'object' || Array.isArray(doc.reference.fields) || !Object.keys(doc.reference.fields).length || Object.values(doc.reference.fields).some(v=>v===null || !['string','number','boolean'].includes(typeof v)))) throw Error('Missing clinical field labels');
      if (['indian_invoice','synthetic_hospital_bill'].includes(manifest.benchmark)) {
        if (!Array.isArray(doc.reference.items) || !doc.reference.items.every(x => x && typeof x.description === 'string' && x.description.trim() && money(x.reported_total_paise))) throw Error('Missing invoice row annotations');
        if (!money(doc.reference.stated_total_paise)) throw Error('Missing integer-paise document total');
      }
    }
    if (doc.annotation_status !== 'labelled' && doc.reference) throw Error('Unlabelled/rejected document must not carry reference labels');
  }
  return true;
}
function editDistance(a,b) {
  let prev = Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++) { const next=[i]; for(let j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1)); prev=next; }
  return prev[b.length];
}
function stratumMetric(ref,pred) {
  const a=Array.from(ref),b=Array.from(pred);
  const refWords=ref.trim()?ref.trim().split(/\s+/u):[],predWords=pred.trim()?pred.trim().split(/\s+/u):[];
  return { character_errors:editDistance(a,b),reference_characters:a.length,word_errors:editDistance(refWords,predWords),reference_words:refWords.length };
}
function scalarFields(reference, predicted) {
  const expected=Object.entries(reference), actual=predicted && typeof predicted==='object' && !Array.isArray(predicted)?predicted:{};
  let tp=0,fp=0,fn=0;
  for(const [key,val] of expected){if (!(key in actual)) fn++; else if (String(actual[key])===String(val))tp++;else {fp++;fn++;}}
  for(const key of Object.keys(actual)) if (!(key in reference)) fp++;
  return validMetric(tp,fp,fn);
}
function evaluate(manifest, predictions, {split='development'}={}) {
  if (!['development','holdout'].includes(split)) throw Error('Invalid evaluation split');
  if (!predictions || typeof predictions !== 'object' || Array.isArray(predictions)) throw Error('Predictions must be keyed by document ID');
  const ids=new Set(manifest.documents.map(x=>x.id));
  if(Object.keys(predictions).some(id=>!ids.has(id))) throw Error('Prediction for unknown document');
  const docs=manifest.documents.filter(x=>x.split===split);
  const totals={population:docs.length,labelled:0,unlabelled:0,rejected:0,missing_predictions:0,provider_errors:0,quality_holds:0,measured:0,exact_financial_totals:0,exact_item_sums:0};
  const rows=[], aggregates={tp:0,fp:0,fn:0},ocr={character_errors:0,reference_characters:0,word_errors:0,reference_words:0},latencies=[];
  for(const doc of docs){
    const pred=predictions[doc.id], status=pred?.status || 'MISSING_PREDICTION';
    if(!['MEASURED','PROVIDER_ERROR','QUALITY_HOLD','MISSING_PREDICTION'].includes(status))throw Error('Invalid prediction status');
    if(status==='MEASURED' && (!pred || typeof pred.output!=='object' || pred.output===null || Array.isArray(pred.output))) throw Error('Measured result requires structured output');
    if(status==='MEASURED' && manifest.benchmark==='medical_ocr' && typeof pred.output.text!=='string') throw Error('Measured OCR requires string text');
    if(status==='MEASURED' && manifest.benchmark==='real_clinical' && (!pred.output.fields || typeof pred.output.fields!=='object' || Array.isArray(pred.output.fields))) throw Error('Measured clinical extraction requires field map');
    if(status==='MEASURED' && ['indian_invoice','synthetic_hospital_bill'].includes(manifest.benchmark) && (!Array.isArray(pred.output.items) || pred.output.items.some(x=>!x || typeof x.description!=='string' || (x.reported_total_paise!==undefined && !money(x.reported_total_paise))))) throw Error('Measured invoice requires typed rows');
    if(pred?.latency_ms != null && (!Number.isFinite(pred.latency_ms) || pred.latency_ms<0))throw Error('Invalid latency');
    const row={ id:doc.id,split,status,annotation_status:doc.annotation_status,source_sha256:doc.sha256,model_id:typeof pred?.model_id==='string'?pred.model_id:null,request_id:typeof pred?.request_id==='string'?pred.request_id:null,latency_ms:pred?.latency_ms??null,error_category:['recognition','layout','table_reconstruction','structured_extraction','arithmetic','provider','unknown'].includes(pred?.error_category)?pred.error_category:null};
    if(doc.annotation_status==='labelled') totals.labelled++; else totals[doc.annotation_status]++;
    if(status==='MISSING_PREDICTION')totals.missing_predictions++;
    if(status==='PROVIDER_ERROR')totals.provider_errors++;
    if(status==='QUALITY_HOLD')totals.quality_holds++;
    if(status==='MEASURED'){totals.measured++;if(pred.latency_ms!=null)latencies.push(pred.latency_ms);}
    if(doc.annotation_status==='labelled') {
      if(manifest.benchmark==='medical_ocr') {
        const m=stratumMetric(doc.reference.text,status==='MEASURED'?String(pred.output.text??''):'');
        Object.assign(row,m);for(const k of Object.keys(ocr))ocr[k]+=m[k];
      }else if(manifest.benchmark==='real_clinical'){
        const m=scalarFields(doc.reference.fields,status==='MEASURED'?pred.output.fields:{});
        row.fields=m;for(const k of ['tp','fp','fn'])aggregates[k]+=m[k];
      } else {
        const actual=status==='MEASURED'&&Array.isArray(pred.output.items)?pred.output.items:[];
        const m=extractionMetrics(doc.reference.items,actual);
        row.fields=Object.fromEntries(INVOICE_FIELDS.map(field=>[field,m[field]]));
        for(const field of Object.values(row.fields))for(const k of ['true_positive','false_positive','false_negative'])aggregates[k==='true_positive'?'tp':k==='false_positive'?'fp':'fn']+=field[k];
        const stated=status==='MEASURED' ? pred.output.stated_total_paise : null;
        row.stated_total_exact=stated===doc.reference.stated_total_paise;
        const sum=status==='MEASURED' && actual.every(i=>money(i.reported_total_paise))?actual.reduce((a,i)=>a+BigInt(i.reported_total_paise),0n).toString():null;
        const expectedSum=doc.reference.items.reduce((a,i)=>a+BigInt(i.reported_total_paise),0n).toString();
        row.item_sum_exact=sum===expectedSum;
        if(row.stated_total_exact)totals.exact_financial_totals++;
        if(row.item_sum_exact)totals.exact_item_sums++;
      }
    }
    rows.push(row);
  }
  const ordered=latencies.sort((a,b)=>a-b),pct=p=>ordered.length?ordered[Math.ceil(p*ordered.length)-1]:null;
  return { schema_version:'1.0',benchmark:manifest.benchmark,dataset_id:manifest.dataset_id,source_revision:manifest.source_revision,split,population:totals,document_coverage:docs.length?totals.measured/docs.length:null,labelled_coverage:totals.labelled?rows.filter(x=>x.annotation_status==='labelled'&&x.status==='MEASURED').length/totals.labelled:null,fields:manifest.benchmark==='medical_ocr'?null:validMetric(aggregates.tp,aggregates.fp,aggregates.fn),evaluated_field_names: ['indian_invoice','synthetic_hospital_bill'].includes(manifest.benchmark)?INVOICE_FIELDS:manifest.benchmark==='real_clinical'?'per-document-explicit-fields':[],ocr:manifest.benchmark==='medical_ocr'?{...ocr,cer:ocr.reference_characters?ocr.character_errors/ocr.reference_characters:null,wer:ocr.reference_words?ocr.word_errors/ocr.reference_words:null}:null,latency_ms:{p50:pct(.5),p95:pct(.95),max:ordered.at(-1)??null},rows};
}
module.exports={CATEGORIES,INVOICE_FIELDS,sha256,validateManifest,evaluate,editDistance,relativeFile};
