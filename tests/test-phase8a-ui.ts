// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = path.join(PROJECT_ROOT, "public");
const html = fs.readFileSync(path.join(base, "index.html"), "utf8");
const app = fs.readFileSync(path.join(base, "app.js"), "utf8");
const css = fs.readFileSync(path.join(base, "styles.css"), "utf8");
const { postJsonWithProgress } = require("../public/upload-transport");

test("primary content has a keyboard skip link and focusable landmark", () => {
  assert.match(html, /class="skip-link" href="#main-content"/);
  assert.match(html, /<main class="main-area" id="main-content" tabindex="-1">/);
  assert.match(css, /\.skip-link:focus\s*\{/);
});

test("document upload controls announce honest stage and failure states", () => {
  assert.match(html, /id="upload-status" class="upload-status" role="status" aria-live="polite"/);
  assert.match(html, /id="upload-progress" class="upload-progress" max="100"/);
  assert.match(app, /Preparing \$\{file\.name\}/);
  assert.match(app, /Uploading \$\{file\.name\}/);
  assert.match(app, /window\.ClaimSathiUpload\.postJsonWithProgress/);
  assert.match(app, /\$\{percent\}%/);
  assert.match(app, /could not be added/);
  assert.match(app, /aria-label="\$\{title\}: \$\{sub\}"/);
});

test("responsive layout retains narrow-screen and touch-target rules", () => {
  assert.match(css, /@media \(max-width: 800px\)/);
  assert.match(css, /@media \(max-width: 480px\)/);
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(css, /\.upload-tile,\s*\.back-link,\s*\.text-button\s*\{\s*min-height: 44px;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
});

test("upload transport reports actual transmitted bytes and server confirmation separately", async () => {
  const events = [];
  const xhr = {
    upload: {}, status: 201, responseText: JSON.stringify({ id: "synthetic-doc" }),
    open(method, url) { this.method = method; this.url = url; },
    setRequestHeader(name, value) { this.header = [name, value]; },
    send(body) { this.body = body; this.upload.onprogress({ lengthComputable: true, loaded: 40, total: 100 }); this.onload(); },
  };
  const result = await postJsonWithProgress({ url: "/api/claims/synthetic/documents", body: { name: "synthetic.txt" }, onProgress: (event) => events.push(event), xhrFactory: () => xhr });
  assert.equal(xhr.method, "POST");
  assert.equal(xhr.header[1], "application/json");
  assert.deepEqual(JSON.parse(xhr.body), { name: "synthetic.txt" });
  assert.deepEqual(events, [{ loaded: 40, total: 100, percent: 40 }]);
  assert.deepEqual(result, { id: "synthetic-doc" });
});

test("upload transport preserves API errors and hides connection internals", async () => {
  const apiError = { upload: {}, status: 413, responseText: JSON.stringify({ error: { message: "Request exceeds the 28 MB limit." } }), open(){}, setRequestHeader(){}, send(){ this.onload(); } };
  await assert.rejects(postJsonWithProgress({ url: "/api/upload", body: {}, xhrFactory: () => apiError }), /28 MB limit/);
  const networkError = { upload: {}, open(){}, setRequestHeader(){}, send(){ this.onerror(); } };
  await assert.rejects(postJsonWithProgress({ url: "/api/upload", body: {}, xhrFactory: () => networkError }), /Upload connection failed/);
});

test("microphone and speech recognition retain permission and unsupported-browser fallbacks", () => {
  assert.match(app, /navigator\.mediaDevices\?\.getUserMedia/);
  assert.match(app, /Microphone access was unavailable\. You can type your story instead\./);
  assert.match(app, /window\.SpeechRecognition \|\| window\.webkitSpeechRecognition/);
  assert.match(app, /This browser cannot transcribe live/);
  assert.match(app, /This browser cannot record audio/);
});

test("claim Q&A names supported languages and keeps answer limits visible", () => {
  assert.match(html, /Ask in Hindi, Hinglish or English/);
  assert.match(html, /Unknowns stay unknown; no payable amount is calculated/);
  assert.match(html, /Mera kitna claim ban sakta hai\?/);
  assert.match(app, /\/qa/);
  assert.doesNotMatch(app, /function answerClaimQuestion\(/);
  assert.match(app, /result\.guard\?\.verdict/);
});

test("source review shows remaining gaps, exact quoted evidence, and self-declared reviewer notes", () => {
  assert.match(app, /source facts missing or unverified/);
  assert.match(app, /item\.source_quote/);
  assert.match(app, /item\.reviewer\?\.note/);
  assert.match(app, /Exact text matching does not authenticate the file/);
  assert.match(app, /HDFC ERGO official form draft/);
});
