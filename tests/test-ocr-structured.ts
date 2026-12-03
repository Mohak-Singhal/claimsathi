// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { BILL_SCHEMA, buildItemizedRequest, validateItemizedJson, decodeChatProposal } =
  require("../src/ocr-structured");
const { createSIEProvider } = require("../src/sie-provider");
const text = "SYNTHETIC ONLY | ITEM | X-ray | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00 GRAND TOTAL 500.00";
const quote = "ITEM | X-ray | qty=1 | unit=500.00 | discount=0.00 | tax=0.00 | total=500.00";
const fields = { hospital_name: "", patient_name: "", invoice_number: "", invoice_date: "",
  admission_date: "", discharge_date: "", currency: "", grand_total: "500.00" };
const row = { description: "X-ray", quantity: "1", unit_price: "500.00", discount: "0.00",
  tax: "0.00", reported_total: "500.00", source_quote: quote };
const result = { ...fields, line_items: [row] };
test("documented SIE chat request contains bounded strict nested JSON schema", () => {
  const q = buildItemizedRequest("Qwen/Qwen3.5-4B", text);
  assert.equal(q.temperature, 0);
  assert.equal(q.response_format.type, "json_schema");
  assert.equal(q.response_format.json_schema.strict, true);
  assert.equal(q.response_format.json_schema.schema, BILL_SCHEMA);
  assert.equal(q.response_format.json_schema.schema.properties.line_items.type, "array");
  assert.match(q.messages[1].content, /SYNTHETIC ONLY/);
  assert.throws(() => buildItemizedRequest("../../secret", text), /PINNED_MODEL_REQUIRED/);
  assert.throws(() => buildItemizedRequest("Qwen/Qwen3.5-4B", "x".repeat(30001)), /LENGTH_INVALID/);
});
test("model proposals preserve exact OCR quote; never confer source-image validation", () => {
  const parsed = validateItemizedJson(result, text);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.data.line_items[0].source_quote_verified_in_ocr, true);
  assert.equal(parsed.data.line_items[0].verification_status, "OCR_TEXT_ANCHORED_NOT_IMAGE_VERIFIED");
  assert.equal(parsed.code, "MODEL_PROPOSAL_UNVERIFIED");
  const fake = validateItemizedJson({ ...result, line_items: [{
    ...row, source_quote: "an invented payable bill amount", reported_total: "99999.00"
  }] }, text);
  assert.equal(fake.data.line_items[0].verification_status, "UNSUPPORTED_MODEL_SUGGESTION");
  assert.ok(fake.warnings.some(x => x.code === "MODEL_SOURCE_QUOTE_UNVERIFIED"));
  const inventedDescription = validateItemizedJson({ ...result,
    line_items: [{ ...row, description: "Imagined surgery" }] }, text);
  assert.equal(inventedDescription.data.line_items[0].verification_status,
    "UNSUPPORTED_MODEL_SUGGESTION");
  assert.ok(inventedDescription.warnings.some(x =>
    x.code === "MODEL_ROW_FIELDS_NOT_IN_SOURCE_QUOTE"));
});
test("truncated or invalid model responses cannot be used as bill data", () => {
  assert.equal(decodeChatProposal({ choices: [{ finish_reason: "length",
    message: { content: JSON.stringify(result) } }] }, text).valid, false);
  assert.equal(decodeChatProposal({ choices: [{ finish_reason: "stop",
    message: { content: "{wrong" } }] }, text).code, "ITEMIZED_RESPONSE_INVALID_JSON");
  assert.equal(validateItemizedJson({ ...result, line_items: [{ ...row, tax: 5 }] },
    text).code, "ITEMIZED_RESPONSE_ROW_FIELD_INVALID");
  assert.equal(validateItemizedJson({ ...result, line_items: "not an array" },
    text).valid, false);
});
test("a mandatory nonbillable estimate and credit ceiling precede hosted inference", async () => {
  let estimates = 0, calls = 0;
  const client = {
    async estimate(endpoint, request) {
      estimates++;
      assert.equal(endpoint, "/v1/chat/completions");
      assert.equal(request.model, "Qwen/Qwen3.5-4B");
      return { estimated_credits: 3, rate_book_version: "synthetic-test-ratebook" };
    },
    async chatCompletions(request) {
      calls++;
      return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(result) } }],
        request: { creditsDebitedDecimal: "2" } };
    }
  };
  const restricted = createSIEProvider({ env: {
    SIE_BILL_STRUCTURED_MODEL: "Qwen/Qwen3.5-4B",
    SIE_ITEMIZED_MAX_ESTIMATED_CREDITS: "2"
  }, client });
  const blocked = await restricted.extractItemizedBill(text);
  assert.equal(blocked.status, "ITEMIZED_CREDIT_CAP_EXCEEDED");
  assert.equal(estimates, 1); assert.equal(calls, 0);
  const unconfigured = createSIEProvider({ env: {
    SIE_BILL_STRUCTURED_MODEL: "Qwen/Qwen3.5-4B"
  }, client });
  assert.equal((await unconfigured.extractItemizedBill(text)).status, "ITEMIZED_CREDIT_CAP_REQUIRED");
  assert.equal(calls, 0);
  const allowed = createSIEProvider({ env: {
    SIE_BILL_STRUCTURED_MODEL: "Qwen/Qwen3.5-4B",
    SIE_ITEMIZED_MAX_ESTIMATED_CREDITS: "5"
  }, client });
  const res = await allowed.extractItemizedBill(text);
  assert.equal(res.status, "MODEL_PROPOSAL_UNVERIFIED");
  assert.equal(res.data.line_items[0].description, "X-ray");
  assert.equal(res.usage.credits_debited, "2");
  assert.equal(estimates, 2); assert.equal(calls, 1);
});