// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Selective second-pass OCR. Two clearly separated layers:
//   1. analyzeRetryNeed()  - pure decision logic, no provider access.
//   2. executeRetryPlan()  - runs only the approved strategies through
//                            injected adapters, inside hard budgets.
// Nothing here can overwrite a primary OCR result or confirm a value.

const REASON = Object.freeze({
  MISSING_GRAND_TOTAL: "MISSING_GRAND_TOTAL",
  MISSING_LINE_ITEMS: "MISSING_LINE_ITEMS",
  UNRESOLVED_TABLE_ROWS: "UNRESOLVED_TABLE_ROWS",
  LABEL_RESOLVED_BY_NORMALIZATION: "LABEL_RESOLVED_BY_NORMALIZATION",
  OCR_DAMAGED_LABEL_UNRESOLVED: "OCR_DAMAGED_LABEL_UNRESOLVED",
  ARITHMETIC_DISCREPANCY: "ARITHMETIC_DISCREPANCY",
  CONFLICTING_STATED_TOTALS: "CONFLICTING_STATED_TOTALS",
  INVALID_AMOUNT_FORMAT: "INVALID_AMOUNT_FORMAT",
  EMPTY_OCR_OUTPUT: "EMPTY_OCR_OUTPUT",
  PAGE_COUNT_MISMATCH: "PAGE_COUNT_MISMATCH",
  LOW_IMAGE_QUALITY: "LOW_IMAGE_QUALITY",
  NO_UNCERTAINTY_DETECTED: "NO_UNCERTAINTY_DETECTED",
  RETRY_BUDGET_EXHAUSTED: "RETRY_BUDGET_EXHAUSTED",
  PROVIDER_UNAVAILABLE: "PROVIDER_UNAVAILABLE",
});

const STRATEGY = Object.freeze({
  NONE: "NONE",
  REPARSE: "REPARSE_EXISTING_OCR",
  REGION_OCR: "TARGETED_REGION_OCR",
  PAGE_OCR: "ALTERNATIVE_PAGE_OCR",
  HUMAN_RESCAN: "HUMAN_RESCAN_OR_VERIFICATION",
});

const RANK = { NONE: 0, REPARSE_EXISTING_OCR: 1, TARGETED_REGION_OCR: 2,
  ALTERNATIVE_PAGE_OCR: 3, HUMAN_RESCAN_OR_VERIFICATION: 4 };

const TOTAL_LABELS = ["GRAND TOTAL", "TOTAL AMOUNT", "BILL TOTAL", "NET AMOUNT", "AMOUNT PAYABLE"];
const TABLE_MARKERS = /(?:<\/?(?:table|tr|td|th)\b|\|\s*-{3,}|\|\s*[^|\n]+\s*\|\s*[^|\n]+\s*\|)/i;

function defaultBudget(env = process.env) {
  const int = (name, fallback, min, max) => {
    const parsed = Number(env[name]);
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
  };
  return {
    max_retries_per_document: int("CLAIMSATHI_OCR_RETRY_MAX_PER_DOCUMENT", 1, 0, 4),
    max_retries_per_page: int("CLAIMSATHI_OCR_RETRY_MAX_PER_PAGE", 1, 0, 2),
    max_pages_per_retry: int("CLAIMSATHI_OCR_RETRY_MAX_PAGES", 2, 1, 8),
    max_duration_ms: int("CLAIMSATHI_OCR_RETRY_MAX_MS", 60000, 1000, 300000),
    max_crop_pixels: int("CLAIMSATHI_OCR_RETRY_MAX_CROP_PIXELS", 8_000_000, 10_000, 40_000_000),
    max_concurrent: 1,
  };
}

function pageText(document, pageNumber) {
  const pages = Array.isArray(document?.pages) ? document.pages : [];
  const page = pages.find((p) => (p.page_number ?? 0) === pageNumber);
  return page ? String(page.text || "") : "";
}

function usableText(document) {
  const pages = Array.isArray(document?.pages) ? document.pages : [];
  return pages.map((p) => String(p.text || "")).join("\n").replace(/\s+/g, "").length;
}

function statedTotal(proposal) {
  return proposal?.grand_total || null;
}

