#!/usr/bin/env python3
"""Create immutable PRIVATE handoff packets for independent reviewers and billing.
All approver names, signatures, agreements and settled billing MUST be supplied
by real humans/providers. No network or SIE inference is performed here.
"""
from __future__ import annotations
from pathlib import Path
import hashlib
import json
import os
import re
import unicodedata

ROOT=Path(__file__).resolve().parents[1]
PRIVATE=ROOT/"work/ocr-upgrade/real-sie-pilot-v1"
PLAN=PRIVATE/"conditional-plan-v1.json"
DRAFT=PRIVATE/"single-reader-visual-transcription-draft-v1.json"
sha=lambda b:hashlib.sha256(b).hexdigest()
def create(filename,data):
    out=PRIVATE/filename
    raw=(json.dumps(data,ensure_ascii=False,indent=2)+"\n").encode()
    fd=os.open(out,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"wb") as dest:dest.write(raw)
    return sha(raw)
def money(amount):
    if not isinstance(amount,str) or not re.fullmatch(r"\d+",amount):
        raise ValueError("INVALID_INTEGER_PAISE")
    return int(amount)
def build():
    plan=json.loads(PLAN.read_text())
    draft=json.loads(DRAFT.read_text())
    if plan["status"]!="BLOCKED_PENDING_CONDITIONAL_APPROVALS" or len(plan["cases"])!=2:
        raise RuntimeError("UNEXPECTED_APPROVAL_STATUS")
    if draft["kind"]!="SINGLE_ASSISTANT_VISUAL_TRANSCRIPTION_DRAFT_NOT_INDEPENDENT_GOLD":
        raise RuntimeError("DRAFT_NOT_INDEPENDENT")
    by_id={e["id"]:e for e in draft["entries"]}
    if set(by_id)!={c["id"] for c in plan["cases"]}:
        raise RuntimeError("WRONG_SOURCE_SELECTION")
    audited=[]
    for c in plan["cases"]:
        d=by_id[c["id"]]
        if not c["redacted_image_sha256"].startswith(d["source_sha256"]):
            raise RuntimeError("DRAFT_SOURCE_SHA256_DIFFERENT")
        rows=d["rows"]
        if len(rows)!=len({r["visual_row"] for r in rows}):
            raise RuntimeError("DUPLICATE_ROW_INDEX")
        total=sum(money(r["reported_total_paise"]) for r in rows)
        if total!=money(d["source_line_item_sum_paise"]):
            raise RuntimeError("DRAFT_ARITHMETIC_INCORRECT")
        summaries={v["label"]:money(v["amount_paise"]) for v in d["financial"]}
        if c["id"]=="finance-excerpt-01":
            diff=total-summaries["Gross Amount"]
            recon=summaries["Net Payable"]-summaries["Advance Amount"]-summaries["Balance Amount"]
        else:
            diff=total-summaries["Total of Other Expenses"]
            recon=summaries["Grand Total"]-summaries["Patient Paid Amount"]-summaries["Balance"]
        audited.append({"id":c["id"],"source_sha256":c["redacted_image_sha256"],
            "assistant_draft_visible_row_count":len(rows),
            "sum_visible_rows_paise":str(total),
            "sum_minus_printed_section_or_gross_paise":str(diff),
            "payment_reconciliation_residual_paise":str(recon),
            "draft_is_gold":False,
            "human_review_needed":diff!=0,
            "note":"All numbers from assistant reading of source crop, not independent labels."})
    # Two completely BLANK blinded forms, with no assistant text or draft labels.
    empty={
      "kind":"INDEPENDENT_BLINDED_HUMAN_GOLD_REVIEW_TEMPLATE_NOT_SUBMITTED",
      "protocol":"Review exact private crop pixels independently; do NOT open single-reader draft or another reviewer file.",
      "fields":["description","quantity","unit_price_paise","discount_paise","tax_paise","reported_total_paise","source_page","row_bbox_pixels"],
      "number_format":"INR quantities as strings, money in exact integer paise strings; null for genuinely missing printed fields; do not hallucinate zero discounts/tax.",
      "reference_crops":[{"id":c["id"],"source_sha256":c["redacted_image_sha256"],
                          "private_relative_path":c["filename"]} for c in plan["cases"]],
      "annotation_cases":[{"case_id":c["id"],"rows":[],"financial_summaries":[],
                           "unreadable_or_ambiguous":[],"reviewer_notes":None}
                          for c in plan["cases"]],
      "reviewer_legal_name":None,"reviewer_role":None,"reviewer_signature":None,
      "date_of_review":None,"status":"NOT_COMPLETED","approved":False}
    f1=create("blind-reviewer-a-BLANK-v1.json",dict(empty,reader_slot="A"))
    f2=create("blind-reviewer-b-BLANK-v1.json",dict(empty,reader_slot="B"))
    adjudicate={
        "kind":"THIRD_INDEPENDENT_ADJUDICATOR_TEMPLATE_NOT_COMPLETED",
        "read_a_after_locked_sha256":None,"read_b_after_locked_sha256":None,
        "resolved_cases":[{"id":c["id"],"rows":[],"summaries":[],"disagreements":[]}
                          for c in plan["cases"]],
        "assistant_draft_access_only_after_independent_reviews_locked":True,
        "reviewer_legal_name":None,"reviewer_signature":None,
        "status":"NOT_COMPLETED","independent_gold_available":False}
    f3=create("blind-adjudicator-BLANK-v1.json",adjudicate)
    privacy={
        "kind":"HUMAN_PRIVACY_CLEARANCE_CHECKLIST_NOT_SIGNED",
        "scope":"Exact de-identified excerpt pixels only; do not approve original full patient records.",
        "source_image_metadata_machine_checked":True,
        "cases":[{"id":c["id"],"sha256":c["redacted_image_sha256"],
                  "pixel_level_direct_identifiers_absent":None,
                  "pixel_level_quasi_identifiers_assessed":None,
                  "notes_on_dates_locations_numbers_stamps":None,
                  "metadata_and_hidden_payload_examined":None,
                  "cleared_for_transmission_to_SIE":None} for c in plan["cases"]],
        "privacy_reviewer":None,"reviewer_qualification":None,
        "review_date":None,"signed_report_sha256":None,
        "status":"NOT_SIGNED","approved":False}
    f4=create("privacy-clearance-BLANK-v1.json",privacy)
    rights={
        "kind":"ORIGINAL_DATA_OWNER_PROCESSING_PERMISSION_TEMPLATE_NOT_APPROVED",
        "case_sha256":[{"id":c["id"],"sha256":c["redacted_image_sha256"]}
                       for c in plan["cases"]],
        "data_owner_legal_name":None,"lawful_basis_or_source_licence":None,
        "allow_transmission_to_named_SIE_vendor":None,
        "purpose_limited_to_two_financial_excerpts":True,
        "international_transfer_and_data_retention_terms_reviewed":None,
        "documented_evidence_file_sha256":None,
        "authorizing_signatory":None,"signed_date":None,
        "status":"NOT_SUBMITTED","approved":False}
    f5=create("data-rights-BLANK-v1.json",rights)
    bill={
        "kind":"OFFICIAL_PROVIDER_BILLING_RECONCILIATION_TEMPLATE_NOT_SETTLED",
        "previous_problem":"LightOnOCR-2-1B provisioning failure with UNKNOWN final charge",
        "prior_provider_run_reference":"work/ocr-upgrade/phase1-hosted-cghs-v1.json",
        "previous_real_crop_successful_usage_credits":"372.000000",
        "previous_public_cghs_confirmed_successful_usage_credits":"211.000000",
        "new_pilot_credits_authorized_max":"1000.000000",
        "new_pilot_credits_used":"0.000000",
        "failed_lighton_final_amount_credits":None,
        "provider_invoice_statement_reference":None,
        "prior_failure_settled":None,
        "current_usable_balance_credits":None,
        "account_credit_check_reference":None,
        "provider_billing_reviewer":None,"status":"NOT_RECONCILED",
        "approved_for_new_spend":False}
    f6=create("provider-billing-BLANK-v1.json",bill)
    audit={"kind":"ASSISTANT_DRAFT_ARITHMETIC_AUDIT_NOT_GOLD",
       "draft_sha256":sha(DRAFT.read_bytes()),"cases":audited,
       "financial_comparisons_exact_integer_paise":True,
       "can_count_as_independent_validation":False,
       "can_close_privacy_rights_billing":False,
       "active_paid_pilot_authorization":False,
       "hosted_inference_dispatches":0}
    f7=create("local-draft-arithmetic-audit-v1.json",audit)
    print(json.dumps({"status":"REVIEW_PACKETS_CREATED_NOT_APPROVED",
       "templates":6,"arithmetic_audit_sha256":f7,
       "rows_drafted":sum(x["assistant_draft_visible_row_count"] for x in audited),
       "per_case_residuals_paise":[{"id":x["id"],"line_sum_difference":x["sum_minus_printed_section_or_gross_paise"],
          "payment_balance_difference":x["payment_reconciliation_residual_paise"]} for x in audited],
       "independent_reviews_done":0,"provider_paid_requests":0}))
if __name__=="__main__":build()
