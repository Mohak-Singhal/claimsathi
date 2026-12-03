// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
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
test('invoice accuracy counts only explicitly annotated fields',t=>{
 const {root,manifest}=sample('indian_invoice');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const predictions={one:{status:'MEASURED',output:{items:[{description:'Test',reported_total_paise:'1234',quantity:77,unit_price_paise:'999999'}],stated_total_paise:'1234'}}};
 const r=evaluate(manifest,predictions);
 assert.deepEqual(r.evaluated_field_names,['description','reported_total_paise']);
 assert.equal(r.fields.tp,2);assert.equal(r.fields.fp,0);assert.equal(r.fields.fn,0);
 assert.deepEqual(Object.keys(r.rows[0].fields),['description','reported_total_paise']);
});
test('malformed measured OCR and invoice outputs fail closed',t=>{
 const x=sample('medical_ocr');t.after(()=>fs.rmSync(x.root,{recursive:true,force:true}));
 assert.throws(()=>evaluate(x.manifest,{one:{status:'MEASURED',output:{text:123}}}),/string text/);
 const y=sample('indian_invoice');t.after(()=>fs.rmSync(y.root,{recursive:true,force:true}));
 assert.throws(()=>evaluate(y.manifest,{one:{status:'MEASURED',output:{items:[{description:'Test',reported_total_paise:12.34}]}}}),/typed rows/);
});
test('zero-item annotated invoice has a valid exact zero sum without inventing totals',t=>{
 const {root,manifest}=sample('synthetic_hospital_bill');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 manifest.documents[0].reference={items:[],stated_total_paise:'0'};
 const r=evaluate(manifest,{one:{status:'MEASURED',output:{items:[],stated_total_paise:'0'}}});
 assert.equal(r.population.exact_item_sums,1);assert.equal(r.population.exact_financial_totals,1);
});
test('publisher synthetic invoice importer uses exact INR decimals, rejects unknowns',t=>{
 const {rupeesToPaise,normalizeRecord,buildManifest}=require('./hyperbots');
 assert.equal(rupeesToPaise('1.20'),'120');assert.equal(rupeesToPaise(116.26),'11626');
 assert.throws(()=>rupeesToPaise('₹ 1,20.00'),/explicit INR/);
 assert.throws(()=>rupeesToPaise('1.239'),/explicit INR/);
 const row={id:'hi-0001',file_name:'hi-0001.jpg',doc_type:'tax_invoice',labels:JSON.stringify({grand_total:12.5,line_items:[{description:'Synthetic',taxable_value:10.5}]}),fields:[{key:'grand_total',value_normalized:'12.50'}]};
 const mapped=normalizeRecord(row);
 assert.equal(mapped.reference.items[0].reported_total_paise,'1050');
 assert.equal(mapped.reference.stated_total_paise,'1250');
 assert.match(mapped.financial_label_semantics,/excludes_GST/);
 assert.throws(()=>normalizeRecord({...row,labels:JSON.stringify({grand_total:12.51,line_items:[{description:'Synthetic',taxable_value:10.5}]})}),/disagree/);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'claimsathi-hyperbots-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'hi-0001.jpg'),'synthetic fixture image placeholder');
 assert.equal(buildManifest({rows:[row],imageRoot:root,selected:['hi-0001'],splitById:{'hi-0001':'development'}}).documents.length,1);
 assert.throws(()=>buildManifest({rows:[row],imageRoot:root,selected:['hi-0001','hi-0001'],splitById:{'hi-0001':'development'}}),/Duplicate selected/);
});
test('hosted synthetic inference allowlist refuses arbitrary/patient-source manifests',t=>{
 const {ALLOWLIST,verifyApproved}=require('./infer-hyperbots');
 const {root,manifest}=sample('indian_invoice');t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 assert.equal(Object.keys(ALLOWLIST).length,4);
 assert.throws(()=>verifyApproved(manifest,root),/approved pinned synthetic/);
});
test('Hindi invoice evidence parser recognizes labelled 8-column table and printed total only',()=>{
 const {parsePrintedAmount,parseHindiInvoiceOcr}=require('./hindi-invoice-parser');
 assert.equal(parsePrintedAmount('₹ २,१७,७८४.००'),'21778400');
 assert.throws(()=>parsePrintedAmount('2,17,78,4.00'),/grouping/);
 assert.throws(()=>parsePrintedAmount('about ₹ 1000'),/Unverifiable/);
 const markup='<table><thead><tr><th>क्र.सं.</th><th>विवरण</th><th>एचएसएन</th><th>मात्रा</th><th>इकाई</th><th>दर</th><th>जीएसटी %</th><th>कर योग्य मूल्य</th></tr></thead><tbody><tr><td>१</td><td>सिंथेटिक टेस्ट</td><td>1000</td><td>२</td><td>नग</td><td>50.00</td><td>5%</td><td>१००.००</td></tr></tbody></table>\nकुल देय राशि: **₹ १०५.००**';
 const parsed=parseHindiInvoiceOcr(markup);
 assert.deepEqual(parsed.items,[{description:'सिंथेटिक टेस्ट',reported_total_paise:'10000'}]);
 assert.equal(parsed.stated_total_paise,'10500');assert.equal(parsed.review_required,true);
 assert.equal(parsed.source,'original_hosted_ocr_text');
});
test('Hindi invoice parser refuses contradictory or inferred financial totals',()=>{
 const {parseHindiInvoiceOcr}=require('./hindi-invoice-parser');
 const x=parseHindiInvoiceOcr('Grand Total: 100.00\nGrand Total: 200.00');
 assert.equal(x.stated_total_paise,null);assert.ok(x.holds.includes('conflicting_printed_totals'));
 const y=parseHindiInvoiceOcr('Taxable Value: 100.00');
 assert.equal(y.stated_total_paise,null);assert.ok(y.holds.includes('printed_total_missing'));
});
test('evidence-only reparse enforces work/ output paths and immutable artifacts',()=>{
 const {main}=require('./reparse-hyperbots');
 assert.throws(()=>main([]),/Usage/);
 assert.throws(()=>main(['a','b','c','d','/tmp/outside.json']),/Output must stay in work/);
});
test('evidence diagnostics distinguish exact scoring from positional hypotheses',()=>{
 const {summarizeEvidence}=require('./error-diagnostics');
 const x={id:'synthetic',split:'development',sha256:'a'.repeat(64),reference:{items:[{description:'Correct original',reported_total_paise:'10000'}],stated_total_paise:'10500'}};
 const text='<table><tr><th>क्र.सं.</th><th>विवरण</th><th>एचएसएन</th><th>मात्रा</th><th>इकाई</th><th>दर</th><th>जीएसटी %</th><th>कर योग्य मूल्य</th></tr><tr><td>1</td><td>OCR spelling error</td><td>1000</td><td>1</td><td>नग</td><td>100</td><td>5%</td><td>100.00</td></tr></table>\nGrand Total: 105.00';
 const d=summarizeEvidence(x,{status:'MEASURED'},text);
 assert.equal(d.possible_recognition_mismatches,1);
 assert.equal(d.possible_monetary_recognition_mismatches,0);
 assert.equal(d.printed_grand_total_exact,true);
 assert.match(d.alignment_assumption,/NOT_VERIFIED/);
 const missing=summarizeEvidence(x,{status:'MEASURED'},'Grand Total: 105.00');
 assert.equal(missing.unattributed_missing_rows,1);
 assert.equal(missing.possible_recognition_mismatches,0);
});
test('printed taxable subtotal is checked without inferring grand total or changing rows',()=>{
 const {parseHindiInvoiceOcr}=require('./hindi-invoice-parser');
 const h='<table><tr><th>क्र.सं.</th><th>विवरण</th><th>एचएसएन</th><th>मात्रा</th><th>इकाई</th><th>दर</th><th>जीएसटी %</th><th>कर योग्य मूल्य</th></tr><tr><td>1</td><td>सिंथेटिक टेस्ट</td><td>1000</td><td>1</td><td>नग</td><td>100</td><td>5%</td><td>100.00</td></tr></table>';
 const good=parseHindiInvoiceOcr(h+'\nकर योग्य मूल्य: १००.००\nकुल देय राशि: १०५.००');
 assert.equal(good.taxable_subtotal_consistency,'CONSISTENT');
 assert.equal(good.stated_total_paise,'10500');
 const bad=parseHindiInvoiceOcr(h+'\nTaxable Value / कर योग्य मूल्य: 200.00\nGrand Total: 205.00');
 assert.equal(bad.taxable_subtotal_consistency,'REVIEW_MISMATCH');
 assert.ok(bad.holds.includes('taxable_subtotal_mismatch_requires_review'));
 assert.equal(bad.items[0].reported_total_paise,'10000');
 assert.equal(bad.stated_total_paise,'20500');
 const absent=parseHindiInvoiceOcr(h+'\nGrand Total: 105.00');
 assert.equal(absent.taxable_subtotal_consistency,'NOT_COMPARABLE');
});
