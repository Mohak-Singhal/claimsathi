// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Explicit annotation adapters. No guessed financial/clinical values or implicit downloads.
const {CATEGORIES}=require('./benchmark');
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function nonblank(v,label){if(typeof v!=='string'||!v.trim())throw Error('Missing '+label);return v;}
function mapFields(source,mapping){
 if(!isRecord(source)||!isRecord(mapping)||!Object.keys(mapping).length)throw Error('Explicit field mapping required');
 const out={};for(const [target,key] of Object.entries(mapping)){
   if(typeof key!=='string'||!(key in source)||source[key]===null||source[key]===undefined)throw Error('Missing source annotation for '+target);
   if(['object','function'].includes(typeof source[key]))throw Error('Scalar clinical label required');
   out[target]=String(source[key]);
 }return out;
}
const PAISA=/^(0|[1-9]\d*)$/;
function mapMoney(v,label){if(typeof v!=='string'||!PAISA.test(v))throw Error('Explicit integer-paise label required: '+label);return v;}
function invoice(source,config){
 if(!isRecord(source)||!isRecord(config)||!isRecord(config.fields)||!isRecord(config.item_fields))throw Error('Explicit invoice mapping required');
 const get=(obj,key,label)=>{const name=nonblank(key,label);if(!(name in obj)||obj[name]===undefined||obj[name]===null)throw Error('Missing '+label);return obj[name];};
 const rows=get(source,config.fields.items,'items');if(!Array.isArray(rows))throw Error('Invoice rows must be an array');
 const items=rows.map((row,i)=>{
   if(!isRecord(row))throw Error('Invalid source row');
   const description=get(row,config.item_fields.description,'description');
   return {description:nonblank(description,'row description'),reported_total_paise:mapMoney(get(row,config.item_fields.reported_total_paise,'row total'),'row total')};
 });
 return {items,stated_total_paise:mapMoney(get(source,config.fields.stated_total_paise,'stated total'),'stated total')};
}
const adapters=Object.freeze({
 real_clinical:(annotation,mapping)=>({fields:mapFields(annotation,mapping)}),
 medical_ocr:(annotation,mapping)=>({text:nonblank(annotation?.[nonblank(mapping?.text,'transcription mapping')],'transcription label')}),
 indian_invoice:invoice,
 synthetic_hospital_bill:invoice,
});
function adapt(benchmark,annotation,mapping){if(!CATEGORIES.includes(benchmark))throw Error('Unknown benchmark');return adapters[benchmark](annotation,mapping);}
module.exports={adapt,adapters};
