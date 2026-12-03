// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Real public IndicDLP OCR sample; images and transcripts are discarded after
// local processing. No SIE calls, no hospital-bill accuracy claims.
// Dataset: https://huggingface.co/datasets/onath/indicdlp-eval-set-22-sample
// License: CC BY 4.0; source dataset retains its own attribution.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { processDocument } = require("../src/ocr-pipeline");
const exec = promisify(execFile);
const sha256 = b => crypto.createHash("sha256").update(b).digest("hex");
const LANGS = Object.freeze({
  English: "eng", Hindi: "hin", Kannada: "kan",
  Tamil: "tam", Telugu: "tel", Marathi: "mar"
});
const DATASET = "onath/indicdlp-eval-set-22-sample";
const expectedRevision = "a290507d248c6fab61fcf64bbd9f7a7f3c3384f7";
const root = path.resolve(__dirname, "../work/ocr-upgrade");
const maxImageBytes = 8 * 1024 * 1024;

function normalizeText(text) {
  return String(text || "").normalize("NFC").replace(/\s+/gu, " ").trim();
}
function editDistance(a, b) {
  // Cumulative Levenshtein over Unicode code points (not UTF-16 code units).
  const x = Array.isArray(a) ? a : [...String(a)];
  const y = Array.isArray(b) ? b : [...String(b)];
  const row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    let previous = row[0]; row[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1,
        previous + (x[i - 1] === y[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[y.length];
}
function textError(reference, prediction) {
  const gold = normalizeText(reference), pred = normalizeText(prediction);
  const refChars = [...gold], predChars = [...pred];
  const refWords = gold ? gold.split(" ") : [];
  const predWords = pred ? pred.split(" ") : [];
  const charErrors = editDistance(refChars, predChars);
  const wordErrors = editDistance(refWords, predWords);
  return {
    gold_characters: refChars.length, prediction_characters: predChars.length,
    char_errors: charErrors, ref_words: refWords.length,
    prediction_words: predWords.length, word_errors: wordErrors,
    exact: gold === pred, reference_sha256: sha256(gold),
    prediction_sha256: sha256(pred)
  };
}
async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(25000),
    headers: { "user-agent": "ClaimSathi-Offline-Benchmark/1.0" } });
  if (!res.ok) throw Error("DATASET_HTTP_" + res.status);
  return res.json();
}
async function localOCR(bytes, extension, languages, tessdata) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "claimsathi-indic-eval-"));
  const file = path.join(dir, "source." + extension);
  try {
    await fs.chmod(dir, 0o700);
    await fs.writeFile(file, bytes, { mode: 0o600, flag: "wx" });
    const started = Date.now();
    const result = await exec("tesseract",
      [file, "stdout", "--psm", "6", "-l", languages],
      { timeout: 60000, maxBuffer: 1024 * 1024,
        env: { ...process.env, TESSDATA_PREFIX: tessdata } });
    return { text: result.stdout, latency_ms: Date.now() - started };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
function aggregate(items) {
  const sum = field => items.reduce((a, item) => a + item.metrics[field], 0);
  const totalCharacters = sum("gold_characters"), totalWords = sum("ref_words");
  const cases = items.length;
  return { cases, exact_count: items.filter(x => x.metrics.exact).length,
    reference_characters: totalCharacters, char_errors: sum("char_errors"),
    character_error_rate: totalCharacters ? sum("char_errors") / totalCharacters : null,
    word_reference_count: totalWords, word_errors: sum("word_errors"),
    word_error_rate: totalWords ? sum("word_errors") / totalWords : null,
    pipeline_source_hash_valid: items.filter(x => x.pipeline_source_hash_valid).length,
    pipeline_review_required: items.filter(x => x.pipeline_review_required).length,
    decode_or_pipeline_failures: items.filter(x => x.error_code).length };
}
async function run() {
  const languages = (process.env.INDIC_LANGUAGES || Object.keys(LANGS).join(","))
    .split(",").map(x => x.trim());
  if (!languages.length || languages.length > 6 || new Set(languages).size !== languages.length ||
      languages.some(x => !LANGS[x])) throw Error("INVALID_INDIC_LANGUAGE_SELECTION");
  const tessdata = process.env.INDIC_TESSDATA_DIR ||
    path.resolve(root, "indic-tessdata");
  const modelHashes = {};
  for (const lang of languages) {
    const modelPath = path.join(tessdata, LANGS[lang] + ".traineddata");
    modelHashes[lang] = sha256(await fs.readFile(modelPath));
  }
  const manifest = await getJson("https://huggingface.co/api/datasets/" +
    DATASET);
  if (manifest.sha !== expectedRevision) throw Error("INDIC_DATASET_REVISION_CHANGED");
  const splits = await getJson("https://datasets-server.huggingface.co/splits?dataset=" +
    encodeURIComponent(DATASET));
  const all = [], groups = {};
  for (const lang of languages) {
    const split = splits.splits.find(x => x.split === lang && x.config === "default");
    if (!split) throw Error("DATASET_SPLIT_NOT_FOUND_" + lang);
    const url = "https://datasets-server.huggingface.co/rows?dataset=" +
      encodeURIComponent(DATASET) + "&config=default&split=" +
      encodeURIComponent(lang) + "&offset=0&length=10";
    const response = await getJson(url);
    if (response.rows?.length !== 10) throw Error("INDIC_SPLIT_NOT_TEN_" + lang);
    for (const entry of response.rows) {
      const item = entry.row;
      const signedImage = new URL(item.image?.src || "");
      if (signedImage.hostname !== "datasets-server.huggingface.co" ||
          !signedImage.pathname.startsWith("/cached-assets/") ||
          typeof item.text !== "string" || item.text.length > 20000)
        throw Error("INDIC_DATASET_ROW_INVALID");
      let result, error_code = null, doc = null, imageHash = null;
      try {
        const response = await fetch(signedImage.href,
          { signal: AbortSignal.timeout(25000) });
        if (!response.ok || Number(response.headers.get("content-length") || 0) > maxImageBytes)
          throw Error("INDIC_IMAGE_UNAVAILABLE");
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length > maxImageBytes) throw Error("INDIC_IMAGE_TOO_LARGE");
        imageHash = sha256(bytes);
        const png = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
        const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
        if (!png && !jpeg) throw Error("INDIC_IMAGE_FORMAT_UNKNOWN");
        const output = await localOCR(bytes, png ? "png" : "jpg",
          LANGS[lang] === "eng" ? "eng" : LANGS[lang] + "+eng", tessdata);
        result = output.text;
        const pipeline = await processDocument({
          id: "public-indic-" + lang + "-" + entry.row_idx, filename: "public-block." +
            (png ? "png" : "jpg"), mimeType: png ? "image/png" : "image/jpeg",
          buffer: bytes, expectedPageCount: 1, kind: "language_ocr_benchmark",
          nativeText: false, provider: { async ocrImage() {
            return { text: result, markdown: result,
              model: "local-tesseract-v5-baseline", latency_ms: output.latency_ms };
          } }
        });
        doc = pipeline.document;
      } catch (error) {
        result = "";
        error_code = /^[A-Z_]+$/.test(error?.message || "") ? error.message :
          "LOCAL_OCR_OR_PIPELINE_FAILURE";
      }
      const metric = textError(item.text, result);
      const row = { source: DATASET, language: lang, row_id: entry.row_idx,
        image_sha256: imageHash, image_name_sha256: sha256(String(item.image_name || "")),
        ...({ metrics: metric }),
        pipeline_source_hash_valid: Boolean(imageHash && doc?.sha256 === imageHash),
        pipeline_review_required: doc?.review_required ?? true,
        error_code };
      all.push(row);
    }
    groups[lang] = aggregate(all.filter(x => x.language === lang));
    console.log("INDIC_REAL_SPLIT", lang,
      JSON.stringify({ cases: groups[lang].cases, cer: groups[lang].character_error_rate,
        wer: groups[lang].word_error_rate, errors: groups[lang].decode_or_pipeline_failures }));
  }
  const report = {
    kind: "REAL_PUBLIC_INDIAN_DOCUMENT_BLOCK_OCR_LOCAL_BASELINE_NOT_HOSPITAL_BILL",
    dataset_url: "https://huggingface.co/datasets/" + DATASET,
    dataset_revision: expectedRevision,
    dataset_license: "CC BY 4.0 (attribution required)",
    is_synthetic: false, documents_are_hospital_bills: false,
    is_clinically_independent_benchmark: false,
    input_photos_sent_to_hosted_inference: false,
    sdk_or_hosted_ocr_measured: false,
    local_baseline: "Tesseract v5 --psm 6 local lang+eng",
    preprocessing: "none",
    metric_policy: "NFC+trim+collapse whitespace, Levenshtein codepoint CER and token WER; errors retain all cases",
    case_count: all.length, languages, traineddata_sha256: modelHashes,
    by_language: groups, overall: aggregate(all),
    cases: all, observation:
      "These are genuine Indian document-language OCR blocks, not itemized medical bills. Cannot infer numeric invoice recall or SIE accuracy."
  };
  await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const outputPath = path.join(root, "indicdlp-real-v1.json");
  await fs.writeFile(outputPath, JSON.stringify(report, null, 2) + "\n",
    { encoding: "utf8", mode: 0o600, flag: "wx" });
  console.log("INDIC_REAL_REPORT_SAVED", outputPath);
  console.log("INDIC_REAL_OVERALL", JSON.stringify(report.overall));
}
if (require.main === module) run().catch(error => {
  console.error("INDIC_REAL_EVAL_ABORTED", error.message);
  process.exitCode = 1;
});
module.exports = { textError, editDistance, aggregate, normalizeText, LANGS };
