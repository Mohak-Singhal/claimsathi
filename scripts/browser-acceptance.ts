// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Actual headless Chrome acceptance journey, using Node's native WebSocket and
// Chrome DevTools Protocol (no browser automation or model dependency).
// Uses synthetic fixtures, a private temporary DATA_DIR and no hosted SIE calls.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");

const chromePath = process.env.CLAIMSATHI_CHROME ||
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : "/usr/bin/google-chrome");
const maxWait = 20000;
async function port() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const result = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return result;
}
async function until(predicate, label, timeout = maxWait) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeout) {
    try {
      const result = await predicate();
      if (result) return result;
    } catch (error) { lastError = error; }
    await sleep(100);
  }
  throw Error(`Timed out waiting for ${label}: ${lastError?.message || "condition remained false"}`);
}
function cdp(ws) {
  let next = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    let message;
    try { message = JSON.parse(String(event.data)); } catch { return; }
    const tracked = pending.get(message.id);
    if (!tracked) return;
    pending.delete(message.id);
    if (message.error) tracked.reject(Error(message.error.message));
    else tracked.resolve(message.result);
  });
  ws.addEventListener("close", () => {
    for (const { reject } of pending.values()) reject(Error("Chrome debugging connection closed"));
    pending.clear();
  });
  return {
    send(method, params = {}) {
      const id = ++next;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}
async function evalJs(dev, expression) {
  const res = await dev.send("Runtime.evaluate", {
    expression, awaitPromise: true, returnByValue: true, userGesture: true,
  });
  if (res.exceptionDetails) throw Error(JSON.stringify(res.exceptionDetails));
  return res.result?.value;
}
async function appReady(dev) {
  return until(async () => evalJs(dev,
    'document.readyState === "complete" && Boolean(document.querySelector("#sample-claim"))'
  ), "app ready");
}
async function waitValue(dev, expression, label) {
  return until(() => evalJs(dev, expression), label);
}
async function enterSourceFact(dev) {
  const result = await evalJs(dev, `(() => {
    const form = document.querySelector("#evidence-entry-form");
    if (!form) return "NO_FORM";
    const record = state.claim.documents.find((d) => d.kind === "hospital_bill");
    if (!record) return "NO_BILL";
    form.querySelector('[name="fact_key"]').value = "hospital.actual_room_daily_rate";
    form.querySelector('[name="source_document_id"]').value = record.id;
    form.querySelector('[name="value"]').value = "48500.00";
    form.querySelector('[name="source_quote"]').value = "Total: INR 48500.00";
    form.querySelector('[name="claimant_acknowledged"]').checked = true;
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    return "SUBMITTED";
  })()`);
  assert.equal(result, "SUBMITTED");
  await waitValue(dev,
    'state.claim?.source_evidence_review?.items?.some((i) => i.status === "AWAITING_HUMAN_CROSSCHECK")',
    "source fact pending human review");
  const review = await evalJs(dev, `(() => {
    const form = document.querySelector("#evidence-crosscheck-form");
    if (!form) return "NO_REVIEW_FORM";
    form.querySelector('[name="reviewer_role"]').value = "claimant";
    form.querySelector('[name="decision"]').value = "matches_source";
    form.querySelector('[name="reviewer_note"]').value =
      "The text line was crosschecked against the synthetic uploaded bill.";
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    return "SUBMITTED";
  })()`);
  assert.equal(review, "SUBMITTED");
  await waitValue(dev,
    'state.claim?.source_evidence_review?.items?.some((i) => i.status === "HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED")',
    "source human crosscheck");
  assert.equal(await evalJs(dev,
    'state.claim.source_evidence_review.qualified_insurance_signoff'), false);
  assert.equal(await evalJs(dev,
    'state.claim.source_evidence_review.estimated_payable_paise'), null);
}
async function waitFile(dir, name) {
  const file = path.join(dir, name);
  await until(() => {
    if (!fs.existsSync(file)) return false;
    const stat = fs.statSync(file);
    return stat.isFile() && stat.size > 50;
  }, `browser download ${name}`);
  return fs.readFileSync(file, "utf8");
}
async function main() {
  if (!fs.existsSync(chromePath))
    throw Error(`Chrome not found at ${chromePath}. Set CLAIMSATHI_CHROME to an installed Chrome executable.`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "claimsathi-browser-"));
  const profile = path.join(tmp, "chrome-profile");
  const downloads = path.join(tmp, "downloads");
  const storage = path.join(tmp, "claim-data");
  fs.mkdirSync(downloads);
  fs.mkdirSync(storage);
  const serverPort = await port();
  const chromePort = await port();
  const childEnv = { ...process.env, DATA_DIR: storage, PORT: String(serverPort) };
  delete childEnv.SIE_API_KEY;
  delete childEnv.SIE_BASE_URL;
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: childEnv, stdio: ["ignore", "pipe", "pipe"],
  });
  const chrome = spawn(chromePath, [
    "--headless=new", "--no-first-run", "--no-default-browser-check",
    "--disable-background-networking", "--disable-extensions",
    "--disable-features=Translate,MediaRouter", "--disable-popup-blocking",
    "--hide-scrollbars", "--window-size=1440,1000",
    `--remote-debugging-port=${chromePort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let ws;
  let serverErr = "", chromeErr = "";
  server.stderr.on("data", (chunk) => { serverErr += chunk.toString().slice(-2000); });
  chrome.stderr.on("data", (chunk) => { chromeErr += chunk.toString().slice(-2000); });
  try {
    await until(async () => {
      const response = await fetch(`http://127.0.0.1:${serverPort}/api/health`);
      return response.ok;
    }, "ClaimSathi HTTP server");
    const target = await until(async () => {
      const list = await fetch(`http://127.0.0.1:${chromePort}/json/list`).then((r) => r.json());
      return list.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
    }, "Chrome DevTools page", 25000);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    const dev = cdp(ws);
    await dev.send("Page.enable");
    await dev.send("Runtime.enable");
    await dev.send("Browser.setDownloadBehavior", {
      behavior: "allow", downloadPath: downloads, eventsEnabled: true,
    });
    await dev.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/` });
    await appReady(dev);
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), true);
    assert.equal(await evalJs(dev,
      'document.querySelectorAll("[data-start-locale]").length'),3);
    assert.equal(await evalJs(dev,
      'typeof window.ClaimSathiJourney?.derive'),"function");
    // Drive the actual app's click handlers and browser fetches, not the API directly.
    await evalJs(dev, 'document.querySelector("#sample-claim").click()');
    await waitValue(dev, 'state.claim?.status === "READY_FOR_REVIEW"', "synthetic case ready");
    const claimId = await evalJs(dev, 'state.claim.id');
    assert.equal(await evalJs(dev,
      'document.querySelector("#journey-steps [aria-current=step]")?.textContent.includes("Review")'),true);
    assert.equal(await evalJs(dev,'document.querySelector("#journey-progress").value'),75);
    assert.equal(await evalJs(dev,
      'document.querySelectorAll("#agent-activity li").length>0'),true);
    assert.equal(await evalJs(dev,
      'document.querySelector("#recovery-guidance").textContent.includes("Review")'),true);
    await dev.send("Emulation.setDeviceMetricsOverride",{
      width:390,height:844,deviceScaleFactor:1,mobile:true
    });
    assert.equal(await evalJs(dev,`(()=>{
      const viewport=document.documentElement.clientWidth;
      const nodes=[...document.querySelectorAll(".journey-stage"),document.querySelector("#journey-next")];
      return nodes.length===6&&nodes.every(node=>{
        const r=node.getBoundingClientRect();
        return r.width>20&&r.left>=-1&&r.right<=viewport+1;
      });
    })()`),true);
    await dev.send("Emulation.clearDeviceMetricsOverride");
    console.log("CLAIM_JOURNEY_390PX_PASS: progress labels and primary next action reachable");
    // The new readiness/translation panel is exercised through actual Chrome
    // handlers and local HTTP requests, without any SIE key or paid dispatch.
    await evalJs(dev, 'document.querySelector("#claim-readiness-refresh").click()');
    await waitValue(dev,
      'document.querySelectorAll("#claim-readiness-result li").length > 0',
      "local readiness checklist populated");
    assert.equal(await evalJs(dev,
      'document.querySelector("#claim-readiness-panel").dataset.sourceHash.length === 64'),true);
    await evalJs(dev, 'document.querySelector("#claim-readiness-locale").value="hi"; document.querySelector("#claim-readiness-locale").dispatchEvent(new Event("change",{bubbles:true}))');
    await waitValue(dev,
      '/[\u0900-\u097F]/.test(document.querySelector("#claim-readiness-result").textContent)',
      "Hindi local checklist");
    assert.equal(await evalJs(dev,
      'document.querySelector("#claim-readiness-model-result").textContent.trim()'),"");
    // Exercise Hinglish on the same real synthetic claim, and fail closed for
    // SIE advice when no consent or paid models are available.
    await evalJs(dev, 'document.querySelector("#claim-readiness-locale").value="hinglish"; document.querySelector("#claim-readiness-locale").dispatchEvent(new Event("change",{bubbles:true}))');
    await waitValue(dev,
      'document.querySelector("#claim-readiness-result").textContent.includes("upload karein") || document.querySelector("#claim-readiness-result").textContent.includes("review")',
      "Hinglish local checklist");
    assert.equal(await evalJs(dev,
      'document.querySelector("#claim-readiness-model-result").textContent.trim()'),"");
    await evalJs(dev, 'document.querySelector("#claim-readiness-decide").click()');
    await waitValue(dev,
      'document.querySelector("#claim-readiness-model-result").textContent === ""',
      "SIE Decide does not change the panel without consent");
    const localReadiness = await evalJs(dev,
      'document.querySelector("#claim-readiness-panel").dataset.sourceHash');
    assert.match(localReadiness,/^[a-f0-9]{64}$/);
    console.log("BROWSER_READINESS_HINGLISH_PASS: English/Hindi/Hinglish switch, no paid SIE output");
    console.log("BROWSER_READINESS_HINDI_PASS: interactive local checklist translated without SIE credits");
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), true);
    // Claimant-facing Q&A must be mediated by the backend safety guard,
    // not answered directly in the untrusted browser.
    await evalJs(dev, 'document.querySelector("#claim-question").value = "How much is payable?"');
    await evalJs(dev, 'document.querySelector("#claim-question-form").requestSubmit()');
    await waitValue(dev, 'document.querySelector("#claim-answer").dataset.guardVerdict === "unavailable"', "unguarded Q&A fail-closed");
    assert.match(await evalJs(dev, 'document.querySelector("#claim-answer").textContent'), /समीक्षा आवश्यक है|needs review/i);
    assert.equal(await evalJs(dev, 'state.claim.financial_rule_readiness.estimated_payable_paise'), null);
    assert.equal(await evalJs(dev,
      'document.querySelector("#insurance-intelligence").textContent.includes("human review required")'), true);
    await enterSourceFact(dev);
    // Explicit approval checkbox must toggle gating.
    await evalJs(dev, 'document.querySelector("#approve-check").click()');
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), false);
    await evalJs(dev, 'document.querySelector("#approve-check").click()');
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), true);
    await evalJs(dev, 'document.querySelector("#approve-check").click()');
    await evalJs(dev, 'document.querySelector("#approve-btn").click()');
    await waitValue(dev, 'state.claim?.status === "PACKAGE_EXPORTED"', "approved package exported");
    assert.equal(await evalJs(dev,'document.querySelector("#journey-progress").value'),100);
    assert.equal(await evalJs(dev,'document.querySelector("#journey-next").dataset.target'),"#export-links");
    assert.equal(await evalJs(dev, 'document.querySelector("#export-links").classList.contains("hidden")'), false);
    assert.equal(await evalJs(dev,
      'document.querySelector("#export-links").textContent.includes("No insurer submission was made")'), true);
    assert.equal(await evalJs(dev,
      'state.claim.audit.some((x) => x.action === "user_approved")'), true);
    assert.equal(await evalJs(dev,
      'state.claim.audit.some((x) => x.action === "package_exported")'), true);
    const downloadIds = [
      ["download-json", `claimsathi-${claimId.slice(0, 8)}.json`],
      ["download-index", "supporting-document-index.md"],
      ["download-form", "claim-preparation-sheet.html"],
      ["download-submission-guide", "claimsathi-manual-submission-checklist.md"],
    ];
    for (const [id, filename] of downloadIds) {
      await evalJs(dev, `document.querySelector("#${id}").click()`);
      const file = await waitFile(downloads, filename);
      if (id === "download-json") {
        const json = JSON.parse(file);
        assert.equal(json.claim_id, claimId);
        assert.equal(json.status, "PACKAGE_EXPORTED");
        assert.equal(json.approved_at?.length > 0, true);
        assert.match(json.disclaimer, /No insurer decision|No insurer/i);
        assert.equal(JSON.stringify(json).includes("insurer_approved_settlement_paise"), false);
      } else if (id === "download-index") {
        assert.match(file, /supporting-document index/);
        assert.match(file, /not an insurer-approved claim decision/i);
      } else if (id === "download-form") {
        assert.match(file, /Not an insurer decision/i);
        assert.match(file, /does not replace the insurer's official claim form/i);
      } else if (id === "download-submission-guide") {
        assert.match(file, /has not sent this package to an insurer/i);
      }
    }
    // Browser reload must not re-enable editing of the approved package.
    await dev.send("Page.reload", { ignoreCache: true });
    await appReady(dev);
    await waitValue(dev,
      `Boolean([...document.querySelectorAll("[data-claim]")].find((x) => x.dataset.claim === "${claimId}"))`,
      "case reappeared after reload");
    await evalJs(dev, `[...document.querySelectorAll("[data-claim]")].find((x) => x.dataset.claim === "${claimId}").click()`);
    await waitValue(dev, `state.claim?.id === "${claimId}"`, "approved case reopened");
    assert.equal(await evalJs(dev, 'state.claim.status'), "PACKAGE_EXPORTED");
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), true);
    assert.equal(await evalJs(dev, 'document.querySelector("#evidence-entry-form") === null'), true);
    // Negative new-claim journey: incomplete input cannot be approved/exported.
    await evalJs(dev, 'document.querySelector("#nav-home").click()');
    await waitValue(dev, '!document.querySelector("#home-screen").classList.contains("hidden")', "home");
    await evalJs(dev, 'document.querySelector("[data-start-locale=hinglish]").click()');
    assert.equal(await evalJs(dev,'document.querySelector("#language-select").value'),"hinglish");
    assert.equal(await evalJs(dev,'document.querySelector("[data-start-locale=hinglish]").getAttribute("aria-pressed")'),"true");
    await evalJs(dev, 'document.querySelector("#start-claim").click()');
    await waitValue(dev, 'state.claim?.status === "INTAKE"', "new empty claim");
    assert.equal(await evalJs(dev, 'state.claim.locale'),"hinglish");
    assert.equal(await evalJs(dev,'document.querySelector("#journey-progress").value'),0);
    const emptyId = await evalJs(dev, 'state.claim.id');
    await evalJs(dev, 'document.querySelector("#process-btn").click()');
    await waitValue(dev, 'state.claim?.status === "NEEDS_CLARIFICATION"', "missing-documents hold");
    assert.equal(await evalJs(dev, 'document.querySelector("#approve-btn").disabled'), true);
    assert.equal(await evalJs(dev, 'document.querySelector("#export-links").classList.contains("hidden")'), true);
    const early = await fetch(`http://127.0.0.1:${serverPort}/api/claims/${emptyId}/package`);
    assert.equal(early.status, 409);
    const noApproval = await fetch(`http://127.0.0.1:${serverPort}/api/claims/${emptyId}/approval`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmed: true }),
    });
    assert.equal(noApproval.status, 409);
    const immutable = await fetch(`http://127.0.0.1:${serverPort}/api/claims/${claimId}/answers`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ hospital: "Changed after approval" }),
    });
    assert.equal(immutable.status, 409);
    const evidenceDir = path.join(__dirname, "../work/hackathon-final-evidence");
    fs.mkdirSync(evidenceDir, { recursive: true });
    const capture = async (name) => {
      const screenshot = await dev.send("Page.captureScreenshot", {
        format: "png", captureBeyondViewport: true,
      });
      const screenshotFile = path.join(evidenceDir, name);
      fs.writeFileSync(screenshotFile, Buffer.from(screenshot.data, "base64"), { mode: 0o600 });
      console.log("BROWSER_SCREENSHOT:", screenshotFile);
    };
    await capture("browser-acceptance.png");
    await dev.send("Page.navigate", { url: `http://127.0.0.1:${serverPort}/hackathon-demo.html` });
    await waitValue(dev, 'document.readyState === "complete" && Boolean(document.querySelector("#case-tabs"))', "guided demo page");
    await waitValue(dev, 'document.querySelectorAll("#case-tabs button").length === 5 || document.querySelector("#run-status").textContent.includes("No recorded live run")', "guided demo evidence loaded");
    const recordedCaseCount = await evalJs(dev, 'document.querySelectorAll("#case-tabs button").length');
    if (recordedCaseCount > 0) {
      assert.equal(recordedCaseCount, 5);
      assert.equal(await evalJs(dev, 'document.querySelector("#run-status").textContent.includes("Recorded hosted evaluation")'), true);
      assert.equal(await evalJs(dev, 'document.querySelector("#details").textContent.includes("Structured typed JSON")'), true);
      assert.equal(await evalJs(dev,'document.querySelectorAll("#judge-agent-trace li").length'),6);
      await evalJs(dev,'document.querySelectorAll("[data-judge-case-index]")[2].click()');
      assert.equal(await evalJs(dev,
        'document.querySelectorAll("#case-tabs button")[3].getAttribute("aria-selected")'),"true");
      assert.equal(await evalJs(dev,
        'document.querySelector("#judge-agent-trace").textContent.includes("duplicate")'),true);
      await dev.send("Emulation.setDeviceMetricsOverride",{
        width:390,height:844,deviceScaleFactor:1,mobile:true
      });
      assert.equal(await evalJs(dev,`(()=>{
        const viewport=document.documentElement.clientWidth;
        const nodes=[...document.querySelectorAll(".judge-flow li,.judge-failure-grid article,.judge-trace-step")];
        return nodes.length>=14 && nodes.every(n=>{
          const r=n.getBoundingClientRect();return r.width>80&&r.left>=-1&&r.right<=viewport+1;
        });
      })()`),true);
      console.log("JUDGE_390PX_BROWSER_PASS: action timeline, source-based hold and touch navigation");
    }
    await capture("browser-five-case.png");
    console.log("GUIDED_DEMO_BROWSER_CASES:", recordedCaseCount);
    console.log("BROWSER_ACCEPTANCE_PASS: actual Chrome synthetic source review, explicit approval toggle, 4 local downloads, reload persistence, incomplete-case rejection, locked-case edit hold.");
    console.log("BROWSER_DOWNLOADS_VERIFIED:", downloadIds.map(([, name]) => name).join(", "));
    console.log("INSURER_PAYABLE_ESTIMATE: not calculated; NO_EXTERNAL_SUBMISSION: true");
  } catch (error) {
    throw Error(`${error.message}\nChrome stderr: ${chromeErr.slice(-900)}\nServer stderr: ${serverErr.slice(-900)}`);
  } finally {
    try { ws?.close(); } catch {}
    for (const child of [chrome, server]) {
      try { child.kill("SIGTERM"); } catch {}
    }
    await sleep(400);
    for (const child of [chrome, server]) {
      if (child.exitCode === null) {
        try { child.kill("SIGKILL"); } catch {}
      }
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// The native WebSocket can retain a Node event-loop handle after Chrome has
// been terminated. This standalone acceptance CLI has completed every awaited
// assertion, synchronous screenshot write and child teardown by this point.
// Exit deliberately so automated browser verification does not hang forever.
main().then(() => process.exit(0)).catch((error) => {
  console.error(error.stack || error);
  process.exit(1);
});
