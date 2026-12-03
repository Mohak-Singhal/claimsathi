// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/**
 * Real Indian IndicDLP benchmark (public CC BY 4.0). Dev/test split is fixed
 * before fetching images; model selection uses only rows 0..4 of each language.
 * Outputs contain only hashes and scores, not source text/images.
 */
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { textError, LANGS } = require("./evaluate-indian-real-ocr");
const exec = promisify(execFile);
const ROOT = path.resolve(__dirname, "../work/ocr-upgrade");
const DATASET = "onath/indicdlp-eval-set-22-sample";
const REV = "a290507d248c6fab61fcf64bbd9f7a7f3c3384f7";
const MODES = Object.freeze([3,4,6,11]);
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
async function json(url) {
  const resp = await fetch(url, {signal:AbortSignal.timeout(22000)});
  if(!resp.ok)throw Error("INDIC_AB_HTTP_"+resp.status);
  return resp.json();
}
function sums(records, mode) {
  const refC = records.reduce((n,r)=>n+r.scores[mode].gold_characters,0);
  const refW = records.reduce((n,r)=>n+r.scores[mode].ref_words,0);
  const cErr = records.reduce((n,r)=>n+r.scores[mode].char_errors,0);
  const wErr = records.reduce((n,r)=>n+r.scores[mode].word_errors,0);
  return { cases:records.length,reference_chars:refC,reference_words:refW,
    char_edits:cErr,word_edits:wErr,cer:refC?cErr/refC:null,
    wer:refW?wErr/refW:null,
    exact:records.filter(r=>r.scores[mode].exact).length };
}
async function evaluateCase(data, mode, lang, tessdata, tmpdir) {
  const input=path.join(tmpdir,"example."+(data.mime==="image/png"?"png":"jpg"));
  await fs.writeFile(input,data.bytes,{mode:0o600});
  try {
    const output = await exec("tesseract",
      [input,"stdout","--psm",String(mode),"-l",lang==="English"?"eng":LANGS[lang]+"+eng"],
      {timeout:40000,maxBuffer:1500000,env:{...process.env,TESSDATA_PREFIX:tessdata}});
    return {metrics:textError(data.text,output.stdout),
      predicted_sha256:sha(output.stdout)};
  } catch {
    return {metrics:textError(data.text,""),predicted_sha256:null,error:"OCR_FAILED"};
  } finally {await fs.rm(input,{force:true});}
}
async function run() {
  const modelDir=path.join(ROOT,"indic-tessdata");
  const languageNames=Object.keys(LANGS);
  const models = {};
  for(const [name,lang] of Object.entries(LANGS)){
    const bytes=await fs.readFile(path.join(modelDir,lang+".traineddata"));
    models[name]=sha(bytes);
  }
  const ds=await json("https://huggingface.co/api/datasets/"+DATASET);
  if(ds.sha!==REV)throw Error("PUBLIC_DATASET_REVISION_CHANGED");
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),"claimsathi-indic-ab-"));
  const records=[];
  try {
    await fs.chmod(dir,0o700);
    for(const lang of languageNames) {
      const res=await json("https://datasets-server.huggingface.co/rows?dataset="+
        encodeURIComponent(DATASET)+"&config=default&split="+encodeURIComponent(lang)+
        "&offset=0&length=10");
      if(res.rows?.length!==10)throw Error("INDIC_AB_EXPECTED_10_ROWS_"+lang);
      for(const entry of res.rows) {
        const data=entry.row;
        if(typeof data.text!=="string" || data.text.length>20000 ||
            new URL(data.image?.src||"").hostname!=="datasets-server.huggingface.co")
          throw Error("INDIC_AB_SOURCE_ROW_INVALID");
        const response=await fetch(data.image.src,{signal:AbortSignal.timeout(25000)});
        if(!response.ok)throw Error("INDIC_AB_SOURCE_IMAGE_HTTP_"+response.status);
        const bytes=Buffer.from(await response.arrayBuffer());
        if(bytes.length>8*1024*1024)throw Error("INDIC_AB_SOURCE_IMAGE_TOO_LARGE");
        const mime=bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a"?"image/png":
          bytes[0]===0xff&&bytes[1]===0xd8?"image/jpeg":null;
        if(!mime)throw Error("INDIC_AB_SOURCE_IMAGE_MIME_UNKNOWN");
        const scores={};
        for(const mode of MODES) {
          const out=await evaluateCase({bytes,text:data.text,mime},
            mode,lang,modelDir,dir);
          scores[mode]={...out.metrics,output_sha256:out.predicted_sha256,
            error_code:out.error||null};
        }
        records.push({language:lang,row_index:entry.row_idx,
          split:entry.row_idx<5?"dev":"heldout",
          source_sha256:sha(bytes),scores});
      }
      console.log("INDIC_AB_PROGRESS",lang,
        JSON.stringify({ cases:records.filter(r=>r.language===lang).length }));
    }
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
  const selected={},byLanguage={};
  for(const lang of languageNames) {
    const rows=records.filter(x=>x.language===lang),dev=rows.filter(x=>x.split==="dev");
    const evalRows=rows.filter(x=>x.split==="heldout");
    const devScores=Object.fromEntries(MODES.map(mode=>[mode,sums(dev,mode)]));
    const fixed=MODES.reduce((best,mode)=>
      devScores[mode].wer < devScores[best].wer ||
      (devScores[mode].wer===devScores[best].wer && mode===6)?mode:best,6);
    selected[lang]=fixed;
    byLanguage[lang]={chosen_mode_on_dev:fixed,
      dev:devScores,heldout:Object.fromEntries(MODES.map(mode=>[mode,sums(evalRows,mode)])),
      chosen_heldout:sums(evalRows,fixed)};
  }
  const heldout=records.filter(x=>x.split==="heldout");
  const baseline=sums(heldout,6);
  const referenceChars=heldout.reduce((s,r)=>s+r.scores[6].gold_characters,0);
  const referenceWords=heldout.reduce((s,r)=>s+r.scores[6].ref_words,0);
  const selectedErrors=heldout.reduce((s,r)=>s+r.scores[selected[r.language]].word_errors,0);
  const selectedCharErrors=heldout.reduce((s,r)=>s+r.scores[selected[r.language]].char_errors,0);
  const report={kind:"PUBLIC_INDIC_OCR_FIXED_WITHIN_SAMPLE_DEV_HELDOUT_MODE_COMPARISON",
    dataset_url:"https://huggingface.co/datasets/"+DATASET,dataset_revision:REV,
    real_indian_source_documents:true,itemized_hospital_invoices:false,
    hosted_model_evaluation:false,source_license:"CC BY 4.0",
    exact_output_retained:false,source_images_retained:false,
    dev_rows_per_language:5,heldout_rows_per_language:5,
    dev_selection_rule:"smallest dev WER, tie prefer PSM6; no test labels used",
    predeclared_modes:MODES,traineddata_sha256:models,
    by_language:byLanguage,heldout:{
      cases:heldout.length,baseline_mode_6:baseline,
      selected_dev_only_languages:selected,selected_mode: {
        reference_characters:referenceChars,reference_words:referenceWords,
        char_errors:selectedCharErrors,word_errors:selectedErrors,
        cer:referenceChars?selectedCharErrors/referenceChars:null,
        wer:referenceWords?selectedErrors/referenceWords:null
      }
    },cases:records,
    limitation:"Same public source sample previously evaluated as aggregate; dev/held-out rows are not an independent unseen clinical benchmark."
  };
  const output=path.join(ROOT,"indicdlp-modes-real-v2.json");
  await fs.writeFile(output,JSON.stringify(report,null,2)+"\n",
    {encoding:"utf8",mode:0o600,flag:"wx"});
  console.log("INDIC_AB_FINAL",JSON.stringify({
    baseline_cer:baseline.cer,baseline_wer:baseline.wer,
    selected_cer:report.heldout.selected_mode.cer,
    selected_wer:report.heldout.selected_mode.wer,
    selected:selected}));
  console.log("INDIC_AB_SAVED",output);
}
if(require.main===module)run().catch(e=>{
  console.error("INDIC_AB_FAILED",e.message);process.exitCode=1;
});
module.exports={sums};