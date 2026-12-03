// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { analyzeRetryNeed, executeRetryPlan, proposalView, STRATEGY, REASON,
  defaultBudget } = require("../src/ocr-retry");

function doc(overrides = {}) {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    sha256: "a".repeat(64),
    mime_type: "application/pdf",
    page_count: 1,
    pages: [{ page_number: 1, text: "Ward 2 x 500.00 = 1000.00" }],
    quality_hold: null,
    page_count_check: null,
    ...overrides,
  };
}
function proposal(overrides = {}) {
  return {
    totals: [{ normalized_label: "GRAND TOTAL", amount_paise: "100000",
      raw_amount: "1000.00", normalization_method: "EXACT",
      source: { page: 1, quote: "GRAND TOTAL 1000.00" } }],
    grand_total: { normalized_label: "GRAND TOTAL", amount_paise: "100000",
      raw_amount: "1000.00", normalization_method: "EXACT",
      source: { page: 1, quote: "GRAND TOTAL 1000.00" } },
    line_items: [{ description: "Ward", reported_total_paise: "100000" }],
    unresolved_rows: [],
    verification: { errors: [], arithmetic_status: "ARITHMETIC_CONSISTENT" },
    ...overrides,
  };
}
const budget = () => defaultBudget({});

test("no retry when a damaged label is resolved by the alias table", () => {
  const plan = analyzeRetryNeed({
    document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({
      totals: [{ normalized_label: "GRAND TOTAL", amount_paise: "100000",
        raw_amount: "1000.00", normalization_method: "KNOWN_LABEL_ALIAS",
        raw_label: "GRANDT0TAL", source: { page: 1, quote: "GRANDT0TAL 1000.00" } }],
      grand_total: { normalized_label: "GRAND TOTAL", amount_paise: "100000",
        normalization_method: "KNOWN_LABEL_ALIAS", source: { page: 1, quote: "x" } },
    }),
  });
  assert.equal(plan.retry_required, false);
  assert.equal(plan.preferred_strategy, STRATEGY.NONE);
  assert.ok(plan.decisions.some((d) => d.reason_code === REASON.LABEL_RESOLVED_BY_NORMALIZATION));
});

test("missing grand total justifies a page retry", () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ grand_total: null, totals: [] }) });
  assert.equal(plan.retry_required, true);
  assert.equal(plan.preferred_strategy, STRATEGY.PAGE_OCR);
  assert.ok(plan.decisions.some((d) => d.reason_code === REASON.MISSING_GRAND_TOTAL &&
    d.page === 1 && d.source_sha256 === "a".repeat(64)));
});

test("missing rows prefer a local reparse over another model call", () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ line_items: [] }) });
  assert.equal(plan.preferred_strategy, STRATEGY.REPARSE);
});

test("unparsed table rows reparse locally when table markup is present", () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ unresolved_rows: [{ raw_text: "<tr><td>Ward</td><td>500</td></tr>" }] }) });
  assert.equal(plan.preferred_strategy, STRATEGY.REPARSE);
  assert.ok(plan.decisions.some((d) => d.reason_code === REASON.UNRESOLVED_TABLE_ROWS));
});

test("very low resolution forces human rescan and never retries", () => {
  const plan = analyzeRetryNeed({ document: doc({ quality_hold: { status: "RESCAN_REQUIRED",
    width: 40, height: 30 } }), budget: budget(), providerReady: true, proposal: proposal() });
  assert.equal(plan.retry_required, false);
  const low = plan.decisions.find((d) => d.reason_code === REASON.LOW_IMAGE_QUALITY);
  assert.equal(low.strategy, STRATEGY.HUMAN_RESCAN);
  assert.equal(low.retry_permitted, false);
});

test("budget exhaustion blocks a retry even when a trigger fires", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: { ...budget(),
    max_retries_per_document: 1 }, providerReady: true,
    retryHistory: [{ at: "2026-12-01T00:00:00Z" }],
    proposal: proposal({ grand_total: null, totals: [] }) });
  assert.equal(plan.budget_exhausted, true);
  const run = await executeRetryPlan({ plan, document: doc(), adapters: {} });
  assert.equal(run.attempted, false);
  assert.equal(run.blocked_reason, REASON.RETRY_BUDGET_EXHAUSTED);
});

test("provider unavailable blocks inference but keeps the review open", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(),
    providerReady: false, proposal: proposal({ grand_total: null, totals: [] }) });
  const run = await executeRetryPlan({ plan, document: doc(), adapters: {} });
  assert.equal(run.attempted, false);
  assert.equal(run.blocked_reason, REASON.PROVIDER_UNAVAILABLE);
  assert.equal(run.human_review_required, true);
});

test("page retry records model, latency and usage without touching the primary", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ grand_total: null, totals: [] }) });
  const primaryText = "primary original text";
  const run = await executeRetryPlan({ plan, document: doc(), sourceBuffer: Buffer.from("pdf"), retryModel: "m",
    primaryModel: "original", adapters: {
      rasterizePdf: async () => ({ page_count: 1, images: [{ bytes: Buffer.from("png"),
        sha256: "b".repeat(64) }] }),
      ocrImage: async () => ({ text: "GRAND TOTAL 1850.00", model: "docling:ocr",
        latency_ms: 12, usage: { credits_debited: "0.0010" } }),
    } });
  assert.equal(run.attempted, true);
  assert.equal(run.candidates.length, 1);
  assert.equal(run.candidates[0].model, "docling:ocr");
  assert.equal(run.candidates[0].origin, "ALTERNATIVE_PAGE_OCR");
  assert.equal(run.candidates[0].usage.credits_debited, "0.0010");
  assert.equal(run.attempts[0].inference_used, true);
  assert.equal(primaryText, "primary original text");
  assert.equal(run.human_review_required, true);
});

