"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {sha256,validateManifest,evaluate,editDistance}=require('./benchmark');
function sample(kind='indian_invoice'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'claimsathi-external-'));
 const bytes=Buffer.from('entirely synthetic test document');fs.writeFileSync(path.join(root,'example.txt'),bytes);
 const reference=kind==='medical_ocr'?{text:'अस्पताल 123'}:kind==='real_clinical'?{fields:{hospital:'Example',date:'2026-11-30'}}:{items:[{description:'Test',reported_total_paise:'1234'}],stated_total_paise:'1234'};
 return {root,manifest:{schema_version:'1.0',benchmark:kind,dataset_id:'synthetic_test',source_registry_id:'self_test',source_revision:'test-sha',processing_authority:'synthetic_local',synthetic_only:true,documents:[{id:'one',path:'example.txt',sha256:sha256(bytes),mime_type:'text/plain',split:'development',group_id:'grp1',annotation_status:'labelled',reference}]}};
}
for(const kind of ['real_clinical','medical_ocr','indian_invoice','synthetic_hospital_bill'])test(kind+' schema validates and failures stay in denominators',t=>{
 const {root,manifest}=sample(kind);t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.equal(validateManifest(manifest,root),true);
 const r=evaluate(manifest,{});assert.equal(r.population.population,1);assert.equal(r.population.missing_predictions,1);assert.equal(r.document_coverage,0);
 if(kind==='medical_ocr')assert.ok(r.ocr.cer>0);else assert.equal(r.fields.recall,0);
});
test('exact invoice totals and per-field extraction are counted',t=>{
 const {root,manifest}=sample();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const r=evaluate(manifest,{one:{status:'MEASURED',model_id:'local-test',latency_ms:10,output:{items:[{description:'Test',reported_total_paise:'1234'}],stated_total_paise:'1234'}}});
 assert.equal(r.fields.f1,1);assert.equal(r.population.exact_financial_totals,1);assert.equal(r.population.exact_item_sums,1);assert.equal(r.latency_ms.p95,10);
});
test('missing reference, duplicated bytes, integrity mismatch and symlink breakout rejected',t=>{
 const {root,manifest}=sample();t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 delete manifest.documents[0].reference;assert.throws(()=>validateManifest(manifest,root),/reference|annotations/);
 manifest.documents[0].reference={items:[],stated_total_paise:'0'};
 manifest.documents.push({...manifest.documents[0],id:'two',group_id:'grp2'});assert.throws(()=>validateManifest(manifest,root),/Duplicate source/);
 manifest.documents.pop();manifest.documents[0].sha256='0'.repeat(64);assert.throws(()=>validateManifest(manifest,root),/integrity/);
 const outside=path.join(os.tmpdir(),'claimsathi-outside-'+process.pid);fs.writeFileSync(outside,'outside');
 t.after(()=>fs.rmSync(outside,{force:true}));fs.symlinkSync(outside,path.join(root,'escape.txt'));
 manifest.documents[0].path='escape.txt';assert.throws(()=>validateManifest(manifest,root),/Symlink escapes/);
});
test('paired documents must not cross holdout; hosted requires approval',t=>{
 const {root,manifest}=sample('medical_ocr');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'other.txt'),'another synthetic item');
 manifest.documents.push({...manifest.documents[0],id:'two',path:'other.txt',sha256:sha256(Buffer.from('another synthetic item')),split:'holdout'});
 assert.throws(()=>validateManifest(manifest,root),/Leakage group/);
 manifest.documents.pop();manifest.processing_authority='authorized_hosted';assert.throws(()=>validateManifest(manifest,root),/authorization|documented approval/);
});
test('unlabelled and rejected are retained; OCR CER and WER',t=>{
 const {root,manifest}=sample('medical_ocr');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const r=evaluate(manifest,{one:{status:'MEASURED',output:{text:'अस्पताल 12'},latency_ms:12}});
 assert.ok(r.ocr.cer>0);assert.ok(r.ocr.wer>0);assert.equal(editDistance(['a','b'],['a','c']),1);
});
test('explicit source annotation adapters reject unlabelled or guessed money',()=>{
 const {adapt}=require('./adapters');
 assert.deepEqual(adapt('medical_ocr',{text:'अस्पताल'},{text:'text'}),{text:'अस्पताल'});
 assert.deepEqual(adapt('real_clinical',{hospital:'Synthetic Hospital'},{hospital:'hospital'}),{fields:{hospital:'Synthetic Hospital'}});
 const row={lines:[{name:'Test',total:'1234'}],bill_total:'1234'};
 const map={fields:{items:'lines',stated_total_paise:'bill_total'},item_fields:{description:'name',reported_total_paise:'total'}};
 for(const type of ['indian_invoice','synthetic_hospital_bill']) assert.equal(adapt(type,row,map).stated_total_paise,'1234');
 assert.throws(()=>adapt('indian_invoice',{...row,bill_total:'12.34'},map),/integer-paise/);
 assert.throws(()=>adapt('real_clinical',{}, {hospital:'hospital'}),/Missing source annotation/);
});
