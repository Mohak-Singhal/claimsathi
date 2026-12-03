// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Hosted OCR evaluation. Outputs belong under ignored work/ and are create-only.
// This command is intentionally opt-in; it may incur provider credits.
const fs = require("node:fs");
const path = require("node:path");
const { createSIEProvider } = require("../src/sie-provider");
const { csvReport, evaluateOcrCorpus, markdownReport } = require("../src/phase5a-ocr-evaluation");
function fail(message) { throw new Error(message); }
function writeNew(file, text) {
  const target = path.resolve(file);
  const workRoot = path.join(__dirname, "..", "work") + path.sep;
  if (!target.startsWith(workRoot)) fail("Output files must be saved under the ignored work/ directory");
  if (fs.existsSync(target)) fail("Refusing to overwrite an evaluation artifact");
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  fs.writeFileSync(target, text, { encoding: "utf8", mode: 0o600, flag: "wx" });
}
async function main() {
  const [prefix] = process.argv.slice(2);
  if (!prefix || process.argv.length !== 3) fail("Usage: node scripts/evaluate-phase5a-ocr.js work/phase5a/run-001");
  // Node 22+ reads existing local credentials without printing or copying them
  // into the reproducible evaluation outputs. Explicit process env takes priority.
  if (!process.env.SIE_API_KEY) {
    const localEnvPath = path.join(__dirname, "..", ".env.local");
    if (fs.existsSync(localEnvPath) && typeof process.loadEnvFile === "function")
      process.loadEnvFile(localEnvPath);
  }
  const env = process.env;
  let base;
  try { base = new URL(env.SIE_BASE_URL || ""); } catch { fail("Set an explicit hosted SIE_BASE_URL; local OCR is not used"); }
  if (base.protocol !== "https:" || base.hostname !== "api.superlinked.com" || !env.SIE_API_KEY)
    fail("Hosted Superlinked credentials and the official HTTPS API endpoint are required; no request was sent");
  const pdfModel = env.SIE_OCR_PDF_MODEL;
  const imageModel = env.SIE_OCR_IMAGE_MODEL;
  if (!pdfModel || !imageModel) fail("Pin SIE_OCR_PDF_MODEL and SIE_OCR_IMAGE_MODEL before evaluation; no request was sent");
  let modelConfig;
  try { modelConfig = JSON.parse(env.PHASE5A_OCR_CONFIG_JSON || ""); } catch { fail("Set PHASE5A_OCR_CONFIG_JSON to a non-secret JSON configuration"); }
  if (!modelConfig) fail("Set PHASE5A_OCR_CONFIG_JSON before evaluation; no request was sent");
  // HTTP health alone is insufficient evidence that both exact OCR models
  // are in the hosted catalog; verify IDs before sending any synthetic files.
  const catalogResponse = await fetch(new URL("/v1/models", base), {
    headers: { authorization: "Bearer " + env.SIE_API_KEY },
    signal: AbortSignal.timeout(15000),
  });
  if (!catalogResponse.ok) fail("Hosted SIE model catalog unavailable; no OCR evaluation was run");
  const catalog = await catalogResponse.json();
  const availableIds = new Set((Array.isArray(catalog.data) ? catalog.data : catalog.models || [])
    .map((model) => model.id));
  if (!availableIds.has(pdfModel) || !availableIds.has(imageModel))
    fail("Pinned OCR model not available in hosted catalog; no OCR evaluation was run");
  const provider = createSIEProvider({ env });
  const status = await provider.status();
  if (!status.ready || status.mode !== "hosted-sie") fail("Hosted SIE is unavailable; no OCR evaluation was run");
  const modelId = JSON.stringify({ pdf: pdfModel, image: imageModel });
  const result = await evaluateOcrCorpus({ provider, modelId, modelConfig });
  const paths = [`${prefix}.json`, `${prefix}.csv`, `${prefix}.md`];
  const absolute = paths.map((x) => path.resolve(x));
  if (new Set(absolute).size !== absolute.length || absolute.some((x) => fs.existsSync(x))) fail("Choose three distinct, unused output paths");
  writeNew(paths[0], JSON.stringify(result, null, 2) + "\n");
  writeNew(paths[1], csvReport(result));
  writeNew(paths[2], markdownReport(result));
  console.log(`OCR evaluation saved (${result.fixture_count} synthetic fixtures; ${result.extraction_errors} errors). No credential values were recorded.`);
}
main().catch((error) => { console.error(String(error?.message || "OCR evaluation failed")); process.exitCode = 1; });
