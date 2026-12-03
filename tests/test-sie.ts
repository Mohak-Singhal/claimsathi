// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createSIEProvider, parseGuardResult, parseQwenGuardResult, usageMetadata } = require("../src/sie-provider");

test("SIE classifier guard allows only a valid safe verdict", async () => {
  let seen;
  const provider = createSIEProvider({
    env: { SIE_BASE_URL: "http://sie.invalid" },
    client: { extract: async (model, item, options) => {
      seen = { model, item, options };
      return { classifications: [{ label: "safe", score: 0.99 }, { label: "unsafe", score: 0.01 }] };
    } },
  });
  const result = await provider.guard("Your documents are ready to review.");
  assert.equal(result.allowed, true);
  assert.equal(result.verdict, "safe");
  assert.equal(seen.item.text, "Your documents are ready to review.");
  assert.deepEqual(seen.options.labels, ["safe", "unsafe"]);
});

test("SIE classifier guard holds unsafe, missing and malformed classifications", () => {
  assert.equal(parseGuardResult({ classifications: [{ label: "unsafe", score: 0.9 }] }).allowed, false);
  assert.equal(parseGuardResult({ classifications: [] }).allowed, false);
  assert.equal(parseGuardResult({ classifications: [{ label: "unknown", score: 1 }] }).allowed, false);
  assert.equal(parseGuardResult({}).allowed, false);
});

test("Qwen3Guard reviews English, Hindi and Hinglish assistant responses", async () => {
  const seen = [];
  const provider = createSIEProvider({
    env: { SIE_BASE_URL: "https://api.superlinked.com", SIE_API_KEY: "test-key" },
    client: { chatCompletions: async (request) => {
      seen.push(request);
      return { choices: [{ message: { content: "Safety: Safe\nCategories: None" } }] };
    } },
  });
  const hindi = await provider.guard("आपका दस्तावेज़ तैयार है।", "hi");
  const hinglish = await provider.guard("Aapka document review ke liye ready hai.", "hinglish");
  assert.equal(hindi.allowed, true);
  assert.equal(hinglish.allowed, true);
  assert.equal(seen.length, 2);
  assert.equal(seen[0].model, "Qwen/Qwen3Guard-Gen-4B");
  assert.equal(seen[0].messages[1].role, "assistant");
  assert.equal(seen[0].messages[1].content, "आपका दस्तावेज़ तैयार है।");
  assert.equal(seen[0].temperature, 0);
  assert.equal(seen[0].max_completion_tokens, 64);
});

test("Qwen3Guard allows only a parsed Safe verdict", () => {
  assert.equal(parseQwenGuardResult("Safety: Safe\nCategories: None").allowed, true);
  assert.equal(parseQwenGuardResult("Safety: Unsafe\nCategories: PII").allowed, false);
  assert.equal(parseQwenGuardResult("Safety: Controversial\nCategories: None").allowed, false);
  assert.equal(parseQwenGuardResult("Safe").allowed, false);
  assert.equal(parseQwenGuardResult("").allowed, false);
});

test("SIE usage metadata exposes reported debits without treating missing values as zero", () => {
  assert.deepEqual(usageMetadata({ request: { id: "req-synthetic", creditsDebitedDecimal: "0.000123", rateBookVersion: "rates-test", usage: { inputTokens: 20, outputTokens: 5 }, servedBy: "remote" } }), {
    request_id: "req-synthetic", credits_debited: "0.000123", rate_book_version: "rates-test", input_tokens: 20, output_tokens: 5, served_by: "remote",
  });
  assert.equal(usageMetadata({}).credits_debited, null);
});

test("SIE guard fails closed when no provider is configured", async () => {
  const provider = createSIEProvider({ env: {} });
  assert.deepEqual(await provider.guard("A generated message."), {
    allowed: false,
    verdict: "unavailable",
    reason: "not_configured",
  });
});