function decision(document, reason_code, strategy, extra = {}) {
  return {
    reason_code,
    document_id: document?.id ?? null,
    source_sha256: document?.sha256 ?? null,
    page: extra.page ?? null,
    row_or_field: extra.row_or_field ?? null,
    primary_result_ref: extra.primary_result_ref ?? null,
    region: extra.region ?? null,
    strategy,
    retry_permitted: strategy !== STRATEGY.NONE && strategy !== STRATEGY.HUMAN_RESCAN,
    human_review_required: true,
    explanation: extra.explanation || "",
  };
}

// Pure retry-decision layer. Every trigger carries a machine-readable code and
// an explicit strategy; a local resolution deliberately yields no retry.
// A stored typed proposal nests its parsed content under structured_proposal,
// while an injected retry view is already flat. Normalise both so trigger
// analysis and comparison always read the same real fields.
function proposalView(proposal) {
  const nested = proposal?.structured_proposal;
  const source = nested || proposal || {};
  const list = (value) => (Array.isArray(value) ? value : []);
  return {
    totals: list(source.totals),
    grand_total: source.grand_total || null,
    line_items: list(source.line_items),
    unresolved_rows: list(source.unresolved_rows),
    verification: proposal?.validation || source.verification || null,
    arithmetic_status: proposal?.validation?.arithmetic_status ||
      source.arithmetic_status || null,
  };
}

