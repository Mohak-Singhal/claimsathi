// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Claim action router — every request matching
//   /api/claims/<uuid>[/<action>]
// is dispatched here instead of from a 1,268-line branch inside server.js.
//
// The handler bodies were moved verbatim; behaviour is unchanged. Only the
// plumbing differs: the server helpers arrive through `deps`, and authRuntime
// is read through `getAuthRuntime()` because it is assigned after startup.
//
// Contract: returns `null` when no claim action matched, so the caller keeps
// routing. Anything else — including `undefined` after an early `return` that
// already wrote a response — means this router handled the request.

// Explicit Node hashing: without this, `crypto` here is the Web Crypto global,
// which has no createHash.
const crypto = require("node:crypto");
const { guardGeneratedPayload } = require("./outgoing-message-guard");

const CLAIM_ACTION_PATTERN =
  /^\/api\/claims\/([a-f0-9-]{36})(?:\/(documents|process|answers|approval|package|sie-analyze|sie-image-qa|sie-visual-bill|visual-bill-ack|sie-expense-classify|readiness|readiness-decide|readiness-translate|privacy-screen|sie-guard|sie-enrich|qa|retry-ocr|reconcile|financial-ledger|financial-scenario|source-evidence|source-evidence-review|insurer-form|bill-review))?$/

const CLAIM_ACTIONS = Object.freeze(["documents", "process", "answers", "approval", "package", "sie-analyze", "sie-image-qa", "sie-visual-bill", "visual-bill-ack", "sie-expense-classify", "readiness", "readiness-decide", "readiness-translate", "privacy-screen", "sie-guard", "sie-enrich", "qa", "retry-ocr", "reconcile", "financial-ledger", "financial-scenario", "source-evidence", "source-evidence-review", "insurer-form", "bill-review"]);

// Method + action to handler: every claim subroute is one named function, so a
// route can be read, reviewed and tested on its own.

