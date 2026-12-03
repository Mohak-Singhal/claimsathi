// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
/*
 * Phase 4 provisional LLM-as-judge labels. Synthetic cases only.
 * Two separate hosted model passes see only the input query + public catalog;
 * a third model resolves disagreements without seeing the primary votes.
 * This is NOT independently qualified human review.
 *
 * node --env-file=.env.local scripts/llm-judge-expenses.js manifest.json new-folder
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { SIEClient } = require("@superlinked/sie-sdk");
const { assertUnlabeledManifest, sha } = require("../src/prospective-expense-benchmark");
const catalog = require("../data/expense-catalog/catalog.json");
const defaults = [
  "zai-org/GLM-5.3-Flash:relay", "deepseek-ai/DeepSeek-V4.1-Flash-1017", "Qwen/Qwen3.5-4B"
];
const catalogIds = new Set(catalog.categories.map(x => x.id));
const systemInstruction = `You are a billing terminology taxonomist. Classify only the listed SYNTHETIC hospital bill descriptions into exactly one of the allowed ClaimSathi taxonomy category IDs. No insurance policy adjudication, no coverage, no payable. Work independently using ONLY the supplied case queries and category descriptions. Do not consult any model's predictions, benchmark metrics, or proposed labels. Distinguish a rental medical device from oxygen therapy; medical consumables from equipment; attendant food from patient diet; pre/post hospitalization timing from during-admission tests and medications. Give a brief rationale of 12-160 chars for every item. Return only a valid JSON object {"items":[{"id":"...","category":"allowed_id","reason":"..."}]}, retaining one item for every input ID. Never guess unknown category labels.`;
const categoriesText = catalog.categories.map(x => `${x.id}: ${x.label}; aliases: ${x.aliases.join(", ")}; note: ${x.source_note}`).join("\n");
function assertModelResponse(raw, cases) {
  const parsed = JSON.parse(raw);
  if (!parsed || Object.keys(parsed).sort().join("|") !== "items" || !Array.isArray(parsed.items) || parsed.items.length !== cases.length)
    throw Error("Judge response missing cases or added schema fields");
  const known = new Map(cases.map(x => [x.id,x]));
  const returned = new Map();
  for (const row of parsed.items) {
    if (!row || Object.keys(row).sort().join("|") !== "category|id|reason" ||
        !known.has(row.id) || returned.has(row.id) ||
        !catalogIds.has(row.category) || typeof row.reason !== "string" ||
        row.reason.trim().length < 12 || row.reason.length > 160)
      throw Error("Judge returned incomplete, repeated, unsupported or unexplained label");
    returned.set(row.id,{category:row.category,reason:row.reason});
  }
  return cases.map(x=>({id:x.id,...returned.get(x.id)}));
}
function writeNew(file, value) {
  fs.writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value,null,2)+"\n",{
    flag:"wx", mode:0o600,
  });
}
async function judgeBatch(client, model, cases, batchIndex) {
  const req = {
    model, temperature:0, max_completion_tokens:8192,
    response_format:{type:"json_object"},
    messages:[
      {role:"system",content:systemInstruction},
      {role:"user",content:`ALLOWED CATEGORIES:\n${categoriesText}\n\nCASES:\n${JSON.stringify(cases)}`},
    ],
  };
  const response = await client.chatCompletions(req);
  const choice = response.choices?.[0];
  if (choice?.finish_reason !== "stop" || typeof choice.message?.content !== "string")
    throw Error("Judge model incomplete: finish_reason="+String(choice?.finish_reason)+" content_present="+Boolean(choice?.message?.content));
  return {
    model_requested:model,
    model_reported:response.model ?? null,
    request_id:response.id ?? null,
    batch_index:batchIndex,
    prompt_sha256:sha(JSON.stringify(req.messages)),
    returned:assertModelResponse(choice.message.content,cases),
  };
}
async function labelPass(client, model, cases, folder, role, batchSize) {
  const results=[];
  for(let i=0;i<cases.length;i+=batchSize) {
    const chunk=cases.slice(i,i+batchSize);
    const file=path.join(folder,`${role}-batch-${String(Math.floor(i/batchSize)+1).padStart(2,"0")}.json`);
    let row;
    if (fs.existsSync(file)) {
      row=JSON.parse(fs.readFileSync(file,"utf8"));
      if(row.model_requested!==model || row.batch_index!==Math.floor(i/batchSize) || row.returned.length!==chunk.length ||
         row.returned.some((v,j)=>v.id!==chunk[j].id || !catalogIds.has(v.category)))
        throw Error("Saved judge batch is invalid or does not match requested pass");
    } else {
      row=await judgeBatch(client,model,chunk,Math.floor(i/batchSize));
      writeNew(file,row);
    }
    results.push(...row.returned);
    console.log(`${role}: ${results.length}/${cases.length} synthetic labels recorded`);
  }
  if(results.length!==cases.length)throw Error("Incomplete judge pass");
  return results;
}
async function main() {
  const [manifestFile,outputDir]=process.argv.slice(2);
  if (!manifestFile || !outputDir || process.argv.length!==4)
    throw Error("Usage: node --env-file=.env.local scripts/llm-judge-expenses.js <manifest> <private-output-dir>");
  const manifest=JSON.parse(fs.readFileSync(manifestFile,"utf8"));
  assertUnlabeledManifest(manifest);
  if(!process.env.SIE_API_KEY || process.env.SIE_BASE_URL!=="https://api.superlinked.com")
    throw Error("Authorized hosted SIE must be configured explicitly");
  if (fs.existsSync(path.join(outputDir,"final-annotations.json")))
    throw Error("Refusing to replace completed annotations");
  fs.mkdirSync(outputDir,{recursive:true,mode:0o700});
  fs.chmodSync(outputDir,0o700);
  const client=new SIEClient("https://api.superlinked.com",{apiKey:process.env.SIE_API_KEY,timeout:360000});
  const batchSize=Number(process.env.CLAIMSATHI_JUDGE_BATCH_SIZE||14);
  if (!Number.isSafeInteger(batchSize)||batchSize<1||batchSize>21)throw Error("Batch size must be 1–21");
  const modelA=process.env.CLAIMSATHI_JUDGE_A||defaults[0];
  const modelB=process.env.CLAIMSATHI_JUDGE_B||defaults[1];
  const modelThird=process.env.CLAIMSATHI_JUDGE_C||defaults[2];
  if(new Set([modelA,modelB,modelThird]).size!==3)throw Error("Different model identities required");
  const config={protocol:"AI_JUDGE_PROVISIONAL_V1",manifest_sha256:sha(JSON.stringify(manifest)),
    catalog_sha256:sha(JSON.stringify(catalog)),
    system_instruction_sha256:sha(systemInstruction),
    judge_models:[modelA,modelB,modelThird],
    batch_size:batchSize,
    human_identity_verified:false,independent_domain_signoff:false,
    is_qualified_acceptance:false};
  const configPath=path.join(outputDir,"judge-config.json");
  if(fs.existsSync(configPath)){
    if(JSON.stringify(JSON.parse(fs.readFileSync(configPath)))!==JSON.stringify(config))
      throw Error("Judge protocol or manifest changed after first label request");
  }else writeNew(configPath,config);
  // This stage must be run before any frozen SIE inference. Prediction files
  // are intentionally not accepted or inspected anywhere in this script.
  const a=await labelPass(client,modelA,manifest.cases,outputDir,"judge-a",batchSize);
  const b=await labelPass(client,modelB,manifest.cases,outputDir,"judge-b",batchSize);
  const disagreements=manifest.cases.filter((c,i)=>a[i].category!==b[i].category);
  const third=disagreements.length?
    await labelPass(client,modelThird,disagreements,outputDir,"judge-third",batchSize):[];
  const thirdMap=new Map(third.map(x=>[x.id,x]));
  const annotations={
    schema_version:"1.0",
    protocol:"INDEPENDENT_AI_AGENT_DUAL_REVIEW_TERMINOLOGY",
    annotation_source:"Two hosted LLM judge passes plus third-model dispute resolution, not independent human review",
    synthetic_only:true,
    frozen_manifest_sha256:sha(JSON.stringify(manifest)),
    judge_provenance:{...config,disagreement_count:disagreements.length,
      primary_agreement_count:manifest.cases.length-disagreements.length},
    annotations:manifest.cases.map((c,i)=>{
      const x={id:c.id,final_category:thirdMap.get(c.id)?.category||a[i].category,
        reviewer_a:{reviewer_id:modelA,category:a[i].category},
        reviewer_b:{reviewer_id:modelB,category:b[i].category}};
      if(a[i].category!==b[i].category)
        x.adjudication={reviewer_id:modelThird,category:thirdMap.get(c.id).category};
      return x;
    }),
  };
  writeNew(path.join(outputDir,"final-annotations.json"),annotations);
  console.log("AI_ONLY_LABELING_COMPLETE",annotations.annotations.length,
    "disagreements",disagreements.length,"qualified_human_review",false);
}
if (require.main === module) main().catch(e=>{console.error("LLM_JUDGE_FAILED",String(e.message||e).slice(0,250));process.exitCode=1;});
module.exports={assertModelResponse,systemInstruction,categoriesText};