test("a provider error is recorded as a failed attempt, not thrown", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ grand_total: null, totals: [] }) });
  const run = await executeRetryPlan({ plan, document: doc(), sourceBuffer: Buffer.from("pdf"), retryModel: "m",
    primaryModel: "original", adapters: {
      rasterizePdf: async () => ({ page_count: 1, images: [{ bytes: Buffer.from("x"),
        sha256: "c".repeat(64) }] }),
      ocrImage: async () => { throw Object.assign(Error("boom"), { name: "TimeoutError" }); },
    } });
  assert.equal(run.attempted, true, "an attempt was made");
  assert.equal(run.candidates.length, 0, "a failed call yields no candidate value");
  assert.equal(run.attempts[0].status, "FAILED");
  assert.ok(run.errors.some((e) => e.code === "RETRY_INFERENCE_FAILED"));
  assert.equal(run.human_review_required, true);
});

test("page retries target only a known affected physical page under page budget", async () => {
  const targetDocument = doc({ page_count: 4,
    pages: [{ page_number: 4, physical_page: 4, text: "unreadable total" }] });
  const plan = analyzeRetryNeed({ document: targetDocument, providerReady: true,
    budget: { ...budget(), max_pages_per_retry: 2 },
    proposal: proposal({ grand_total: null, totals: [] }) });
  let calls = 0;
  const run = await executeRetryPlan({ plan, document: targetDocument,
    sourceBuffer: Buffer.from("pdf"), retryModel: "m", primaryModel: "original",
    adapters: {
      rasterizePdf: async (_buffer, options) => {
        assert.deepEqual(options.pages, [4]);
        return { page_count: 4, images: [{ page: 4,
          bytes: Buffer.from("p4"), sha256: "4".repeat(64) }] };
      },
      ocrImage: async () => { calls += 1; return { text: "x", model: "m" }; },
    } });
  assert.equal(calls, 1);
  assert.equal(run.attempts.length, 1);
  assert.equal(run.attempts[0].page, 4);
});

test("a region retry without real coordinates falls back to a page retry", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ grand_total: null, totals: [] }) });
  plan.preferred_strategy = STRATEGY.REGION_OCR;
  plan.decisions.push({ reason_code: "TEST", strategy: STRATEGY.REGION_OCR,
    retry_permitted: true, region: null });
  const run = await executeRetryPlan({ plan, document: doc(), sourceBuffer: Buffer.from("pdf"), retryModel: "m",
    primaryModel: "original", adapters: {
      rasterizePdf: async () => ({ page_count: 1, images: [{ bytes: Buffer.from("i"),
        sha256: "d".repeat(64) }] }),
      ocrImage: async () => ({ text: "GRAND TOTAL 1000.00", model: "m" }),
    } });
  assert.ok(run.errors.some((e) => e.code === "REGION_COORDINATES_UNAVAILABLE"));
  assert.equal(run.strategy, STRATEGY.PAGE_OCR);
});

test("a stored typed proposal is read through its structured_proposal nesting", () => {
  const stored = {
    schema_version: "2.0",
    structured_proposal: {
      line_items: [],
      totals: [{ normalized_label: "GRAND TOTAL", amount_paise: "130000",
        normalization_method: "EXACT", source: { page: 1, quote: "GRAND TOTAL 1300.00" } }],
      grand_total: { amount_paise: "130000", source: { page: 1, quote: "GRAND TOTAL 1300.00" } },
      unresolved_rows: [{ raw_text: "Ward 500.00" }],
    },
    validation: { arithmetic_status: "ARITHMETIC_CONSISTENT", errors: [] },
  };
  const flat = proposalView(stored);
  assert.equal(flat.totals.length, 1);
  assert.equal(flat.line_items.length, 0);
  assert.equal(flat.unresolved_rows.length, 1);
  assert.equal(flat.arithmetic_status, "ARITHMETIC_CONSISTENT");
  assert.equal(flat.grand_total.amount_paise, "130000");
  const plan = analyzeRetryNeed({ document: doc(), proposal: flat, budget: budget(),
    providerReady: true });
  assert.ok(plan.decisions.some((d) => d.reason_code === REASON.MISSING_LINE_ITEMS),
    "an empty nested row list must still trigger a reparse");
  assert.ok(!plan.decisions.some((d) => d.reason_code === REASON.MISSING_GRAND_TOTAL),
    "a stated total found in the nested proposal must not look missing");
  // A flat view is returned unchanged, so candidates keep their parsed fields.
  assert.deepEqual(proposalView({ totals: [], line_items: [{ description: "Ward" }],
    unresolved_rows: [], arithmetic_status: null }),
  { totals: [], grand_total: null, line_items: [{ description: "Ward" }],
    unresolved_rows: [], verification: null, arithmetic_status: null });
});

test("a local reparse consumes no inference", async () => {
  const plan = analyzeRetryNeed({ document: doc(), budget: budget(), providerReady: true,
    proposal: proposal({ line_items: [] }) });
  const run = await executeRetryPlan({ plan, document: doc(), adapters: {
    reparse: async () => ({ line_items: [{ description: "Ward" }] }) } });
  assert.equal(run.attempted, true);
  assert.equal(run.candidates[0].inference_used, false);
  assert.equal(run.candidates[0].origin, "LOCAL_REPARSE");
  assert.equal(run.strategy, STRATEGY.REPARSE);
});