function analyzeRetryNeed({ document = null, proposal = null, retryHistory = [],
  budget = defaultBudget(), providerReady = true, now = Date.now() } = {}) {
  const decisions = [];
  const add = (...args) => decisions.push(decision(document, ...args));
  const priorRuns = Array.isArray(retryHistory) ? retryHistory : [];
  const budgetSpent = priorRuns.length >= budget.max_retries_per_document;
  const canRetry = providerReady && !budgetSpent;
  const canReparse = !budgetSpent;
  const quality = document?.quality_hold || null;
  const qualityBlocked = quality?.status === "RESCAN_REQUIRED";
  const text = usableText(document);
  const items = Array.isArray(proposal?.line_items) ? proposal.line_items : [];
  const unresolved = Array.isArray(proposal?.unresolved_rows) ? proposal.unresolved_rows : [];
  const errors = Array.isArray(proposal?.verification?.errors) ? proposal.verification.errors : [];
  const total = statedTotal(proposal);
  const pageHint = (Array.isArray(document?.pages) && document.pages.length)
    ? (document.pages.at(-1)?.page_number ?? 1) : 1;
  // An OCR ordinal is not a physical PDF page. A missing final total can
  // justify a page retry only when the last OCR page is proven to be the last
  // physical page (or when the source is indisputably a single-page image/PDF).
  const trustworthyLastPage = document?.mime_type !== "application/pdf" ||
    document?.page_count === 1 ||
    (document?.page_count_check?.status !== "PAGE_COUNT_REVIEW_REQUIRED" &&
      document?.pages?.at(-1)?.physical_page === document?.page_count);
  const safeLastPageStrategy = canRetry && trustworthyLastPage ? STRATEGY.PAGE_OCR :
    STRATEGY.HUMAN_RESCAN;

  if (qualityBlocked)
    add(REASON.LOW_IMAGE_QUALITY, STRATEGY.HUMAN_RESCAN, {
      page: pageHint,
      explanation: "The uploaded image is below the safe minimum resolution. Aggressive enhancement would risk inventing characters, so a clearer scan or manual verification is required.",
    });

  if (!qualityBlocked && text === 0)
    add(REASON.EMPTY_OCR_OUTPUT, safeLastPageStrategy, {
      page: pageHint,
      explanation: canRetry
        ? "OCR returned no usable text for a document that passed the quality preflight; one alternative page pass is justified."
        : "OCR returned no usable text and no further inference is permitted; human verification is required.",
    });

  if (!qualityBlocked && text > 0 && !total)
    add(REASON.MISSING_GRAND_TOTAL, safeLastPageStrategy, {
      page: pageHint, row_or_field: "grand_total",
      explanation: "No stated bill total was recovered. A total is a required field, so one bounded re-read of the page that should carry it is justified.",
    });

  if (!qualityBlocked && text > 0 && items.length === 0)
    add(REASON.MISSING_LINE_ITEMS, canReparse ? STRATEGY.REPARSE : STRATEGY.HUMAN_RESCAN, {
      page: pageHint, row_or_field: "line_items",
      explanation: "No bill rows were parsed. A deterministic reparse of the existing OCR output is attempted first because it costs no inference.",
    });

  if (!qualityBlocked && unresolved.length > 0) {
    const reparsable = unresolved.some((row) => TABLE_MARKERS.test(String(row?.raw_text || "")));
    add(REASON.UNRESOLVED_TABLE_ROWS,
      reparsable ? STRATEGY.REPARSE :
        (canRetry && Number.isInteger(unresolved[0]?.source?.page) ?
          STRATEGY.PAGE_OCR : STRATEGY.HUMAN_RESCAN), {
        page: unresolved[0]?.source?.page ?? null,
        row_or_field: "table_rows",
        explanation: reparsable
          ? "Unparsed rows carry table markup that the layout parser can retry locally without another model call."
          : "Rows exist that the parser could not structure and no table markup is present; the page needs an independent read or human review.",
      });
  }

  // A label the existing alias table resolves is NOT a reason to spend credits.
  const normalisedLabels = Array.isArray(proposal?.totals)
    ? proposal.totals.filter((t) => t.normalization_method && t.normalization_method !== "EXACT" &&
        TOTAL_LABELS.includes(t.normalized_label)) : [];
  if (normalisedLabels.length)
    add(REASON.LABEL_RESOLVED_BY_NORMALIZATION, STRATEGY.NONE, {
      row_or_field: "total_label", page: normalisedLabels[0]?.source?.page ?? null,
      explanation: "A damaged label such as GRANDT0TAL was resolved by the constrained alias table. Values are untouched, so no retry is warranted.",
    });

  if (errors.includes("UNSUPPORTED_MONEY_FORMAT") || errors.includes("UNSUPPORTED_QUANTITY_FORMAT"))
    add(REASON.INVALID_AMOUNT_FORMAT, STRATEGY.NONE, {
      explanation: "A value failed strict format validation. Re-reading cannot be assumed to fix a malformed digit string; the field is held for human correction.",
    });

  if (errors.includes("CONFLICTING_STATED_TOTALS"))
    add(REASON.CONFLICTING_STATED_TOTALS, canRetry ? (total?.source?.geometry ? STRATEGY.REGION_OCR : STRATEGY.PAGE_OCR) : STRATEGY.HUMAN_RESCAN, {
      region: total?.source?.geometry ?? null,
      row_or_field: "grand_total", page: total?.source?.page ?? pageHint,
      explanation: "Two different stated totals were read. A second independent read of that page is useful evidence; neither value is adopted.",
    });

  // Arithmetic disagreement alone is not evidence of an OCR defect.
  if (!qualityBlocked && text > 0 && total && errors.includes("LINE_ARITHMETIC_DISCREPANCY"))
    add(REASON.ARITHMETIC_DISCREPANCY, canRetry ? STRATEGY.PAGE_OCR : STRATEGY.HUMAN_RESCAN, {
      row_or_field: "line_totals", page: pageHint,
      explanation: "A row does not reconcile. A reconciled total would not prove the digits are correct, so an independent read is requested and the conflict stays visible for a human.",
    });

  if (document?.page_count_check?.status === "PAGE_COUNT_REVIEW_REQUIRED")
    add(REASON.PAGE_COUNT_MISMATCH, STRATEGY.HUMAN_RESCAN, {
      page: null, row_or_field: "pages",
      explanation: "OCR pages do not match physical PDF pages. No physical target can be inferred merely by selecting page one. Review original pagination or provide explicit source-linked affected page evidence.",
    });

  if (!decisions.length)
    add(REASON.NO_UNCERTAINTY_DETECTED, STRATEGY.NONE, {
      explanation: "No uncertainty trigger fired; no additional hosted inference is requested.",
    });

  // Collapse to the cheapest strategy that can still make progress: a local
  // reparse outranks another paid page read when both are pending.
  let chosen = null;
  for (const d of decisions) {
    if (!d.retry_permitted) continue;
    if (chosen === null || RANK[d.strategy] < RANK[chosen]) chosen = d.strategy;
  }
  if (chosen === null) chosen = STRATEGY.NONE;
  const retryRequired = decisions.some((d) => d.retry_permitted);
  // An uncertainty that cannot be retried still has to be reported with its
  // blocker, otherwise the UI would show "nothing to do" for a real problem.
  const unresolvedUncertainty = decisions.some((d) =>
    d.reason_code !== REASON.NO_UNCERTAINTY_DETECTED &&
    d.reason_code !== REASON.LABEL_RESOLVED_BY_NORMALIZATION);
  const blocked_reason = budgetSpent ? REASON.RETRY_BUDGET_EXHAUSTED
    : (!providerReady && unresolvedUncertainty && chosen !== STRATEGY.REPARSE ?
      REASON.PROVIDER_UNAVAILABLE : null);
  return {
    analyzed_at: new Date(now).toISOString(),
    document_id: document?.id ?? null,
    source_sha256: document?.sha256 ?? null,
    retry_required: retryRequired,
    blocked_reason,
    preferred_strategy: chosen,
    budget,
    budget_exhausted: budgetSpent,
    provider_ready: Boolean(providerReady),
    decisions,
    human_review_required: true,
    // A retry never resolves verification on its own.
    resolves_automatically: false,
  };
}