function createClaimRoutes(deps) {
  // The server's helpers, injected explicitly: this module keeps no hidden
  // globals, so every dependency a handler uses is visible in this list.
  const {
    MAX_FILE,
    MIME,
    acquireOCRInferenceLease,
    amountPaise,
    analyzeRetryNeed,
    appendGlobalAudit,
    applyBillReview,
    assessFinancialRuleReadiness,
    bodyJson,
    buildBillReview,
    buildPolicyClausePool,
    buildTypedBillProposal,
    candidateComparisonView,
    compareCandidates,
    createFinancialLedger,
    cropSourceRegion,
    crosscheckFact,
    defaultBudget,
    deliverGuarded,
    draftClaimAnswer,
    error,
    evaluateWorkflow,
    event,
    executeRetryPlan,
    extractTextFile,
    findExpenseMentions,
    findFileType,
    getExpenseCandidates,
    guardMessage,
    hasPurposeConsent,
    inspectImageQuality,
    json,
    kinds,
    normalizeExpensePhrase,
    now,
    ocrCacheKey,
    path,
    prepareInsurerClaimForm,
    processCase,
    processDocument,
    parseNativePdfFields,
    nativePdfFieldEvidence,
    proposalView,
    rasterizePdfPages,
    readCase,
    readUploadedBytes,
    recordFact,
    recordRequestConsent,
    refreshBillReview,
    retryDocumentView,
    reusableOcr,
    runEnrichment,
    safeText,
    securityConfig,
    selectExpenseTerm,
    sie,
    simulateFinancialScenario,
    summarizeEvidence,
    uploadedSourceBytesIntact,
    withCaseMutationLock,
    writeCase,
    writeUploadedBytes,
    getAuthRuntime,
  } = deps;

  const ACTION_HANDLERS = Object.freeze({
    "POST sie-expense-classify": handleSieExpenseClassify,
    "POST sie-visual-bill": handleSieVisualBill,
    "POST visual-bill-ack": handleVisualBillAck,
    "POST sie-image-qa": handleSieImageQa,
    "POST sie-analyze": handleSieAnalyze,
    "POST bill-review": handleBillReview,
    "POST sie-enrich": handleSieEnrich,
    "POST retry-ocr": handleRetryOcr,
    "POST qa": handleQa,
    "POST sie-guard": handleSieGuard,
    "POST source-evidence": handleSourceEvidence,
    "POST source-evidence-review": handleSourceEvidenceReview,
    "POST financial-scenario": handleFinancialScenario,
    "POST financial-ledger": handleFinancialLedger,
    "POST reconcile": handleReconcile,
    "POST documents": handleDocuments,
    "POST answers": handleAnswers,
    "POST process": handleProcess,
    "POST approval": handleApproval,
    "GET insurer-form": handleInsurerForm,
    "GET package": handlePackage,
  });

  // POST /api/claims/:id/sie-expense-classify
  async function handleSieExpenseClassify(req, res, u, { c, id, action }) {
    if(c.approved_at)return error(res,409,"CLAIM_LOCKED","Approved claims cannot run expense inference.");
    const b=await bodyJson(req,res);if(!b)return;
    if(b.processing_consent!==true||
      (securityConfig.mode==="oidc"&&!hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
      return error(res,422,"PROCESSING_CONSENT_REQUIRED","Review and confirm the SIE processing consent first.");
    const doc=(c.documents||[]).find(d=>d.id===b.document_id&&d.kind==="hospital_bill");
    const item=doc?.bill_review?.items?.find(row=>row.id===b.item_id);
    if(!doc||!item||!doc.extraction||doc.bill_review.source_sha256!==doc.sha256)
      return error(res,422,"EXPENSE_ROW_SOURCE_REQUIRED","Select an OCR-extracted hospital-bill line for classification.");
    if(!uploadedSourceBytesIntact(c,doc.id))
      return error(res,409,"EXPENSE_ROW_SOURCE_STALE","The original bill source could not be verified.");
    const {
      cleanRowDescription,buildExpenseClassification,currentExpenseClassification,expenseReviewSourceIsCurrent
    }=require("./sie-expense-classifier");
    if(!expenseReviewSourceIsCurrent(doc))
      return error(res,409,"EXPENSE_OCR_REVIEW_STALE","The extracted text changed; rerun OCR bill review.");
    try {cleanRowDescription(item.extracted?.description);}
    catch {return error(res,422,"EXPENSE_ROW_TEXT_REQUIRES_PRIVATE_REVIEW",
      "This row must be reviewed locally before sending to an external classifier.");}
    const model=process.env.SIE_EXPENSE_CLASSIFY_MODEL;
    const cap=process.env.SIE_EXPENSE_CLASSIFY_MAX_ESTIMATED_CREDITS;
    if(!model||!cap)
      return error(res,503,"EXPENSE_CLASSIFIER_NOT_ACTIVATED",
        "An operator-approved classification model and per-request credit limit are required.");
    const cached=currentExpenseClassification(doc,item,model);
    if(cached&&b.force_reprocess!==true)return json(res,200,{...cached,cache_hit:true});
    const status=await sie.status();
    if(!status.ready)return error(res,503,"SIE_UNAVAILABLE","SIE is not ready; no expense row was sent.");
    const snapshot={document_sha256:doc.sha256,
      ocr_text_sha256:doc.bill_review.source_text_sha256,
      review_revision:doc.bill_review.review_revision??0,
      item_description:item.extracted.description};
    let inference;
    try{inference=await sie.classifyExpenseRow(snapshot.item_description);}
    catch{return error(res,503,"EXPENSE_CLASSIFIER_MODEL_OR_BUDGET_UNAVAILABLE",
      "Model availability, quoted budget or inference failed. No result was accepted.");}
    const proposal=buildExpenseClassification({document:doc,item,modelResponse:inference.result,
      model:inference.model,estimatedCredits:inference.estimated_credits,at:now()});
    let saved=false;
    try{
      withCaseMutationLock(id,()=>{
        const current=readCase(id),latest=current?.documents?.find(d=>d.id===doc.id);
        const row=latest?.bill_review?.items?.find(r=>r.id===item.id);
        if(!current||current.approved_at||!latest||!row||
           latest.sha256!==snapshot.document_sha256||
           !expenseReviewSourceIsCurrent(latest)||
           latest.bill_review?.source_text_sha256!==snapshot.ocr_text_sha256||
           (latest.bill_review.review_revision??0)!==snapshot.review_revision||
           row.extracted?.description!==snapshot.item_description||
           !uploadedSourceBytesIntact(current,latest.id))return;
        latest.expense_classifications||={};
        latest.expense_classifications[row.id]=proposal;
        event(current,"sie_expense_classification_proposed",{
          document_id:latest.id,source_sha256:latest.sha256,
          row_id:row.id,reason_code:proposal.status,model:inference.model});
        writeCase(current);
        saved=true;
      });
    }catch(e){if(e.code!=="CASE_MUTATION_BUSY")throw e;}
    if(!saved)return error(res,409,"EXPENSE_CLASSIFICATION_SOURCE_CONFLICT",
      "This row or claim changed while inference ran. No stale proposal was saved.");
    return json(res,200,proposal);
  }

  // POST /api/claims/:id/sie-visual-bill
  async function handleSieVisualBill(req, res, u, { c, id, action }) {
    if(c.approved_at)return error(res,409,"CLAIM_LOCKED","Approved claims cannot run new visual inference.");
    const b=await bodyJson(req,res);if(!b)return;
    if(b.processing_consent!==true ||
      (securityConfig.mode==="oidc"&&!hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
      return error(res,422,"PROCESSING_CONSENT_REQUIRED","Review and confirm SIE image-processing consent.");
    const doc=(c.documents||[]).find(d=>d.id===b.document_id&&d.kind==="hospital_bill"&&
      ["image/png","image/jpeg"].includes(d.mime_type));
    if(!doc||!doc.bill_review||doc.bill_review.source_sha256!==doc.sha256)
      return error(res,422,"VISUAL_BILL_OCR_REQUIRED","Select an already OCR-processed PNG or JPEG hospital bill.");
    if(!uploadedSourceBytesIntact(c,doc.id))
      return error(res,409,"VISUAL_BILL_SOURCE_STALE","Original bill bytes are not intact.");
    const {compareVisualBill,visualReviewIsCurrent}=require("./visual-bill-verification");
    if(b.force_reprocess!==true&&visualReviewIsCurrent(doc))
      return deliverGuarded(res,200,c,{...doc.visual_verification,cache_hit:true});
    if(!process.env.SIE_IMAGE_QA_MODEL||!process.env.SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS)
      return error(res,503,"IMAGE_QA_NOT_CONFIGURED","Configure a reviewed image model and per-request credit limit.");
    const status=await sie.status();
    if(!status.ready)return error(res,503,"SIE_UNAVAILABLE","SIE is not ready. No image was sent.");
    let response;
    try {response=await sie.askImage(readUploadedBytes(c.id,doc.id),doc.mime_type,"verification");}
    catch {return error(res,503,"VISUAL_BILL_INFERENCE_UNAVAILABLE","Visual model, capability, or budget unavailable; nothing was accepted.");}
    // Prevent a previously reviewed result from being reused if source or OCR changed.
    const record=compareVisualBill({rawAnswer:response.answer,document:doc,
      billReview:doc.bill_review,model:response.model,estimatedCredits:response.estimated_credits,at:now()});
    // The observation is persisted inside the document (a source-preserving
    // container excluded from response-time rewriting). Guard it *before*
    // persistence so later claim reads cannot re-expose an unsafe model draft.
    if (record.observations?.notes) {
      const checked=await guardMessage({
        text:record.observations.notes,locale:c.locale,recipient:"claimant",
        consent:b.processing_consent===true &&
          (securityConfig.mode!=="oidc" ||
            hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)),
        provider:sie
      });
      record.observations.notes=checked.message;
      c.message_guard_records||=[];
      c.message_guard_records.push({...checked,message:undefined});
      c.message_guard_records=c.message_guard_records.slice(-150);
    }
    doc.visual_verification=record;
    event(c,"visual_bill_verification_proposed",{document_id:doc.id,source_sha256:doc.sha256,
      status:record.status,warning_codes:record.warnings,model:response.model});
    writeCase(c);
    return deliverGuarded(res,200,c,record);
  }

  // POST /api/claims/:id/visual-bill-ack
  async function handleVisualBillAck(req, res, u, { c, id, action }) {
    if(c.approved_at)return error(res,409,"CLAIM_LOCKED","Approved claims cannot change review state.");
    const b=await bodyJson(req,res);if(!b)return;
    if(b.acknowledged!==true)return error(res,422,"VISUAL_REVIEW_ACK_REQUIRED","Explicit review acknowledgement required.");
    const doc=(c.documents||[]).find(d=>d.id===b.document_id&&d.kind==="hospital_bill");
    const {visualReviewIsCurrent}=require("./visual-bill-verification");
    if(!doc||!doc.visual_verification)return error(res,404,"VISUAL_REVIEW_NOT_FOUND","Run visual verification first.");
    if(!uploadedSourceBytesIntact(c,doc.id)||!visualReviewIsCurrent(doc))
      return error(res,409,"VISUAL_REVIEW_STALE","Source or OCR changed; rerun visual verification.");
    if(b.source_sha256!==doc.sha256||b.ocr_text_sha256!==doc.visual_verification.ocr_text_sha256)
      return error(res,409,"VISUAL_REVIEW_SOURCE_MISMATCH","Review must match the exact source and OCR text.");
    doc.visual_verification.human_review={status:"CLAIMANT_ACKNOWLEDGED_NOT_VERIFIED",
      at:now(),actor_id:req.claimsathiActor?.user_id||"synthetic-local-demo"};
    event(c,"visual_bill_warning_acknowledged",{document_id:doc.id,
      warning_codes:doc.visual_verification.warnings});
    writeCase(c);
    return deliverGuarded(res,200,c,doc.visual_verification);
  }

  // POST /api/claims/:id/sie-image-qa
  async function handleSieImageQa(req, res, u, { c, id, action }) {
    if (c.approved_at) return error(res,409,"CLAIM_LOCKED","Approved claims cannot run new visual inferences.");
    const b=await bodyJson(req,res);
    if (!b) return;
    if (b.processing_consent!==true ||
        (securityConfig.mode==="oidc" && !hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
      return error(res,422,"PROCESSING_CONSENT_REQUIRED","Consent for SIE image processing is required.");
    const doc=(c.documents||[]).find(d=>d.id===b.document_id);
    if (!doc || !["image/png","image/jpeg"].includes(doc.mime_type))
      return error(res,422,"IMAGE_QA_IMAGE_REQUIRED","Select a PNG or JPEG image already uploaded to this claim.");
    if(!require("./sie-image-qa").QUESTIONS[b.question_key])
      return error(res,422,"IMAGE_QA_QUESTION_INVALID","Choose one of the supported visual-review questions.");
    if(!uploadedSourceBytesIntact(c,doc.id))
      return error(res,409,"IMAGE_QA_SOURCE_STALE","The uploaded image bytes no longer match their source hash.");
    if(!process.env.SIE_IMAGE_QA_MODEL || !process.env.SIE_IMAGE_QA_MAX_ESTIMATED_CREDITS)
      return error(res,503,"IMAGE_QA_NOT_CONFIGURED","An explicitly reviewed vision model and per-request credit cap are required.");
    const status=await sie.status();
    if(!status.ready)return error(res,503,"SIE_UNAVAILABLE","SIE is not ready; no image was sent.");
    let answer;
    try {answer=await sie.askImage(readUploadedBytes(c.id,doc.id),doc.mime_type,b.question_key);}
    catch {return error(res,503,"IMAGE_QA_MODEL_OR_BUDGET_UNAVAILABLE","Vision capability, quotation, or inference unavailable. No visual answer was accepted.");}
    event(c,"sie_image_qa_completed",{document_id:doc.id,source_sha256:doc.sha256,question_key:b.question_key,model:answer.model,review_only:true});
    writeCase(c);
    // A vision-model answer is outward-facing generated language, not source
    // pixels. The claim's central guard must approve it before transmission.
    return deliverGuarded(res,200,c,{...answer,document_id:doc.id,source_sha256:doc.sha256,
      note:"Visual suggestion only. Verify against the original image. Not a coverage, diagnosis, claim approval or payable decision."});
  }

  // POST /api/claims/:id/sie-analyze
  async function handleSieAnalyze(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
    const b = await bodyJson(req, res);
    if (!b) return;
    if (b.processing_consent !== true || (securityConfig.mode==="oidc"&&!hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
      return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that these files may be processed by the configured SIE service.");
    const offline = process.env.CLAIMSATHI_OFFLINE === "1";
    const status = offline ? { ready: true, mode: "offline" } : await sie.status();
    if (!status.ready)
      return error(res, 503, "SIE_UNAVAILABLE", "SIE is not configured or not ready. No document was sent.");
    recordRequestConsent(c, b);
    if (!offline && b.force_reprocess !== true && c.documents.length > 0 &&
        c.documents.every(doc => reusableOcr(doc, sie, process.env,
          uploadedSourceBytesIntact(c, doc.id)))) {
      // Existing derived content is stored inside the original case's
      // access-controlled storage, never in a process-global PHI cache.
      event(c, "sie_ocr_cached_result_reused", { count: c.documents.length });
      writeCase(c);
      return deliverGuarded(res, 200, c, {
        claim_id: c.id, status: c.status, cache_hit: true,
        inference_runs: c.inference_runs, workflow_preview: c.workflow_preview,
        documents: c.documents.map(doc => ({ document_id: doc.id, kind: doc.kind,
          text: doc.extraction.text, structured: doc.extraction.structured,
          processing_status: "CACHED_SOURCE_BOUND_RESULT" })),
        note: "Previously consented source-bound OCR results were reused without new inference."
      });
    }
    // The initial OCR request performs awaited provider calls. A claimant
    // can correct a field meanwhile; its newer review must not be replaced
    // by this older in-memory processing snapshot at the final write.
    const sourceReviewSnapshot = new Map(c.documents.map(d => [d.id, {
      sha256: d.sha256, review_revision: d.bill_review?.review_revision ?? 0,
      extraction_revision: d.bill_review?.source_text_sha256 ?? null,
      retry_runs: d.ocr_retry_runs?.length ?? 0,
    }]));
    const started = Date.now();
    const results = [];
    for (const doc of c.documents) {
      const bytes = readUploadedBytes(id, doc.id);
      let extraction, pipeline = null;
      if (["application/pdf", "image/png", "image/jpeg"].includes(doc.mime_type)) {
        try {
          pipeline = await processDocument({
            id: doc.id, filename: doc.name, mimeType: doc.mime_type, buffer: bytes,
            provider: sie, kind: doc.kind,
            // Prefer complete native PDF text when Poppler validates all
            // physical pages; scanned/partial text falls back to hosted OCR.
            // Set CLAIMSATHI_NATIVE_PDF_TEXT=0 for forced hosted PDF OCR.
            nativeText: process.env.CLAIMSATHI_NATIVE_PDF_TEXT !== "0",
            allowHosted: !offline
          });
        } catch {
          // No SIE exception message is persisted: SDK exceptions may contain
          // request metadata. The intact uploaded source remains reviewable.
          pipeline = { error_code: "OCR_PROVIDER_OR_PIPELINE_UNAVAILABLE" };
        }
        if (pipeline.error_code) {
          if (pipeline.document) {
            const partial = pipeline.document;
            doc.extraction_quality_hold = partial.quality_hold || {
              code: pipeline.error_code, source_sha256: doc.sha256
            };
            doc.last_ocr_attempt = {
              source_sha256: partial.sha256,
              model: partial.extraction?.engine || null,
              status: "REVIEW_REQUIRED",
              error_code: pipeline.error_code,
              page_evidence: partial.pages.map(page => ({
                page_number: page.page_number, physical_page: page.physical_page,
                extraction_method: page.extraction_method, source_sha256: partial.sha256,
                text: page.text, source_text_candidate: page.source_text_candidate,
                alternate_ocr_candidate: page.alternate_ocr_candidate,
                raster_sha256: page.raster_sha256, model: page.model,
                candidate_conflict: page.candidate_conflict
              }))
            };
          }
          doc.ocr_processing_attempts ||= [];
          doc.ocr_processing_attempts.push({
            code: pipeline.error_code, source_sha256: doc.sha256, at: now(),
            status: "REVIEW_REQUIRED"
          });
          if (doc.kind === "hospital_bill" && !doc.bill_review)
            doc.bill_review = buildBillReview({
              documentId: doc.id, documentSha256: doc.sha256, text: "", model: null
            });
          results.push({ document_id: doc.id, kind: doc.kind,
            processing_status: "REVIEW_REQUIRED", error_code: pipeline.error_code,
            page_evidence: pipeline.document?.pages.map(page => ({
              page_number: page.page_number, physical_page: page.physical_page,
              extraction_method: page.extraction_method, text: page.text,
              source_text_candidate: page.source_text_candidate,
              alternate_ocr_candidate: page.alternate_ocr_candidate,
              raster_sha256: page.raster_sha256,
              candidate_conflict: page.candidate_conflict,
              source_sha256: pipeline.document.sha256
            })) || null });
          continue; // Preserve any preceding successful extraction and corrections.
        }
        const source = pipeline.document;
        delete doc.extraction_quality_hold;
        delete doc.last_ocr_attempt;
        extraction = {
          text: source.pages.map(page => page.text).join("\f"),
          model: source.extraction.engine, latency_ms: source.latency_ms ?? 0,
          usage: source.usage || null, ocr_audit: source.ocr_audit || null,
          quality_hold: source.quality_hold || null,
          page_count_check: source.page_count_check || null,
          page_evidence: source.pages.map(page => ({ page_number: page.page_number,
            physical_page: page.physical_page, extraction_method: page.extraction_method,
            source_sha256: source.sha256, model: page.model || null,
            raster_sha256: page.raster_sha256 || null,
            candidate_conflict: page.candidate_conflict === true }))
        };
      } else if (doc.mime_type === "text/plain")
        extraction = { text: doc.text_content || bytes.toString("utf8"), model: "text/plain-local", latency_ms: 0 };
      else if (doc.mime_type.startsWith("audio/") && offline) {
        results.push({ document_id: doc.id, kind: doc.kind,
          processing_status: "REVIEW_REQUIRED", reason_code: "AUDIO_PROCESSING_DISABLED_OFFLINE" });
        continue;
      } else if (doc.mime_type.startsWith("audio/"))
        extraction = await sie.transcribe(bytes, doc.mime_type.slice(6));
      else if (doc.mime_type.startsWith("image/")) {
        doc.ocr_processing_attempts ||= [];
        doc.ocr_processing_attempts.push({
          code: "UNSUPPORTED_OCR_IMAGE_FORMAT", source_sha256: doc.sha256,
          at: now(), status: "REVIEW_REQUIRED"
        });
        results.push({ document_id: doc.id, kind: doc.kind,
          processing_status: "REVIEW_REQUIRED", error_code: "UNSUPPORTED_OCR_IMAGE_FORMAT" });
        continue;
      } else continue;
      const fullText = String(extraction.text || "");
      const text = fullText.slice(0, 30000);
      let structured;
      try {
        structured = offline
          ? { data: parseNativePdfFields(text), evidence: nativePdfFieldEvidence(text, {
              sourceSha256: doc.sha256,
              model: extraction.model === "native-pdftotext" ? extraction.model : "text/plain-local" }),
              model: "local-source-text-fields",
              latency_ms: 0, usage: null, status: "LOCAL_SOURCE_TEXT_PARSE_REVIEW_REQUIRED" }
          : text ? await sie.extract(text, {
        type: "object",
        properties: {
          patient_name: { type: "string", description: "Patient or insured person name" },
          policy_number: { type: "string", description: "Policy number" },
          uin: { type: "string", description: "Insurance product UIN" },
          hospital: { type: "string", description: "Hospital name" },
          admission_date: { type: "string", description: "Hospital admission date exactly as printed" },
          discharge_date: { type: "string", description: "Hospital discharge date exactly as printed" },
          invoice_number: { type: "string", description: "Invoice or receipt number" },
          total_bill_rupees: { type: "string", description: "Final grand or bill total payable, labeled total; ignore individual line item amounts" },
          paid_rupees: { type: "string", description: "Amount explicitly paid by the claimant, distinct from billed total" },
          reimbursed_rupees: { type: "string", description: "Amount explicitly reimbursed or settled by the insurer, distinct from bill total" },
        },
        }) : { data: null, model: sie.models.extraction, latency_ms: 0 };
      } catch {
        // OCR provenance and claimant review must survive a separate
        // hosted structured-extraction model outage. Never infer fields.
        structured = { data: null, model: sie.models.extraction, latency_ms: 0,
          usage: null, error_code: "STRUCTURED_EXTRACTION_UNAVAILABLE" };
      }
      // Optional nested SIE extraction is opt-in and consumes additional
      // credits only when explicitly configured. The deterministic OCR rows
      // remain authoritative *proposals*, independent of model JSON quality.
      let itemized = null;
      if (pipeline?.proposal && process.env.SIE_ITEMIZED_EXTRACTION === "1" &&
          process.env.SIE_BILL_STRUCTURED_MODEL && text) {
        try { itemized = await sie.extractItemizedBill(text); }
        catch { itemized = { data: null, model: process.env.SIE_BILL_STRUCTURED_MODEL,
          error_code: "ITEMIZED_EXTRACTION_UNAVAILABLE" }; }
      }
      const analysis = pipeline?.proposal ?
        buildTypedBillProposal(pipeline.document, itemized?.data ? itemized : structured) : null;
      if (analysis) {
        analysis.processing.status = fullText.length > text.length ?
          "COMPLETED_WITH_LEGACY_TEXT_TRUNCATION_REVIEW" : "COMPLETED_WITH_REVIEW";
        analysis.structured_extraction_status = itemized?.error_code ||
          itemized?.status || (structured.data ? "SUMMARY_MODEL_PROPOSAL_UNVERIFIED" : "UNAVAILABLE");
      }
      const previousReview = doc.bill_review || null;
      if (doc.extraction) {
        doc.extraction_history ||= [];
        doc.extraction_history.push({ ...doc.extraction });
      }
      if (doc.kind === "hospital_bill" && previousReview) {
        doc.bill_review_history ||= [];
        doc.bill_review_history.push(structuredClone(previousReview));
      }
      doc.extraction = { text, model: extraction.model, latency_ms: extraction.latency_ms,
        usage: extraction.usage || null, ocr_audit: extraction.ocr_audit || null,
          page_evidence: extraction.page_evidence || null,
        quality_hold: extraction.quality_hold || null,
        page_count_check: extraction.page_count_check || null,
        text_truncated_for_legacy_consumers: fullText.length > text.length,
        ocr_json: analysis,
        ocr_config_sha256: analysis ? ocrCacheKey(doc, sie, process.env) : null,
        structured: structured.data,
        structured_evidence: structured.evidence || null,
        structured_status: structured.error_code || (structured.data ? "MEASURED" : "NEEDS_REVIEW"),
        extraction_model: structured.model, extraction_latency_ms: structured.latency_ms,
        extraction_usage: structured.usage || null, itemized_model: itemized?.model || null,
        itemized_status: itemized?.error_code || itemized?.status || "NOT_RUN",
        itemized_usage: itemized?.usage || null,
        processed_at: now() };
      if (doc.kind === "hospital_bill") {
        // Retain unchanged claimant reviews, but NEVER apply a review of
        // different OCR text to newly extracted lines. Historical reviews
        // remain available through bill_review_history for an audit.
        doc.bill_review = refreshBillReview({
          previousReview, documentId: doc.id, documentSha256: doc.sha256,
          text, model: extraction.model,
          extractedAt: doc.extraction.processed_at, analysis
        });
        if (doc.bill_review.reextraction) {
          event(c, "ocr_changed_previous_review_invalidated", {
            document_id: doc.id, reason_code: doc.bill_review.reextraction.code
          });
        }
      }
      results.push({ document_id: doc.id, kind: doc.kind, text: doc.extraction.text, structured: doc.extraction.structured, structured_evidence: doc.extraction.structured_evidence, models: [extraction.model, structured.model], latency_ms: extraction.latency_ms + structured.latency_ms });
      c.inference_runs.push({ id: crypto.randomUUID(), operation: doc.mime_type.startsWith("audio/") ? "transcription_and_extraction" : "document_ocr_and_extraction", document_id: doc.id, models: [extraction.model, structured.model], latency_ms: extraction.latency_ms + structured.latency_ms, usage: { input: extraction.usage || null, extraction: structured.usage || null }, status: text && structured.data ? "success" : "needs_review", at: now() });
    }
    const workflowSources = c.documents.map((doc) => ({ name: doc.name, source_ref: doc.id, kind: doc.kind, text: doc.extraction_quality_hold ? "" : (doc.extraction?.text || doc.text_content || ""), structured: doc.extraction_quality_hold ? null : (doc.extraction?.structured || null), model: doc.extraction?.model || (doc.mime_type === "text/plain" ? "plain-text" : null), extraction_model: doc.extraction?.extraction_model || null, latency_ms: doc.extraction?.latency_ms || 0, extraction_latency_ms: doc.extraction?.extraction_latency_ms || 0 }));
    const matching = { rows: [] };
    for (const source of workflowSources) {
      for (const mention of findExpenseMentions(source.text)) {
        const baseline = normalizeExpensePhrase(mention.alias_phrase);
        const candidates = getExpenseCandidates(mention.source_phrase, 5);
        if (baseline.normalized_category && !candidates.some((candidate) => candidate.category === baseline.normalized_category)) {
          candidates.unshift(getExpenseCandidates(mention.alias_phrase, 1)[0]);
        }
        let ranked = null;
        try { if (!offline && candidates.length > 1) ranked = await sie.embedAndRank(mention.source_phrase, candidates.map((candidate) => candidate.label)); }
        catch { /* Catalog suggestions remain reviewable when SIE is unavailable. */ }
        const denseRanked = [...(ranked?.candidates || [])]
          .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity))
          .map((item) => ({ category: candidates[Number(item.id)]?.category || null, score: item.score ?? null }));
        const rerankRanked = [...(ranked?.scores || [])]
          .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
          .map((item) => ({ category: candidates[Number(item.itemId)]?.category || null, score: item.score ?? null }));
        const terminologySelection = selectExpenseTerm(mention.source_phrase, {
          rankedDense: denseRanked, rankedRerank: rerankRanked, sourceRef: source.source_ref,
        });
        const top = [...(ranked?.scores || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))[0];
        matching.rows.push({
          source_phrase: mention.source_phrase,
          alias_phrase: mention.alias_phrase,
          present_in_source: true,
          terminology_selection: terminologySelection,
          baseline: baseline.normalized_category ? { category: baseline.normalized_category, method: baseline.match_method } : null,
          sie: ranked ? { category: candidates[Number(top?.itemId)]?.category || null, score: top?.score ?? null } : null,
        });
        if (ranked) c.inference_runs.push({ id: crypto.randomUUID(), operation: "expense_alias_ranking", document_id: source.source_ref, models: ranked.models, latency_ms: ranked.latency_ms, usage: ranked.usage || null, status: "success", at: now() });
      }
    }
    c.workflow_preview = evaluateWorkflow({ id: c.id, sources: workflowSources, matching: matching.rows.length ? matching : null }, c.locale);
    const versionResolution = c.policy_checks.find((item) => item.kind === "policy_version_resolution")?.resolution;
    const selectedProfile = versionResolution?.selected_profile;
    const clausePool = buildPolicyClausePool(c.policy_checks, selectedProfile);
    if (!offline && clausePool.length) {
      try {
        const rankedClauses = await sie.embedAndRank(c.intake_text || "policy period and insured member comparison", clausePool.map((item) => item.candidate_text));
        const scores = [...(rankedClauses.scores || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
        c.workflow_preview.policy_clause_candidates = scores.map((score) => {
          const item = clausePool[Number(score.itemId)];
          return item ? {
            rule_id: item.rule_id,
            policy_uin: selectedProfile.uin,
            policy_version: selectedProfile.version,
            score: score.score ?? null,
            score_kind: "raw_model_rank_not_probability_or_applicability",
            applicability: "candidate_only_requires_human_review",
            evidence_refs: item.evidence_refs,
          } : null;
        }).filter(Boolean);
        c.inference_runs.push({ id: crypto.randomUUID(), operation: "policy_clause_candidate_retrieval", document_id: versionResolution.schedule_document_id, models: rankedClauses.models, latency_ms: rankedClauses.latency_ms, usage: rankedClauses.usage || null, status: "success", at: now() });
      } catch {
        c.workflow_preview.policy_clause_candidates = [];
        if (!offline) c.inference_runs.push({ id: crypto.randomUUID(), operation: "policy_clause_candidate_retrieval", document_id: versionResolution.schedule_document_id, models: [sie.models.embedding, sie.models.reranker], latency_ms: 0, usage: null, status: "unavailable", at: now() });
      }
    } else {
      c.workflow_preview.policy_clause_candidates = [];
    }
    const messageConsent=hasPurposeConsent(c, "third_party_document_processing",
      securityConfig.consentCopyVersion || "local-demo");
    const guarded = await guardMessage({ text: c.workflow_preview.outgoing_message || "",
      locale: c.locale, recipient: "claimant", consent:messageConsent, provider:offline ? null : sie });
    // The insurer-directed query is a distinct generated message. A safe
    // claimant-facing verdict cannot authorize a different recipient/draft.
    const hasInsurerDraft=typeof c.workflow_preview.query_draft==="string" &&
      Boolean(c.workflow_preview.query_draft.trim());
    const queryGuarded=hasInsurerDraft ? await guardMessage({
      text:c.workflow_preview.query_draft,locale:c.locale,recipient:"insurer",
      consent:messageConsent,provider:offline ? null : sie,
    }) : null;
    c.message_guard_records ||= [];
    c.message_guard_records.push({...guarded,message:undefined});
    if (queryGuarded)c.message_guard_records.push({...queryGuarded,message:undefined});
    c.message_guard_records=c.message_guard_records.slice(-150);
    c.workflow_preview.guard={...guarded.guard,held_for_review:!guarded.guard.allowed};
    c.workflow_preview.query_guard=queryGuarded ?
      {...queryGuarded.guard,held_for_review:!queryGuarded.guard.allowed} : null;
    if (!guarded.guard.allowed || (queryGuarded && !queryGuarded.guard.allowed)) {
      c.workflow_preview.status="ON_HOLD";
      if(!guarded.guard.allowed)c.workflow_preview.outgoing_message=null;
      if(!queryGuarded?.guard.allowed)c.workflow_preview.query_draft=null;
      c.workflow_preview.message_held_for_review=true;
    }
    delete c.financial_scenario;
    if (c.financial_context?.facts) {
      delete c.financial_context;
      event(c, "source_evidence_invalidated_after_reextraction", { reason: "model_extraction_replaced_source_text" });
    }
    c.financial_rule_readiness = assessFinancialRuleReadiness(c);
    c.source_evidence_review = summarizeEvidence(c);
    event(c, "sie_document_processing_completed", { count: results.length, duration_ms: Date.now() - started, mode: offline ? "offline_local_replay" : "configured_sie" });
    // A reviewed field, source replacement, approval or retry reservation
    // during processing invalidates the stale full-claim write. Re-read and
    // compare under the same exclusive claim lock used by bill-review.
    let safelyPersisted = false;
    try {
      withCaseMutationLock(id, () => {
        const latest = readCase(id);
        if (!latest || latest.approved_at ||
            latest.documents.length !== sourceReviewSnapshot.size) return;
        const unchanged = latest.documents.every(d => {
          const previous = sourceReviewSnapshot.get(d.id);
          return previous && previous.sha256 === d.sha256 &&
            previous.review_revision === (d.bill_review?.review_revision ?? 0) &&
            previous.extraction_revision === (d.bill_review?.source_text_sha256 ?? null) &&
            previous.retry_runs === (d.ocr_retry_runs?.length ?? 0);
        });
        if (!unchanged) return;
        writeCase(c);
        safelyPersisted = true;
      });
    } catch (e) {
      if (e.code !== "CASE_MUTATION_BUSY") throw e;
    }
    if (!safelyPersisted) {
      appendGlobalAudit("sie_ocr_refresh_rejected_due_to_concurrent_update", {
        actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
        claim_id: id, result: "source_or_review_changed",
        reason_code: "ocr_refresh_cas_conflict" });
      return error(res, 409, "OCR_REFRESH_REVIEW_CONFLICT",
        "A newer correction, source revision or claim approval was saved while OCR ran. The older processing result was not applied. Review inference costs before rerunning.");
    }
    return deliverGuarded(res, 200, c, { claim_id: c.id, status: c.status, inference_runs: c.inference_runs, documents: results, workflow_preview: c.workflow_preview, note: "SIE results are model suggestions. Verify every value against the original file before using it. No policy coverage decision is made." });
  }

  // POST /api/claims/:id/bill-review
  async function handleBillReview(req, res, u, { c, id, action }) {
    const b = await bodyJson(req, res);
    if (!b) return;
    try {
      return withCaseMutationLock(id, () => {
        // Load again AFTER parsing the request, under the cross-process
        // exclusive lock. Two sessions cannot both write revision N+1.
        const current = readCase(id);
        if (!current) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
        if (current.approved_at)
          return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
        if (getAuthRuntime() && !hasPurposeConsent(current, "claim_preparation", securityConfig.consentCopyVersion))
          return error(res, 422, "CLAIM_PREPARATION_CONSENT_REQUIRED", "Record current claim-preparation consent before reviewing bill lines.");
        const doc = (current.documents || []).find(d => d.id === b.document_id && d.kind === "hospital_bill");
        if (!doc || !doc.bill_review || doc.bill_review.source_sha256 !== doc.sha256 ||
            !uploadedSourceBytesIntact(current, doc.id))
          return error(res, 409, "BILL_SOURCE_UNAVAILABLE", "The original bill source could not be verified. Review is held.");
        if (b.expected_source_sha256 !== doc.sha256 ||
            b.expected_extraction_revision !== doc.bill_review.source_text_sha256)
          return error(res, 409, "BILL_REVIEW_SOURCE_CONFLICT", "Source document or OCR extraction changed. Reload the latest review before saving.");
        const revision = Number.isSafeInteger(doc.bill_review.review_revision) &&
          doc.bill_review.review_revision >= 0 ? doc.bill_review.review_revision : 0;
        if (!Number.isSafeInteger(b.expected_review_revision) ||
            b.expected_review_revision !== revision)
          return error(res, 409, "BILL_REVIEW_REVISION_CONFLICT", "This bill was reviewed in another session. Reload the latest review before saving your correction.");
        try {
          applyBillReview(doc.bill_review, b.decisions || [], { now, safeText,
            actorId: req.claimsathiActor?.user_id || "synthetic-local-demo",
            totalDecision: b.total_decision || null,
            newItems: b.new_items || [] });
        } catch (e) {
          return error(res, 422, e.code || "INVALID_BILL_REVIEW", e.message || "Bill-line review is invalid.");
        }
        event(current, "bill_lines_claimant_reviewed", {
          actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
          document_id: doc.id, result: doc.bill_review.status, reason_code: "claimant_review_only",
          total_review: Boolean(b.total_decision),
          manually_added_count: Array.isArray(b.new_items) ? b.new_items.length : 0 });
        appendGlobalAudit("bill_lines_claimant_reviewed", {
          actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
          claim_id: current.id, document_id: doc.id, result: doc.bill_review.status,
          reason_code: "claimant_review_only", total_review: Boolean(b.total_decision),
          manually_added_count: Array.isArray(b.new_items) ? b.new_items.length : 0 });
        writeCase(current);
        return json(res, 200, { document_id: doc.id, source_sha256: doc.sha256,
          bill_review: doc.bill_review,
          note: "Claimant confirmation only. OCR remains unchanged; this is not a coverage decision." });
      });
    } catch (e) {
      if (e.code === "CASE_MUTATION_BUSY")
        return error(res, 409, e.code, "Another update is running. Reload before saving.");
      throw e;
    }
  }

  // POST /api/claims/:id/sie-enrich
  async function handleSieEnrich(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
    const b = await bodyJson(req, res);
    if (!b) return;
    // Enrichment sends document-derived text and pixels to several models, so
    // it demands the same purpose consent as the first OCR pass.
    if (b.processing_consent !== true ||
        (securityConfig.mode === "oidc" && !hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion)))
      return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that these files may be processed by the configured SIE service.");
    const doc = (c.documents || []).find((d) => d.id === b.document_id && d.kind === "hospital_bill");
    if (!doc || !doc.extraction)
      return error(res, 404, "DOCUMENT_NOT_FOUND", "A processed hospital bill is required before enrichment.");
    if (!uploadedSourceBytesIntact(c, doc.id))
      return error(res, 409, "BILL_SOURCE_UNAVAILABLE", "The original bill source could not be verified. Enrichment is held.");
    const sieStatus = await sie.status();
    if (!sieStatus.ready)
      return error(res, 503, "SIE_UNAVAILABLE", "SIE is not configured or not ready. No document was sent.");
    let image = null;
    if (/^image\/(?:png|jpeg)$/.test(doc.mime_type)) {
      const sourceBytes = readUploadedBytes(c.id, doc.id);
      const dims = inspectImageQuality(sourceBytes, doc.mime_type);
      if (Number.isInteger(dims.width) && Number.isInteger(dims.height) && dims.width > 0 && dims.height > 0)
        image = { bytes: sourceBytes,
          format: doc.mime_type === "image/png" ? "png" : "jpeg",
          width: dims.width, height: dims.height };
    }
    let evidence;
    try {
      evidence = await runEnrichment({
        document: { id: doc.id, sha256: doc.sha256, bill_review: doc.bill_review || null },
        text: doc.extraction.text || doc.text_content || "",
        image, declaredKind: "hospital bill",
        adapters: {
          redactChunk: (value) => sie.redactChunk(value),
          classify: (value, labels) => sie.classify(value, labels),
          ground: image ? (bytes, labels, format) => sie.ground(bytes, labels, format) : null,
          // Translation is opt-in: a hosted cold start was measured at ~100 s.
          translateBatch: b.include_translation === true
            ? async (value) => (await sie.translate(value)).text : null,
          translationModel: b.include_translation === true ? sie.models.translation : null,
          embed: (texts) => sie.embedTexts(texts),
        },
      });
    } catch (e) {
      event(c, "sie_enrichment_failed", { document_id: doc.id,
        reason_code: e?.code || "SIE_ENRICHMENT_FAILED" });
      return error(res, 502, "SIE_ENRICHMENT_FAILED", "The enrichment pass could not be completed. Nothing was adopted.");
    }
    // Enrichment's opt-in translated working copy is generated language.
    // Guard BEFORE persistence: the direct response, later claim reads, user
    // exports and backups must never contain an unchecked model translation.
    const guarded = await guardGeneratedPayload({
      sie_evidence: { ...evidence, generated_at: now() },
    }, {
      locale: c.locale, recipient: "claimant", provider: sie,
      consent: b.processing_consent === true &&
        (securityConfig.mode !== "oidc" ||
          hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion)),
    });
    doc.sie_evidence = guarded.payload.sie_evidence;
    if (guarded.records.length) {
      c.message_guard_records ||= [];
      c.message_guard_records.push(...guarded.records);
      c.message_guard_records = c.message_guard_records.slice(-150);
    }
    event(c, "sie_enrichment_completed", { document_id: doc.id,
      result: Object.keys(evidence.evidence.models).join(",") || "none",
      translation_guard_held: guarded.records.filter(r => !r.guard.allowed).length });
    appendGlobalAudit("sie_enrichment_completed", { claim_id: c.id, document_id: doc.id,
      actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
      models: Object.keys(evidence.evidence.models) });
    writeCase(c);
    return json(res, 200, { document_id: doc.id, source_sha256: doc.sha256,
      sie_evidence: doc.sie_evidence,
      note: evidence.note });
  }

  // POST /api/claims/:id/retry-ocr
  async function handleRetryOcr(req, res, u, { c, id, action }) {
    const b = await bodyJson(req, res);
    if (!b) return;
    if (b.processing_consent !== true)
      return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Authorised processing consent is required for another document transfer.");
    // The globally exclusive lease is acquired BEFORE reserving or
    // dispatching. Another process gets HTTP 409 without an inference call.
    let releaseInference;
    try { releaseInference = acquireOCRInferenceLease(); }
    catch (e) {
      if (e.code === "OCR_CONCURRENT_INFERENCE_LIMIT")
        return error(res, 409, e.code,
          "A selective OCR retry is already running. No additional credits were requested.");
      throw e;
    }
    try {
    // Readiness is nonbillable; reserve the retry atomically before ANY
    // possibly paid dispatch so simultaneous clicks cannot evade budgets.
    const sieStatus = await sie.status();
    const budget = defaultBudget(process.env);
    const reservationId = crypto.randomUUID();
    let work = null;
    try {
      const outcome = withCaseMutationLock(id, () => {
        const current = readCase(id);
        if (!current) return { code: "CLAIM_NOT_FOUND", status: 404 };
        if (current.approved_at) return { code: "CLAIM_LOCKED", status: 409 };
        if (securityConfig.mode === "oidc" &&
            !hasPurposeConsent(current, "third_party_document_processing", securityConfig.consentCopyVersion))
          return { code: "PROCESSING_CONSENT_REQUIRED", status: 422 };
        const doc = (current.documents || []).find(d => d.id === b.document_id && d.kind === "hospital_bill");
        if (!doc || !doc.extraction?.ocr_json)
          return { code: "DOCUMENT_NOT_FOUND", status: 404 };
        if (!uploadedSourceBytesIntact(current, doc.id))
          return { code: "BILL_SOURCE_UNAVAILABLE", status: 409 };
        const view = retryDocumentView(doc);
        const storedProposal = proposalView(doc.extraction.ocr_json);
        const oldRuns = doc.ocr_retry_runs || [];
        const plan = analyzeRetryNeed({ document: view, proposal: storedProposal,
          retryHistory: oldRuns, budget, providerReady: sieStatus.ready });
        if (!plan.retry_required) return { plan, blocked: true };
        if (plan.preferred_strategy !== "REPARSE_EXISTING_OCR") {
          if (!process.env.SIE_OCR_RETRY_MODEL)
            return { code: "OCR_RETRY_MODEL_NOT_CONFIGURED", status: 503 };
          const primaryModels = [doc.extraction.model,
            ...(doc.extraction.page_evidence || []).map(page => page.model)]
            .filter(model => typeof model === "string" && model);
          if (primaryModels.includes(process.env.SIE_OCR_RETRY_MODEL) &&
              process.env.CLAIMSATHI_OCR_RETRY_ALLOW_SAME_MODEL !== "1")
            return { code: "OCR_RETRY_SAME_AS_PRIMARY", status: 503 };
        }
        const reserved = { id: reservationId, status: "RESERVED", at: now(),
          source_sha256: doc.sha256,
          extraction_revision: doc.bill_review?.source_text_sha256 || null,
          primary_model: doc.extraction.model || null,
          retry_model: process.env.SIE_OCR_RETRY_MODEL || null,
          attempts: [], candidates: [], budget, human_review_required: true };
        doc.ocr_retry_runs ||= [];
        doc.ocr_retry_runs.push(reserved);
        event(current, "ocr_retry_reserved", {
          actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
          document_id: doc.id, reason_code: "bounded_retry_reserved" });
        writeCase(current);
        return { reserved: true, plan, view, storedProposal,
          docSnapshot: doc, previousCandidates: [],
          retryHistory: oldRuns, sourceBuffer: readUploadedBytes(id, doc.id) };
      });
      if (outcome.code) return error(res, outcome.status || 409, outcome.code,
        "Retry cannot proceed until its source, permissions and budget are current.");
      if (outcome.blocked) return json(res, 200, { retry: {
        attempted: false, blocked_reason: outcome.plan.blocked_reason,
        triggers: outcome.plan.decisions.map(d => d.reason_code) },
        candidates: [], comparison: null, primary_preserved: true,
        human_verification_required: true });
      work = outcome;
    } catch (e) {
      if (e.code === "CASE_MUTATION_BUSY")
        return error(res, 409, "OCR_RETRY_IN_PROGRESS", "Another document update is running; no new inference was requested.");
      throw e;
    }
    // Every invocation uses the same operator-pinned alternative model.
    // The installed SDK's separate retry client has a bounded read timeout
    // and disables provisioning wait and relay unless explicitly allowed.
    let run;
    try {
      run = await executeRetryPlan({
        plan: work.plan, document: work.view,
        sourceBuffer: work.sourceBuffer,
        retryHistory: work.retryHistory,
        retryModel: process.env.SIE_OCR_RETRY_MODEL || null,
        primaryModel: work.docSnapshot.extraction.model || null,
        adapters: {
          reparse: () => buildTypedBillProposal(work.view, null),
          // Detailed PDF raster is a deliberate operator opt-in, not an
          // implicit paid second pass. Existing independent-model and
          // per-document/per-page credit gates remain mandatory.
          rasterizePdf: (bytes, options) => rasterizePdfPages(bytes, {
            ...options, ...(process.env.CLAIMSATHI_OCR_RETRY_DETAIL_RASTER === "1" ?
              { profile: "detail" } : {}),
          }),
          cropRegion: (options) => cropSourceRegion(options),
          ocrImage: (bytes, format, request) => sie.ocrImage(bytes, format, request),
          allowSameModel: process.env.CLAIMSATHI_OCR_RETRY_ALLOW_SAME_MODEL === "1",
        }
      });
    } catch (e) {
      run = { attempted: false, attempts: [], candidates: [],
        errors: [{ code: "OCR_RETRY_EXECUTION_FAILED", name: e?.name || "Error",
          billing_status: "UNKNOWN_IF_DISPATCHED" }],
        strategy: work.plan.preferred_strategy,
        blocked_reason: "OCR_RETRY_EXECUTION_FAILED", human_review_required: true };
    }
    const primaryView = { totals: work.storedProposal.totals,
      items: work.storedProposal.line_items,
      arithmetic_status: work.storedProposal.arithmetic_status };
    const comparisons = [];
    for (const candidate of run.candidates) {
      if (!String(candidate.text || "").trim()) continue;
      try {
        comparisons.push({ candidate_id: candidate.candidate_id,
          ...compareCandidates({ primary: primaryView,
            secondary: candidateComparisonView(candidate, work.docSnapshot),
            primary_ref: "primary:" + String(work.docSnapshot.extraction.model || "unknown"),
            secondary_ref: candidate.candidate_id }) });
      } catch { /* Candidate stays unverified and is never merged. */ }
    }
    const compactCandidates = run.candidates.map(candidate => ({
      candidate_id: candidate.candidate_id, origin: candidate.origin,
      page: candidate.page ?? null, model: candidate.model ?? null,
      primary_model: candidate.primary_model ?? null,
      source_document_id: candidate.source_document_id || work.docSnapshot.id,
      source_sha256: candidate.source_sha256 || work.docSnapshot.sha256,
      input_sha256: candidate.input_sha256 ?? null,
      region: candidate.region || null,
      text: String(candidate.text || "").slice(0, 30000),
      // Preserve the model's original structured response when bounded.
      // Large responses retain a checksum rather than bloating protected
      // claim storage or silently inventing unavailable OCR geometry.
      model_response: candidate.model_response == null ? null :
        JSON.stringify(candidate.model_response).length <= 250000 ?
          candidate.model_response : { oversized: true,
            sha256: crypto.createHash("sha256")
              .update(JSON.stringify(candidate.model_response)).digest("hex") },
      text_sha256: crypto.createHash("sha256").update(String(candidate.text || "")).digest("hex"),
      usage: candidate.usage ?? null, quote: candidate.quote ?? null,
      latency_ms: candidate.latency_ms ?? null,
      verification_status: "EXTRACTED_UNVERIFIED",
      inference_used: Boolean(candidate.inference_used) }));
    const attempt = {
      id: reservationId, at: now(), strategy: run.strategy,
      status: run.errors?.length ? "COMPLETED_WITH_ERRORS" : "COMPLETED",
      primary_model: work.docSnapshot.extraction.model || null,
      retry_model: process.env.SIE_OCR_RETRY_MODEL || null,
      source_sha256: work.docSnapshot.sha256,
      extraction_revision: work.docSnapshot.bill_review?.source_text_sha256 || null,
      preferred_strategy: work.plan.preferred_strategy,
      triggers: [...new Set(work.plan.decisions.filter(d => d.retry_permitted).map(d => d.reason_code))],
      decision_codes: work.plan.decisions.map(d => d.reason_code),
      attempted: run.attempted, blocked_reason: run.blocked_reason,
      attempts: run.attempts, candidates: compactCandidates.map(x => ({
        ...x, text: undefined })),
      comparisons: comparisons.map(x => ({ candidate_id: x.candidate_id,
        statuses: x.statuses, grand_total: x.fields?.grand_total || null,
        row_conflict_count: x.row_conflict_count,
        human_verification_required: true })),
      budget, human_review_required: true, primary_result_preserved: true,
      errors: run.errors,
    };
    try {
      withCaseMutationLock(id, () => {
        const current = readCase(id);
        const doc = current?.documents?.find(d => d.id === b.document_id);
        const index = (doc?.ocr_retry_runs || []).findIndex(r => r.id === reservationId);
        if (!doc || index < 0 || current.approved_at ||
            doc.sha256 !== attempt.source_sha256 ||
            doc.bill_review?.source_text_sha256 !== attempt.extraction_revision) {
          // A concurrent source replacement/approval must never silently
          // reattach a candidate. Reservation remains traceable for audit.
          throw Object.assign(Error("OCR_RETRY_SOURCE_CHANGED_DURING_RUN"),
            { code: "OCR_RETRY_SOURCE_CHANGED_DURING_RUN" });
        }
        doc.ocr_retry_runs[index] = attempt;
        doc.retry_candidates ||= [];
        doc.retry_candidates.push(...compactCandidates);
        const comparison = comparisons[0] || null;
        if (doc.bill_review) doc.bill_review.ocr_retry = {
          at: attempt.at, strategy: run.strategy, attempted: run.attempted,
          blocked_reason: run.blocked_reason,
          statuses: comparison?.statuses || [],
          grand_total: comparison?.fields?.grand_total || null,
          human_confirmation_required: true };
        if (run.attempts.some(a => a.inference_used))
          current.inference_runs.push({ id: crypto.randomUUID(),
            operation: "ocr_selective_retry", document_id: doc.id,
            models: [...new Set(run.attempts.map(a => a.model).filter(Boolean))],
            latency_ms: run.attempts.reduce((n,a) => n + (a.latency_ms||0), 0),
            usage: { attempts: run.attempts.map(a => a.usage || null) },
            status: run.errors?.length ? "review_required_with_errors" : "review_required",
            at: now() });
        event(current, "ocr_selective_retry_completed", {
          actor_id: req.claimsathiActor?.user_id || "synthetic-local-demo",
          document_id: doc.id, reason_code: "candidate_only_primary_preserved" });
        writeCase(current);
      });
    } catch (e) {
      if (e.code === "CASE_MUTATION_BUSY" || e.code === "OCR_RETRY_SOURCE_CHANGED_DURING_RUN")
        return error(res, 409, e.code,
          "The source or concurrent review changed. A retry was attempted; review its billing status before trying again.");
      throw e;
    }
    return json(res, 200, { document_id: b.document_id,
      retry: { attempted: run.attempted, strategy: run.strategy,
        triggers: attempt.triggers, blocked_reason: run.blocked_reason,
        budget },
      comparisons: attempt.comparisons,
      comparison: comparisons[0] ? {
        statuses: comparisons[0].statuses,
        grand_total: comparisons[0].fields?.grand_total || null,
        rows: comparisons[0].rows,
        human_verification_required: true } : null,
      candidates: attempt.candidates,
      primary_preserved: true, human_verification_required: true,
      note: "Unverified alternative reading only. Never automatically accepted or merged." });
    } finally { releaseInference(); }
  }

  // POST /api/claims/:id/qa
  async function handleQa(req, res, u, { c, id, action }) {
    const body = await bodyJson(req, res);
    if (!body) return;
    if (typeof body.question !== "string" || !body.question.trim() || body.question.length > 500)
      return error(res, 422, "INVALID_QUESTION", "Enter a question with at most 500 characters.");
    const consent = body.processing_consent === true &&
      (securityConfig.mode !== "oidc" || hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion));
    const checked = await guardMessage({
      text: draftClaimAnswer(body.question, c), locale: c.locale,
      recipient: "claimant", consent, provider: sie,
    });
    c.message_guard_records ||= [];
    c.message_guard_records.push({ ...checked, message: undefined });
    c.message_guard_records = c.message_guard_records.slice(-150);
    event(c, "claim_question_guarded", { verdict: checked.guard.verdict, actor_id: req.claimsathiActor?.user_id });
    writeCase(c);
    return json(res, 200, { answer: checked.message, guard: checked.guard,
      delivery: checked.delivery, message_id: checked.message_id,
      next_step: checked.guard.allowed ? null : "Confirm processing consent or request human review." });
  }

  // POST /api/claims/:id/sie-guard
  async function handleSieGuard(req, res, u, { c, id, action }) {
    const b = await bodyJson(req, res);
    if (!b) return;
    const result = await guardMessage({
      text: safeText(b.text, 6000), locale: c.locale, recipient: "claimant",
      consent: b.processing_consent === true &&
        (securityConfig.mode !== "oidc" || hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion)),
      provider: sie,
    });
    c.message_guard_records ||= [];
    c.message_guard_records.push({ ...result, message: undefined });
    c.message_guard_records = c.message_guard_records.slice(-150);
    event(c, "sie_message_guard_completed", { verdict: result.guard.verdict, model: result.guard.model });
    writeCase(c);
    return json(res, 200, { ...result, allowed: result.guard.allowed,
      held_for_review: !result.guard.allowed, next_step: result.guard.allowed ? null : "Request human review or confirm processing consent." });
  }

  // POST /api/claims/:id/source-evidence
  async function handleSourceEvidence(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "Approved claims are immutable.");
    const submitted = await bodyJson(req, res);
    if (!submitted) return;
    if (!uploadedSourceBytesIntact(c, submitted.source_document_id))
      return json(res, 422, {
        status: "HOLD", code: "SOURCE_FILE_INTEGRITY_HOLD",
        reason: "Original uploaded file bytes are missing or differ from the recorded SHA-256.",
        insurer_decision: null, estimated_payable_paise: null,
      });
    const eventId = crypto.randomUUID(), timestamp = now();
    const result = recordFact(c, submitted, eventId, timestamp);
    if (!result.submitted) return json(res, 422, result);
    delete c.financial_scenario;
    c.financial_rule_readiness = assessFinancialRuleReadiness(c);
    c.source_evidence_review = summarizeEvidence(c);
    event(c, "source_evidence_recorded_for_review", {
      fact_key: result.fact_key, source_document_id: result.record.source_document_id,
      record_id: eventId, status: result.status, coverage_decision: null,
    });
    writeCase(c);
    return deliverGuarded(res, 200, c, { ...result, review: c.source_evidence_review });
  }

  // POST /api/claims/:id/source-evidence-review
  async function handleSourceEvidenceReview(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "Approved claims are immutable.");
    const input = await bodyJson(req, res);
    if (!input) return;
    const sourceId = c.financial_context?.facts?.[input.fact_key]?.source_document_id;
    if (sourceId && !uploadedSourceBytesIntact(c, sourceId))
      return json(res, 422, {
        status: "HOLD", code: "SOURCE_FILE_INTEGRITY_HOLD",
        reason: "The uploaded file no longer matches the source record; human review is blocked.",
        insurer_decision: null, estimated_payable_paise: null,
      });
    const eventId = crypto.randomUUID(), timestamp = now();
    const result = crosscheckFact(c, input, eventId, timestamp);
    if (!result.submitted) return json(res, 422, result);
    delete c.financial_scenario;
    c.financial_rule_readiness = assessFinancialRuleReadiness(c);
    c.source_evidence_review = summarizeEvidence(c);
    event(c, "source_evidence_human_crosschecked", {
      fact_key: result.fact_key, record_id: result.record.record_id,
      review_event_id: eventId, status: result.status, qualified_signoff: false,
    });
    writeCase(c);
    return deliverGuarded(res, 200, c, { ...result, review: c.source_evidence_review });
  }

  // POST /api/claims/:id/financial-scenario
  async function handleFinancialScenario(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
    const input = await bodyJson(req, res);
    if (!input) return;
    const result = simulateFinancialScenario(c, input);
    // Persist a held state, not unvalidated scenario numbers or a claim decision.
    if (result.status === "ON_HOLD")
      return json(res, 422, result);
    c.financial_scenario = result;
    event(c, "hypothetical_financial_arithmetic_reviewed", {
      step_count: result.steps.length, policy_order_verified: false,
      decision: "none", simulated_only: true,
    });
    writeCase(c);
    return deliverGuarded(res, 200, c, result);
  }

  // POST /api/claims/:id/financial-ledger
  async function handleFinancialLedger(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
    const b = await bodyJson(req, res);
    if (!b) return;
    if (!Array.isArray(b.confirmed_line_items) || b.confirmed_line_items.length < 1 || b.confirmed_line_items.length > 200)
      return error(res, 422, "LINE_ITEMS_REQUIRED", "Provide 1 to 200 claimant-confirmed bill line items.");
    const billIds = new Set(c.documents.filter((doc) => doc.kind === "hospital_bill").map((doc) => doc.id));
    if (b.confirmed_line_items.some((line) => !billIds.has(line?.source_document_id)))
      return error(res, 422, "BILL_SOURCE_REQUIRED", "Each item must reference an uploaded hospital bill document.");
    const confirmed = {
      ...c.confirmed,
      requested_reimbursement_rupees: b.requested_reimbursement_rupees ?? null,
      prior_reimbursement_rupees: b.prior_reimbursement_rupees ?? null,
    };
    const lineItems = b.confirmed_line_items.map((line) => ({
      id: safeText(line.id, 90),
      description: safeText(line.description, 400),
      amount_rupees: line.amount_rupees,
      source_document_id: line.source_document_id,
    }));
    c.financial_ledger = createFinancialLedger({ ...c, confirmed }, lineItems);
    event(c, "financial_ledger_reviewed", {
      status: c.financial_ledger.status,
      line_count: lineItems.length,
      issue_count: c.financial_ledger.issues.length,
    });
    writeCase(c);
    return deliverGuarded(res, 200, c, c.financial_ledger);
  }

  // POST /api/claims/:id/reconcile
  async function handleReconcile(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(res, 409, "CLAIM_LOCKED", "This approved package is locked.");
    const b = await bodyJson(req, res);
    if (!b) return;
    const bill = amountPaise(b.bill_total_rupees);
    const reimbursed = amountPaise(b.reimbursed_rupees);
    if (bill === null || reimbursed === null || reimbursed > bill)
      return error(res, 422, "INVALID_SETTLEMENT_AMOUNTS", "Provide valid rupee amounts with at most two decimal places; reimbursement must not exceed the bill.");
    const billSourceId = String(b.bill_source_document_id || "");
    const settlementSourceId = String(b.settlement_source_document_id || "");
    if (!c.documents.some((doc) => doc.id === billSourceId) || !c.documents.some((doc) => doc.id === settlementSourceId))
      return error(res, 422, "SETTLEMENT_SOURCES_REQUIRED", "Select the uploaded bill and settlement statement that support these amounts.");
    const deductions = Array.isArray(b.supported_deductions) ? b.supported_deductions : [];
    if (deductions.length > 100)
      return error(res, 422, "TOO_MANY_DEDUCTIONS", "Review deductions in smaller groups.");
    let supported = 0n;
    const reviewed = [];
    for (const d of deductions) {
      const amount = amountPaise(d.amount_rupees);
      const sourceId = String(d.source_document_id || "");
      if (amount === null || !c.documents.some((doc) => doc.id === sourceId))
        return error(res, 422, "UNSUPPORTED_DEDUCTION_EVIDENCE", "Each deduction needs a valid amount and an uploaded source document reference.");
      supported += amount;
      reviewed.push({
        amount_paise: amount.toString(), source_document_id: sourceId,
        label: safeText(d.label || "Documented adjustment", 120),
        deduction_reason: safeText(d.reason || "", 500) || null,
        bill_item_reference: safeText(d.bill_item_reference || "", 120) || null,
        policy_rule_id: safeText(d.policy_rule_id || "", 80) || null,
        classification: "requires_policy_interpretation",
        policy_basis_status: "not_verified",
      });
    }
    const difference = bill - reimbursed;
    const unexplained = difference - supported;
    const status = unexplained === 0n ? "reconciled" : unexplained > 0n ? "review_required" : "inconsistent_values_hold";
    const formatPaise = (amount) => `${amount < 0n ? "-" : ""}${(amount < 0n ? -amount : amount) / 100n}.${String((amount < 0n ? -amount : amount) % 100n).padStart(2, "0")}`;
    c.reconciliation = {
      claim_id: c.id,
      bill_total_paise: bill.toString(), reimbursed_paise: reimbursed.toString(),
      evidence: [{ role: "bill_total", document_id: billSourceId }, { role: "settlement_statement", document_id: settlementSourceId }, ...reviewed.map((d) => ({ role: "supported_deduction", document_id: d.source_document_id }))],
      difference_paise: difference.toString(), supported_deductions: reviewed,
      supported_deductions_paise: supported.toString(), unexplained_paise: unexplained.toString(),
      deduction_assessments: reviewed.map((item) => ({ ...item, assessment: item.deduction_reason && item.bill_item_reference ? "requires_policy_interpretation" : "insufficiently_documented", policy_reference: null, explanation: item.deduction_reason || "No deduction reason was supplied; an itemized explanation is needed." })),
      classification: status === "reconciled" ? "arithmetically_reconciled_policy_basis_unverified" : status === "review_required" ? "unexplained_difference_requires_clarification" : "arithmetically_inconsistent_hold",
      status, conclusion: status === "reconciled" ? "Supplied amounts reconcile arithmetically. The policy basis and admissibility of each documented adjustment remain unverified." : status === "review_required" ? "An amount remains unexplained in the supplied documents. Ask the insurer for an itemized explanation; no fault or wrongful denial is inferred." : "Documented adjustments exceed the bill-to-reimbursement difference. Hold for human review.",
      suggested_query: status === "review_required" ? `For claim ${c.id.slice(0, 8)}, could you provide an itemized explanation for the INR ${formatPaise(unexplained)} difference between the bill total of INR ${formatPaise(bill)} and settlement amount of INR ${formatPaise(reimbursed)}? Please identify each affected bill item, the policy clause relied on, and the calculation. This request does not assert that the deduction was incorrect.` : null,
      at: now(),
    };
    event(c, "settlement_reconciled", { status, difference_paise: difference.toString(), unexplained_paise: unexplained.toString() });
    writeCase(c);
    return deliverGuarded(res, 200, c, c.reconciliation);
  }

  // POST /api/claims/:id/documents
  async function handleDocuments(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(
        res,
        409,
        "CLAIM_LOCKED",
        "This approved package is locked. Start a new claim to make changes.",
      );
    const b = await bodyJson(req, res);
    if (!b) return;
    const name = safeText(path.basename(String(b.name || "document")), 120);
    const mime = String(b.mime_type || "");
    const kind = kinds.includes(b.kind) ? b.kind : "other";
    if (!MIME.has(mime))
      return error(
        res,
        415,
        "UNSUPPORTED_TYPE",
        "Upload a PDF, PNG, JPEG, WebP, audio recording or plain text file.",
      );
    if (typeof b.data_base64 !== "string")
      return error(res, 422, "MISSING_FILE", "Choose a file first.");
    if (
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        b.data_base64,
      )
    )
      return error(
        res,
        422,
        "INVALID_ENCODING",
        "The file could not be read. Please choose it again.",
      );
    const data = Buffer.from(b.data_base64, "base64");
    if (data.length > MAX_FILE)
      return error(
        res,
        413,
        "FILE_TOO_LARGE",
        "Each file must be 20 MB or smaller.",
      );
    if (!findFileType(data, mime))
      return error(
        res,
        415,
        "FILE_SIGNATURE_MISMATCH",
        "File contents do not match the selected file type.",
      );
    const docId = crypto.randomUUID();
    writeUploadedBytes(id, docId, data);
    const doc = {
      id: docId,
      name,
      mime_type: mime,
      kind,
      size_bytes: data.length,
      sha256: crypto.createHash("sha256").update(data).digest("hex"),
      created_at: now(),
      text_content: extractTextFile(data, mime),
    };
    if (!getAuthRuntime() && kind === "hospital_bill" && mime === "text/plain" && doc.text_content) {
      doc.bill_review = buildBillReview({ documentId: doc.id, documentSha256: doc.sha256, text: doc.text_content, model: null, extractedAt: now() });
    }
    c.documents.push(doc);
    delete c.financial_scenario;
    c.financial_rule_readiness = assessFinancialRuleReadiness(c);
    c.source_evidence_review = summarizeEvidence(c);
    c.status = "COLLECTING_DOCUMENTS";
    event(c, "document_added", {
      document_id: docId,
      kind,
      mime_type: mime,
      size_bytes: data.length,
    });
    writeCase(c);
    return json(res, 201, { ...doc, text_content: undefined });
  }

  // POST /api/claims/:id/answers
  async function handleAnswers(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(
        res,
        409,
        "CLAIM_LOCKED",
        "This approved package is locked. Start a new claim to make changes.",
      );
    const b = await bodyJson(req, res);
    if (!b) return;
    const fields = [
      "patient_name",
      "policy_number",
      "uin",
      "hospital",
      "admission_date",
      "discharge_date",
      "total_bill_rupees",
      "paid_rupees",
      "bill_number",
      "bill_issue_date",
      "insured_person_name",
      "policy_start_date",
      "policy_end_date",
      "first_policy_commencement_date",
      "treatment_cause",
    ];
    const policyIdentityChanged = Object.hasOwn(b, "uin") &&
      safeText(b.uin, 80) !== c.confirmed.uin;
    for (const f of fields)
      if (Object.hasOwn(b, f))
        c.confirmed[f] = safeText(
          b[f],
          f.includes("name") || f === "hospital" ? 160 : 80,
        );
    c.intake_text = safeText(b.intake_text || c.intake_text);
    delete c.financial_scenario;
    if (policyIdentityChanged) {
      delete c.financial_context;
      event(c, "source_evidence_identity_invalidated", { reason: "claimant_confirmed_uin_changed" });
    }
    c.financial_rule_readiness = assessFinancialRuleReadiness(c);
    c.source_evidence_review = summarizeEvidence(c);
    event(c, "claimant_fields_saved", {
      fields: Object.keys(b).filter((k) => fields.includes(k)),
    });
    writeCase(c);
    return deliverGuarded(res, 200, c);
  }

  // POST /api/claims/:id/process
  async function handleProcess(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return error(
        res,
        409,
        "CLAIM_LOCKED",
        "This approved package is locked. Start a new claim to make changes.",
      );
    const b = await bodyJson(req, res);
    if (!b) return;
    if(getAuthRuntime()&&!hasPurposeConsent(c,"claim_preparation",securityConfig.consentCopyVersion))
      return error(res,422,"CLAIM_PREPARATION_CONSENT_REQUIRED","Record current claim-preparation consent before processing this claim.");
    if (getAuthRuntime()) for (const doc of c.documents) {
      if (doc.kind === "hospital_bill" && doc.mime_type === "text/plain" && doc.text_content && !doc.bill_review)
        doc.bill_review = buildBillReview({ documentId: doc.id, documentSha256: doc.sha256, text: doc.text_content, model: null, extractedAt: now() });
    }
    if (sie.configured) {
      if (b.processing_consent !== true || (securityConfig.mode==="oidc"&&!hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
        return error(res, 422, "PROCESSING_CONSENT_REQUIRED", "Confirm that claim details may be processed by the configured SIE service.");
      const status = await sie.status();
      if (!status.ready)
        return error(res, 503, "SIE_UNAVAILABLE", "SIE is not ready. No claim messages were generated.");
    }
    recordRequestConsent(c, b);
    const out = processCase(c, !sie.configured);
    if (sie.configured) {
      const targets = [
        ...c.questions.map((item) => ({ item, field: "question" })),
        ...c.findings.map((item) => ({ item, field: "summary" })),
      ];
      for (const { item, field } of targets) {
        const result = await guardMessage({ text: item[field], locale: c.locale, recipient: "claimant",
          consent: hasPurposeConsent(c, "third_party_document_processing", securityConfig.consentCopyVersion || "local-demo"), provider: sie });
        c.message_guard_records ||= [];
        c.message_guard_records.push({ ...result, message: undefined });
        if (!result.guard.allowed) {
          c.status = "ON_HOLD";
          item[field] = "This item is held for human review.";
        }
      }
      event(c, "sie_outgoing_messages_guarded", { count: targets.length, held: c.inference_runs.filter((run) => run.operation === "message_guard" && run.status === "held").length });
      writeCase(c);
    }
    return deliverGuarded(res, 200, c, out);
  }

  // POST /api/claims/:id/approval
  async function handleApproval(req, res, u, { c, id, action }) {
    if (c.approved_at)
      return json(res, 200, { status: c.status, approved_at: c.approved_at });
    if (c.status !== "READY_FOR_REVIEW")
      return error(
        res,
        409,
        "NOT_REVIEW_READY",
        "Resolve questions and review findings before approval.",
      );
    const b = await bodyJson(req, res);
    if (!b) return;
    // An unresolved visual warning must be acknowledged by a claimant who
    // inspected the original before approving the draft preparation package.
    // This does not certify an OCR field or imply insurer authorization.
    const {visualReviewIsCurrent}=require("./visual-bill-verification");
    const unresolvedVisual=c.documents.some(doc=>visualReviewIsCurrent(doc)&&
      doc.visual_verification?.warnings?.length>0&&!doc.visual_verification.human_review);
    if(unresolvedVisual)
      return error(res,409,"VISUAL_BILL_REVIEW_REQUIRED",
        "Check the original bill and acknowledge the visual warnings before approving the preparation package.");
    if (b.confirmed !== true)
      return error(
        res,
        422,
        "APPROVAL_REQUIRED",
        "Explicit confirmation is required.",
      );
    c.status = "USER_APPROVED";
    c.approved_at = now();
    event(c, "user_approved", { scope: "local_package_only" });
    writeCase(c);
    return json(res, 200, { status: c.status, approved_at: c.approved_at });
  }

  // GET /api/claims/:id/insurer-form
  async function handleInsurerForm(req, res, u, { c, id, action }) {
    let result;
    try {
      const formSource = c.documents.find((doc) => doc.kind === "claim_form");
      const sourceBytes = formSource ? readUploadedBytes(id, formSource.id) : null;
      result = await prepareInsurerClaimForm(c, sourceBytes);
    } catch (e) {
      const status = e.code === "APPROVAL_REQUIRED" ? 409 : e.code ? 422 : 500;
      return error(res, status, e.code || "FORM_EXPORT_FAILED", e.message || "The insurer form could not be prepared.");
    }
    event(c, "insurer_form_exported", {
      profile_id: result.profile.id,
      uin: result.profile.uin,
      form_version: result.profile.formVersion,
      populated_field_keys: result.fields.map((field) => field.key),
      unfilled_field_keys: result.unfilled_fields.map((field) => field.key),
      source_document_ids: result.source_document_ids,
    });
    writeCase(c);
    res.writeHead(200, {
      "content-type": "application/pdf",
      "content-length": result.bytes.length,
      "content-disposition": `attachment; filename=\"claimsathi-hdfc-ergo-${id.slice(0, 8)}-draft.pdf\"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-unfilled-field-keys": result.unfilled_fields.map((field) => field.key).join(","),
    });
    return res.end(result.bytes);
  }

  // GET /api/claims/:id/package
  async function handlePackage(req, res, u, { c, id, action }) {
    if (!["USER_APPROVED", "PACKAGE_EXPORTED"].includes(c.status))
      return error(
        res,
        409,
        "APPROVAL_REQUIRED",
        "Approve this review-ready package before exporting.",
      );
    if (c.status !== "PACKAGE_EXPORTED") {
      c.status = "PACKAGE_EXPORTED";
      event(c, "package_exported", {
        files: ["claim.json", "evidence-index.md", "claim-summary.html"],
      });
      writeCase(c);
    }
    return deliverGuarded(res, 200, c);
  }

  return async function routeClaimAction(req, res, u) {
    const m = u.pathname.match(CLAIM_ACTION_PATTERN);
    if (m) {
      const [, id, action] = m;
      const c = readCase(id);
      if (!c) return error(res, 404, "CLAIM_NOT_FOUND", "Claim not found.");
      if (req.method === "GET" && !action) return deliverGuarded(res, 200, c);
      if(req.method==="GET"&&action==="readiness"){
        const {buildReadiness,localizedReadiness}=require("./claim-readiness");
        const locale=u.searchParams.get("locale")||c.locale||"en";
        if(!["en","hi","hinglish"].includes(locale))
          return error(res,422,"READINESS_LOCALE_INVALID","Use English, Hindi or Hinglish.");
        const readiness=buildReadiness(c,{sourceIntegrity:doc=>uploadedSourceBytesIntact(c,doc.id)});
        return json(res,200,{readiness,localization:localizedReadiness(readiness,locale),
          external_model_used:false,coverage_decision:null});
      }
      if(req.method==="GET"&&action==="privacy-screen"){
        const doc=(c.documents||[]).find(d=>d.id===u.searchParams.get("document_id"));
        if(!doc||!doc.extraction||!uploadedSourceBytesIntact(c,doc.id))
          return error(res,404,"PRIVACY_SOURCE_NOT_AVAILABLE","Select an intact extracted document.");
        const {scanPII}=require("./privacy-screen");
        const originalText=String(doc.extraction.text||"");
        const truncated=originalText.length>30000;
        const screened=scanPII(originalText.slice(0,30000));
        // No original or redacted clinical text is returned; only the counts.
        return json(res,200,{document_id:doc.id,source_sha256:doc.sha256,
          detected:screened.detected,span_count:screened.span_count,
          categories:screened.categories,truncated,screened_characters:Math.min(30000,originalText.length),
          limitations:screened.warning+(truncated?" Only the first 30000 characters were scanned.":""),
          performed_locally:true,model_requests:0,no_external_processing:true});
      }
      if(req.method==="POST"&&["readiness-decide","readiness-translate"].includes(action)){
        if(c.approved_at)return error(res,409,"CLAIM_LOCKED","Approved packages cannot dispatch new inference.");
        const b=await bodyJson(req,res);if(!b)return;
        if(b.processing_consent!==true||
            (securityConfig.mode==="oidc"&&!hasPurposeConsent(c,"third_party_document_processing",securityConfig.consentCopyVersion)))
          return error(res,422,"PROCESSING_CONSENT_REQUIRED","Current authorized SIE processing consent is required.");
        const {buildReadiness}=require("./claim-readiness");
        const readiness=buildReadiness(c,{sourceIntegrity:doc=>uploadedSourceBytesIntact(c,doc.id)});
        if(b.expected_source_state_sha256!==readiness.source_state_sha256)
          return error(res,409,"READINESS_SOURCE_STALE","The claim documents or OCR review changed; reload readiness.");
        if(action==="readiness-decide"&&
           (!process.env.SIE_READINESS_DECIDE_MODEL||!process.env.SIE_READINESS_DECIDE_MAX_ESTIMATED_CREDITS))
          return error(res,503,"READINESS_DECIDE_DISABLED","An explicitly approved SIE Decide model and credit cap are required.");
        if(action==="readiness-translate"&&
           (!process.env.SIE_READINESS_TRANSLATION_MODEL||!process.env.SIE_READINESS_TRANSLATION_MAX_ESTIMATED_CREDITS))
          return error(res,503,"READINESS_TRANSLATION_DISABLED","An explicitly approved SIE translation model and credit cap are required.");
        if(action==="readiness-translate"&&!["hi","hinglish"].includes(b.locale))
          return error(res,422,"READINESS_TRANSLATION_LOCALE_INVALID","Choose Hindi or Hinglish.");
        const availability=await sie.status();
        if(!availability.ready)return error(res,503,"SIE_UNAVAILABLE","SIE model endpoint is unavailable.");
        let suggestion;
        try{
          suggestion=action==="readiness-decide"
            ?await sie.decideReadiness(readiness)
            :await sie.translateReadiness(readiness,b.locale);
        }catch{
          return error(res,503,"READINESS_MODEL_OR_BUDGET_UNAVAILABLE",
            "The selected model, allowed language, cost quotation or output validation failed.");
        }
        // A paid call may have completed while a separate session changed the claim.
        // Never overwrite the more recent claim or present a stale advisory.
        const current=readCase(id);
        if(!current||current.approved_at||
           buildReadiness(current,{sourceIntegrity:doc=>uploadedSourceBytesIntact(current,doc.id)}).source_state_sha256!==readiness.source_state_sha256)
          return error(res,409,"READINESS_CHANGED_AFTER_INFERENCE",
            "Claim evidence changed during advisory inference. Model output was discarded; check provider billing before rerunning.");
        appendGlobalAudit(action==="readiness-decide"?"readiness_decide_advisory":"readiness_translation_advisory",{
          actor_id:req.claimsathiActor?.user_id||"synthetic-local-demo",claim_id:id,
          result:"review_only",reason_code:"generic_enum_only"});
        // Optional Decide/translation results may carry generated wording.
        // Guard the final claimant-visible representation, not just the SIE
        // inference request or the model's JSON schema.
        return deliverGuarded(res,200,c,{readiness_status:readiness.status,suggestion,
          local_readiness_unchanged:true,insurance_coverage_decision:null,
          estimated_payable_paise:null});
      }

    const handler = ACTION_HANDLERS[`${req.method} ${action}`];
    if (handler) return handler(req, res, u, { c, id, action });
    }
    return null; // nothing matched: let the caller continue routing
  };
}






















module.exports = { createClaimRoutes, CLAIM_ACTIONS };
