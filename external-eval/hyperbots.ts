// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Offline importer for publisher-declared synthetic Hyperbots tax_invoice images.
// Labels are mapped from explicit normalized publisher fields, never OCR guesses.
const fs=require('node:fs');
const path=require('node:path');
const {sha256,validateManifest,relativeFile}=require('./benchmark');
const DATASET_REVISION='a4e1ae227ca8044a7269680239ed8a359f417a14';
function rupeesToPaise(value){
  const text=typeof value==='string'?value:typeof value==='number' && Number.isFinite(value)?String(value):'';
  if(!/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text))throw Error('Publisher amount is not explicit INR decimal: '+typeof value);
  const [whole,fraction='']=text.split('.');const cents=BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2));
  if(cents>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Monetary label exceeds safe integer-paise range');
  return cents.toString();
}
function normalizeRecord(row){
  if(!row||row.doc_type!=='tax_invoice'||!/^hi-\d{4}(?:-clean)?$/.test(row.id||''))throw Error('Not a supported synthetic tax invoice');
  if(!/^hi-\d{4}(?:-clean)?\.jpg$/.test(row.file_name||''))throw Error('Invalid image file name');
  const labels=typeof row.labels==='string'?JSON.parse(row.labels):row.labels;
  if(!labels || !Array.isArray(labels.line_items) || !labels.line_items.length)throw Error('Missing publisher line item labels');
  const totals=Array.isArray(row.fields)?row.fields.filter(x=>x.key==='grand_total'):[];
  if(totals.length!==1||typeof totals[0].value_normalized!=='string')throw Error('Missing normalized printed grand total');
  const items=labels.line_items.map(item=>({
    description:typeof item?.description==='string'&&item.description.trim()?item.description:(()=>{throw Error('Missing publisher item description')})(),
    // This field is the *taxable line value*, not a gross item total inclusive of GST.
    reported_total_paise:rupeesToPaise(item.taxable_value),
  }));
  if(rupeesToPaise(labels.grand_total)!==rupeesToPaise(totals[0].value_normalized))throw Error('Publisher grand total labels disagree');
  return {reference:{items,stated_total_paise:rupeesToPaise(totals[0].value_normalized)},
    group_id:row.pair_id && /^[a-zA-Z0-9._-]+$/.test(row.pair_id)?row.pair_id:row.id.replace(/-clean$/,''),
    copy_condition:row.copy_condition||'unknown',financial_label_semantics:'taxable_line_value_excludes_GST;grand_total_includes_GST_and_rounding'};
}
function buildManifest({rows,imageRoot,selected,splitById}){
  if(!Array.isArray(rows)||!Array.isArray(selected)||!selected.length||!splitById||typeof splitById!=='object')throw Error('Explicit input rows, selection and splits required');
  const byId=new Map();for(const row of rows){if(byId.has(row.id))throw Error('Duplicate source metadata IDs');byId.set(row.id,row);}
  const documents=[], seen=new Set();
  for(const id of selected){
    if(seen.has(id))throw Error('Duplicate selected document');seen.add(id);
    const row=byId.get(id);if(!row)throw Error('Selected document missing from metadata');
    const mapped=normalizeRecord(row);
    const file=relativeFile(path.resolve(imageRoot),row.file_name);
    documents.push({id,path:row.file_name,sha256:sha256(fs.readFileSync(file)),mime_type:'image/jpeg',split:splitById[id],group_id:mapped.group_id,annotation_status:'labelled',reference:mapped.reference,quality_stratum:mapped.copy_condition,financial_label_semantics:mapped.financial_label_semantics});
  }
  const manifest={schema_version:'1.0',benchmark:'indian_invoice',dataset_id:'hyperbots_hindi',source_registry_id:'hyperbots_hindi',source_revision:DATASET_REVISION,processing_authority:'synthetic_local',synthetic_only:true,documents};
  validateManifest(manifest,path.resolve(imageRoot));
  return manifest;
}
module.exports={DATASET_REVISION,rupeesToPaise,normalizeRecord,buildManifest};