// A page hint is an OCR page number, not proof of a physical PDF page.
// Only an explicit mapping, or an indisputably single-page source, permits a
// paid page retry. A mismatch intentionally yields human review rather than
// silently re-reading the beginning of a multi-page document.
function resolveRetryTargetPages({ plan, document } = {}) {
  const decisions = (plan?.decisions || []).filter(d => d.retry_permitted &&
    [STRATEGY.PAGE_OCR, STRATEGY.REGION_OCR].includes(d.strategy));
  if (document?.mime_type !== "application/pdf")
    return decisions.some(d => d.page !== 1) ?
      { pages: [], unresolved: ["IMAGE_PAGE_REFERENCE_INVALID"] } :
      { pages: [1], unresolved: [] };
  const count = document?.page_count;
  if (!Number.isInteger(count) || count < 1 || count > 8)
    return { pages: [], unresolved: ["PHYSICAL_PAGE_COUNT_UNVERIFIED"] };
  const mapped = new Set(), unresolved = [];
  for (const d of decisions) {
    if (!Number.isInteger(d.page) || d.page < 1) {
      unresolved.push("OCR_PAGE_REFERENCE_MISSING"); continue;
    }
    const matches = (document.pages || []).filter(p => p.page_number === d.page);
    if (matches.length !== 1) {
      unresolved.push("OCR_PAGE_MAPPING_AMBIGUOUS"); continue;
    }
    const physical = matches[0].physical_page;
    if (Number.isInteger(physical) && physical >= 1 && physical <= count) mapped.add(physical);
    else if (count === 1 && d.page === 1) mapped.add(1);
    else unresolved.push("OCR_PHYSICAL_PAGE_MAPPING_UNAVAILABLE");
  }
  if (!decisions.length) unresolved.push("NO_SOURCE_PAGE_EVIDENCE");
  return { pages: [...mapped].sort((a, b) => a - b), unresolved };
}

