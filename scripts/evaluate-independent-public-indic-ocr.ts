#!/usr/bin/env node
// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Genuine PUBLIC, externally transcribed IndicDLP text-block OCR check.
 * CC BY 4.0 source: https://huggingface.co/datasets/onath/indicdlp-eval-set-22-sample
 * Revision pinned. Local Tesseract ONLY; no SIE / no inference uploads.
 *
 * Never writes source document bytes or transcription text to disk.
 * It publishes aggregate CER/WER and SHA-256 source/transcription digests.
 * These are document TEXT CROPS, not itemized medical billing documents.
 */
const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {execFileSync}=require("node:child_process");
const ROOT=path.resolve(__dirname,"..");
const OUTPUT=path.join(ROOT,"docs","hackathon-submission",
 "independent-public-indic-ocr-baseline.json");
const DATASET="onath/indicdlp-eval-set-22-sample";
const REVISION="a290507d248c6fab61fcf64bbd9f7a7f3c3384f7";
const LANGS=[["English","eng"],["Hindi","hin+eng"]];
const SHA=b=>crypto.createHash("sha256").update(b).digest("hex");
const norm=x=>String(x||"").normalize("NFC").replace(/\s+/gu," ").trim();
function distance(a,b){
 const A=Array.isArray(a)?a:[...String(a)],B=Array.isArray(b)?b:[...String(b)];
 const row=Array.from({length:B.length+1},(_,i)=>i);
 for(let i=1;i<=A.length;i++){
  let prev=row[0];row[0]=i;
  for(let j=1;j<=B.length;j++){
   const old=row[j];
   row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(A[i-1]===B[j-1]?0:1));
   prev=old;
  }
 }
 return row[B.length];
}
async function api(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(25000),headers:{
  "user-agent":"ClaimSathi-Public-Independent-OCR/1.0"
 }});
 if(!r.ok)throw Error("PUBLIC_DATASET_HTTP_"+r.status);
 return r.json();
}
async function binary(url){
 const u=new URL(url);
 if(u.protocol!=="https:"||u.hostname!=="datasets-server.huggingface.co"||
  !u.pathname.startsWith("/cached-assets/"))
  throw Error("PUBLIC_DATASET_IMAGE_URL_UNTRUSTED");
 const r=await fetch(url,{signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error("PUBLIC_DATASET_IMAGE_HTTP_"+r.status);
 if(Number(r.headers.get("content-length")||0)>6e6)
  throw Error("PUBLIC_DATASET_IMAGE_EXCEEDS_LIMIT");
 const b=Buffer.from(await r.arrayBuffer());
 if(b.length>6e6||!b.length)throw Error("PUBLIC_DATASET_IMAGE_INVALID_SIZE");
 if(!(b.subarray(0,8).toString("hex")==="89504e470d0a1a0a" ||
   (b[0]===0xff&&b[1]===0xd8)))
  throw Error("PUBLIC_DATASET_IMAGE_UNEXPECTED_FORMAT");
 return b;
}
function aggregate(rows){
 const count=k=>rows.reduce((s,x)=>s+x[k],0);
 const refs=count("reference_characters"),words=count("reference_words");
 return {
  sample_count:rows.length,
  exact_text_count:rows.filter(r=>r.char_errors===0).length,
  reference_characters:refs,
  character_errors:count("char_errors"),
  character_error_rate:refs?count("char_errors")/refs:null,
  reference_words:words,
  word_errors:count("word_errors"),
  word_error_rate:words?count("word_errors")/words:null,
  records_with_any_ocr_error:rows.filter(x=>x.char_errors>0).length
 };
}
function verify(report){
 if(report.schema!=="claimsathi-independent-public-ocr-baseline-v1"||
   report.dataset_revision!==REVISION||
   report.dataset_license!=="CC BY 4.0"||
   report.is_hospital_bill_dataset!==false||
   report.sie_model_evaluated!==false||
   report.new_hosted_sie_calls!==0||
   report.independent_public_reference_labels!==true||
   report.records.length!==20||
   report.records.some(r=>r.reference_text!==undefined||
     r.predicted_text!==undefined||
     !/^[0-9a-f]{64}$/.test(r.image_sha256)||
     !/^[0-9a-f]{64}$/.test(r.reference_text_sha256)||
     !/^[0-9a-f]{64}$/.test(r.predicted_text_sha256)||
     !Number.isInteger(r.char_errors)||r.char_errors<0))
  throw Error("INDIC_PUBLIC_EVAL_RECORD_INVALID");
 for(const [name] of LANGS){
  const rows=report.records.filter(x=>x.language===name);
  if(rows.length!==10||JSON.stringify(aggregate(rows))!==
     JSON.stringify(report.by_language[name]))
   throw Error("INDIC_PUBLIC_AGGREGATE_TAMPERED_"+name);
 }
 if(JSON.stringify(aggregate(report.records))!==JSON.stringify(report.overall))
  throw Error("INDIC_PUBLIC_OVERALL_AGGREGATE_TAMPERED");
 return report;
}
async function run(){
 const tessdata=process.env.INDIC_TESSDATA_DIR;
 if(!tessdata||!fs.statSync(tessdata).isDirectory())
  throw Error("SET_INDIC_TESSDATA_DIR_TO_APPROVED_ENG_AND_HIN_TRAINEDDATA");
 const trained={};
 for(const [name,code] of LANGS)
  for(const lang of code.split("+"))
   trained[lang]=SHA(fs.readFileSync(path.join(tessdata,lang+".traineddata")));
 const meta=await api("https://huggingface.co/api/datasets/"+DATASET);
 if(meta.sha!==REVISION||meta.cardData?.license!=="cc-by-4.0")
  throw Error("PUBLIC_INDIC_DATASET_REVISION_OR_LICENSE_CHANGED");
 const results=[];
 for(const [name,lang] of LANGS){
  const url="https://datasets-server.huggingface.co/rows?dataset="+
   encodeURIComponent(DATASET)+"&config=default&split="+
   name+"&offset=0&length=10";
  const listing=await api(url);
  if(listing.rows?.length!==10)throw Error("INDIC_PUBLIC_SPLIT_NOT_TEN_"+name);
  for(const entry of listing.rows){
   const sample=entry.row;
   if(typeof sample.text!=="string"||sample.text.length>20000||
     typeof sample.image?.src!=="string")
    throw Error("INDIC_PUBLIC_ROW_MALFORMED");
   const bytes=await binary(sample.image.src);
   let text="",error_code=null;
   try{
    text=execFileSync("tesseract",
     ["stdin","stdout","--psm","6","-l",lang],{
      input:bytes,encoding:"utf8",timeout:55000,maxBuffer:1024*1024,
      env:{...process.env,TESSDATA_PREFIX:tessdata}
     });
   }catch(e){error_code="LOCAL_TESSERACT_FAILURE";}
   const expected=norm(sample.text),predicted=norm(text);
   const expectedWords=expected?expected.split(" "):[];
   const predictedWords=predicted?predicted.split(" "):[];
   const row={
    language:name,reference_row_number:entry.row_idx,
    image_sha256:SHA(bytes),
    reference_text_sha256:SHA(Buffer.from(expected,"utf8")),
    predicted_text_sha256:SHA(Buffer.from(predicted,"utf8")),
    reference_characters:[...expected].length,
    char_errors:distance(expected,predicted),
    reference_words:expectedWords.length,
    word_errors:distance(expectedWords,predictedWords),
    error_code,
    image_bytes_not_retained:true,
    raw_reference_and_prediction_not_retained:true
   };
   results.push(row);
   console.log("PUBLIC_LICENSED_OCR",name,entry.row_idx,
    "CER_ERRORS",row.char_errors+"/"+row.reference_characters,
    "WO_ERRORS",row.word_errors+"/"+row.reference_words);
  }
 }
 const report={
  schema:"claimsathi-independent-public-ocr-baseline-v1",
  dataset_url:"https://huggingface.co/datasets/"+DATASET,
  dataset_revision:REVISION,
  dataset_license:"CC BY 4.0",
  dataset_attribution:"IndicDLP Block-Level OCR Eval Set (Sample), onath, Hugging Face, CC BY 4.0",
  independent_public_reference_labels:true,
  is_hospital_bill_dataset:false,
  real_patient_data_supplied_by_user:false,
  raw_source_images_retained:false,
  independent_medical_claim_accuracy:false,
  local_engine:"Tesseract OCR (PSM 6, English/Hindi)",
  traineddata_sha256:trained,
  sie_model_evaluated:false,new_hosted_sie_calls:0,
  by_language:Object.fromEntries(LANGS.map(([name])=>[
   name,aggregate(results.filter(r=>r.language===name))
  ])),
  overall:aggregate(results),records:results,
  limitations:[
   "These independent public reference transcriptions are generic cropped Indian-language text blocks, NOT itemized hospital bills.",
   "This evaluates local Tesseract only, not hosted Superlinked SIE OCR and not the ClaimSathi business claim pipeline.",
   "No source image or transcription text is stored in this report; input images are downloaded transiently and sent only to local Tesseract via stdin.",
   "20 samples are too few to establish production accuracy; all observed errors are included in CER/WER."
  ]
 };
 verify(report);
 if(fs.existsSync(OUTPUT))throw Error("INDIC_PUBLIC_EVAL_OUTPUT_ALREADY_EXISTS");
 fs.mkdirSync(path.dirname(OUTPUT),{recursive:true});
 fs.writeFileSync(OUTPUT,JSON.stringify(report,null,2)+"\n",{flag:"wx"});
 console.log("INDEPENDENT_PUBLIC_OCR_MEASURED",JSON.stringify({
  samples:20,English:report.by_language.English,Hindi:report.by_language.Hindi,
  overall:report.overall,provider_paid_calls:0,report:OUTPUT
 }));
}
if(require.main===module){
 if(process.argv[2]==="--verify"){
  try{
   const report=verify(JSON.parse(fs.readFileSync(OUTPUT,"utf8")));
   console.log("INDIC_PUBLIC_OCR_REPORT_VERIFIED",JSON.stringify(report.overall));
  }catch(e){console.error(e.message);process.exitCode=1;}
 }else if(process.argv[2]==="--execute"){
  run().catch(e=>{console.error("INDIC_PUBLIC_OCR_FAILED",e.message);process.exitCode=1;});
 }else{
  console.log(JSON.stringify({
   status:"OFFLINE_DRY_RUN_NO_DOWNLOADS",
   independent_label_source:"CC BY 4.0 public IndicDLP sample",
   execution:"INDIC_TESSDATA_DIR=... node scripts/evaluate-independent-public-indic-ocr.js --execute",
   new_hosted_sie_calls:0
  }));
 }
}
module.exports={norm,distance,aggregate,verify};