// Executes only an approved plan, never reusing the primary reading as a
// confirmed monetary value. The server reserves a retry slot before any paid
// dispatch. The installed SDK handles its own socket timeout; a timeout's
// settled cost is still UNKNOWN when usage is absent.
async function executeRetryPlan({ plan, document, sourceBuffer = null, adapters = {},
  now = Date.now, previousCandidates = [], retryModel = null,
  primaryModel = null, retryHistory = [] } = {}) {
  const attempts = [], errors = [], candidates = [...previousCandidates];
  const blocked = (reason) => ({ attempted: false, attempts, errors, candidates,
    strategy: STRATEGY.NONE, blocked_reason: reason, human_review_required: true });
  if (!plan?.retry_required) return blocked(plan?.blocked_reason || null);
  if (plan.budget_exhausted) return blocked(REASON.RETRY_BUDGET_EXHAUSTED);
  if (!plan.provider_ready && plan.preferred_strategy !== STRATEGY.REPARSE)
    return blocked(REASON.PROVIDER_UNAVAILABLE);
  const budget = plan.budget || defaultBudget();
  const deadline = now() + budget.max_duration_ms;
  let strategy = plan.preferred_strategy;
  const triggers = [...new Set(plan.decisions.filter(d => d.retry_permitted).map(d => d.reason_code))];

  if (strategy === STRATEGY.REPARSE) {
    const started = now();
    try {
      if (typeof adapters.reparse !== "function") throw Error("REPARSE_ADAPTER_UNAVAILABLE");
      const parsed = await adapters.reparse();
      attempts.push({ strategy, model: null, latency_ms: now() - started,
        status: "COMPLETED", inference_used: false, triggers });
      if (parsed) candidates.push({ candidate_id: "reparse-" + (candidates.length + 1),
        origin: "LOCAL_REPARSE", model: null, parsed, latency_ms: now() - started,
        usage: null, inference_used: false });
      return { attempted: true, attempts, errors, candidates, strategy,
        blocked_reason: null, human_review_required: true };
    } catch (e) {
      errors.push({ code: "REPARSE_FAILED", name: e?.name || "Error" });
      strategy = STRATEGY.PAGE_OCR;
    }
  }

  if (![STRATEGY.PAGE_OCR, STRATEGY.REGION_OCR].includes(strategy))
    return blocked(null);
  if (typeof adapters.ocrImage !== "function" || !retryModel) {
    errors.push({ code: "INDEPENDENT_OCR_MODEL_NOT_CONFIGURED" });
    return { ...blocked("OCR_RETRY_MODEL_REQUIRED"), strategy, errors };
  }
  if (retryModel === primaryModel && adapters.allowSameModel !== true) {
    errors.push({ code: "SECONDARY_OCR_MODEL_EQUALS_PRIMARY" });
    return { ...blocked("SECONDARY_OCR_NOT_INDEPENDENT"), strategy, errors };
  }
  const selected = resolveRetryTargetPages({ plan, document });
  errors.push(...selected.unresolved.map(code => ({ code })));
  const targets = selected.pages.slice(0, budget.max_pages_per_retry);
  if (!targets.length) {
    errors.push({ code: "NO_TRUSTWORTHY_TARGET_PAGES" });
    return { ...blocked("SOURCE_PAGE_REVIEW_REQUIRED"), strategy, errors };
  }
  const allowed = targets.filter(page => {
    const used = retryHistory.reduce((sum, run) => sum + (run.attempts || [])
      .filter(a => a.page === page && a.inference_used).length, 0);
    if (used >= budget.max_retries_per_page) {
      errors.push({ code: "PAGE_RETRY_BUDGET_EXHAUSTED", page });
      return false;
    }
    return true;
  });
  if (!allowed.length) return { ...blocked(REASON.RETRY_BUDGET_EXHAUSTED), strategy, errors };

  let pages = [];
  try {
    if (document.mime_type === "application/pdf") {
      if (typeof adapters.rasterizePdf !== "function") throw Error("RASTERIZER_UNAVAILABLE");
      const raster = await adapters.rasterizePdf(sourceBuffer, { pages: allowed });
      // Old rasterizers returning every page are acceptable only if their full
      // physical page count matches. A subset without page labels is not.
      const fullResult = raster.images.length === raster.page_count;
      pages = raster.images.map((img, index) => ({ ...img,
        page: Number.isInteger(img.page) ? img.page : fullResult ? index + 1 : null,
        format: "png" })).filter(p => allowed.includes(p.page));
      if (pages.length !== allowed.length ||
          new Set(pages.map(p => p.page)).size !== pages.length ||
          pages.some(p => !Buffer.isBuffer(p.bytes))) throw Error("RASTER_PAGE_IDENTITY_INVALID");
    } else if (Buffer.isBuffer(sourceBuffer) && allowed.includes(1)) {
      pages = [{ bytes: sourceBuffer, page: 1, sha256: document.sha256,
        format: document.mime_type === "image/jpeg" ? "jpeg" : "png" }];
    }
  } catch (e) {
    errors.push({ code: "RASTERIZE_FAILED", name: e?.name || "Error",
      detail: String(e?.message || "").slice(0, 100) });
  }
  if (!pages.length) return { ...blocked("NO_RETRY_PAGES_AVAILABLE"), strategy, errors };
  const regionDecision = plan.decisions.find(d => d.strategy === STRATEGY.REGION_OCR &&
    d.region?.bbox && d.retry_permitted);
  if (strategy === STRATEGY.REGION_OCR && (!regionDecision ||
      typeof adapters.cropRegion !== "function")) {
    errors.push({ code: "REGION_COORDINATES_UNAVAILABLE" });
    strategy = STRATEGY.PAGE_OCR;
  }
  for (const page of pages) {
    if (now() >= deadline) {
      errors.push({ code: "RETRY_DEADLINE_EXCEEDED", page: page.page }); break;
    }
    const started = now();
    let input = page, inputMetadata = null, thisStrategy = strategy;
    if (strategy === STRATEGY.REGION_OCR) {
      if (regionDecision.page !== (document.pages || [])
        .find(p => p.physical_page === page.page || (document.page_count === 1 && p.page_number === 1))?.page_number) {
        errors.push({ code: "REGION_PAGE_MISMATCH", page: page.page }); continue;
      }
      try {
        input = await adapters.cropRegion({ bytes: page.bytes,
          geometry: regionDecision.region,
          documentId: document.id,
          sourceSha256: page.sha256,
          parentSourceSha256: document.mime_type === "application/pdf" ? document.sha256 : null,
          physicalPage: page.page,
          maxPixels: budget.max_crop_pixels });
        inputMetadata = { source_document_id: document.id, source_sha256: document.sha256,
          parent_page: page.page, page_image_sha256: page.sha256,
          crop_sha256: input.sha256, crop_width: input.crop_width,
          crop_height: input.crop_height, geometry: input.region };
      } catch (e) {
        errors.push({ code: e?.code || "REGION_CROP_REJECTED", page: page.page });
        // Cropping failed validation. Do NOT pass the entire page as a region.
        // A page retry is allowed only through the normal explicitly selected
        // page strategy and its own recorded provenance.
        thisStrategy = STRATEGY.PAGE_OCR;
        input = page;
      }
    }
    const attempt = { strategy: thisStrategy, page: page.page,
      model: retryModel, primary_model: primaryModel,
      input_sha256: input.sha256, source_document_id: document.id,
      source_sha256: document.sha256, latency_ms: 0, status: "DISPATCHED",
      inference_used: true, billing_uncertain: true, triggers,
      raster_profile: page.raster_profile ?? null,
      raster_scale_to_px: page.raster_scale_to_px ?? null,
      raster_width_px: page.raster_width_px ?? null,
      raster_height_px: page.raster_height_px ?? null,
      ...inputMetadata };
    attempts.push(attempt); // Record a possibly billable dispatch even if it times out.
    try {
      const result = await adapters.ocrImage(input.bytes, input.format,
        { model: retryModel, primaryModel, operation: "retry",
          timeoutMs: Math.max(1000, deadline - now()) });
      attempt.latency_ms = now() - started;
      attempt.status = "COMPLETED";
      attempt.model = result.model || retryModel;
      attempt.billing_uncertain = !result.usage?.credits_debited;
      attempt.usage = result.usage ?? null;
      attempt.quote = result.quote ?? null;
      candidates.push({ candidate_id: "retry-" + page.page + "-" + (candidates.length + 1),
        origin: thisStrategy === STRATEGY.REGION_OCR ? "TARGETED_REGION_OCR" : "ALTERNATIVE_PAGE_OCR",
        page: page.page, source_document_id: document.id,
        source_sha256: document.sha256, input_sha256: input.sha256,
        raster_profile: page.raster_profile ?? null,
        raster_scale_to_px: page.raster_scale_to_px ?? null,
        raster_width_px: page.raster_width_px ?? null,
        raster_height_px: page.raster_height_px ?? null,
        model: attempt.model, primary_model: primaryModel,
        independent_model: attempt.model !== primaryModel,
        text: result.text ?? "", markdown: result.markdown ?? null,
        model_response: result.pages ?? null, region: inputMetadata,
        latency_ms: attempt.latency_ms,
        usage: result.usage ?? null, quote: result.quote ?? null,
        inference_used: true, verification_status: "EXTRACTED_UNVERIFIED", triggers });
    } catch (e) {
      attempt.status = "FAILED";
      attempt.latency_ms = now() - started;
      attempt.error_code = String(e?.code || "RETRY_INFERENCE_FAILED").slice(0, 100);
      errors.push({ code: "RETRY_INFERENCE_FAILED", page: page.page,
        name: e?.name || "Error", provider_code: attempt.error_code,
        billing_status: "UNKNOWN" });
      // Do not try a different paid model or repeat a failed dispatch.
    }
  }
  return { attempted: attempts.length > 0, attempts, errors, candidates,
    strategy, blocked_reason: attempts.length ? null : "NO_RETRY_DISPATCH",
    human_review_required: true };
}

module.exports = { REASON, STRATEGY, RANK, defaultBudget, proposalView,
  analyzeRetryNeed, executeRetryPlan, resolveRetryTargetPages, usableText };
