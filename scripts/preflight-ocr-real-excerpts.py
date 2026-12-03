#!/usr/bin/env python3
"""Fail-closed, no-network preflight of locally cropped real hospital-bill excerpts."""
from __future__ import annotations
from pathlib import Path
from PIL import Image
import hashlib
import json
import os

ROOT=Path(__file__).resolve().parents[1]
WORK=ROOT/"work/ocr-upgrade/real-corpus-staging-v2"
SOURCE=Path("/Users/mohaksinghal/Documents/GitHub/claimsathi/data")
digest=lambda b:hashlib.sha256(b).hexdigest()

def main():
    source=WORK/"intake-v1.json"
    data=source.read_bytes()
    manifest=json.loads(data)
    issues=[]
    def flag(code):
        if code not in issues: issues.append(code)
    orig=sorted(SOURCE.glob("*.png"))
    if len(orig)!=22 or len(manifest.get("sources",[]))!=22:
        flag("SOURCE_INVENTORY_CHANGED")
    for row in manifest.get("sources",[]):
        n=row.get("source_index")
        if not isinstance(n,int) or n<1 or n>len(orig):
            flag("INVALID_SOURCE_INDEX"); continue
        src=orig[n-1]
        if src.is_symlink() or src.name!=row.get("original_basename") or digest(src.read_bytes())!=row.get("sha256"):
            flag("ORIGINAL_SOURCE_IDENTITY_CHANGED")
    excerpts=manifest.get("excerpts",[])
    ids=set()
    for row in excerpts:
        rel=row.get("path","")
        if not isinstance(rel,str) or not rel.startswith("finance-excerpt-") or "/" in rel or "\\" in rel:
            flag("INVALID_EXCERPT_FILENAME"); continue
        p=WORK/rel
        if p.is_symlink() or not p.is_file():
            flag("MISSING_OR_SYMLINKED_EXCERPT"); continue
        raw=p.read_bytes()
        if digest(raw)!=row.get("sha256"):
            flag("EXCERPT_SHA256_MISMATCH")
        if row.get("id") in ids: flag("DUPLICATE_ID")
        ids.add(row.get("id"))
        with Image.open(p) as im:
            if im.format!="PNG" or im.mode!="RGB" or tuple(im.size)!=tuple(row.get("dimensions",[])):
                flag("EXCERPT_FORMAT_OR_DIMENSIONS_MISMATCH")
            if "exif" in im.info or "icc_profile" in im.info or im.getexif():
                flag("UNEXPECTED_EMBEDDED_IMAGE_METADATA")
    if len(excerpts)!=13 or len(ids)!=13: flag("UNEXPECTED_FINANCIAL_EXCERPT_COUNT")
    if len({r.get("source_index") for r in excerpts})!=12:
        flag("UNEXPECTED_FINANCIAL_PAGE_COUNT")
    flags=[
        "INDEPENDENT_PRIVACY_REVIEW_NOT_PROVIDED",
        "INDEPENDENT_TWO_REVIEWER_GOLD_ANNOTATIONS_NOT_PROVIDED",
        "PATIENT_RIGHTS_OR_DATA_LICENSE_EVIDENCE_NOT_PROVIDED",
        "INDEPENDENT_HELD_OUT_BILL_COUNT_BELOW_300",
        "EXPLICIT_PAID_INFERENCE_CREDIT_CAP_NOT_PROVIDED",
    ]
    result={"status":"BLOCKED_REAL_CORPUS_ACCEPTANCE",
        "local_source_integrity":"PASS" if not issues else "FAIL",
        "local_errors":issues,"outstanding_approval_gates":flags,
        "source_count":len(orig),"financial_page_count":len({r.get("source_index") for r in excerpts}),
        "cropped_financial_excerpts":len(excerpts),
        "episode_groups_visual_only":len({r.get("episode_group") for r in excerpts}),
        "vendor_processing_permission_by_user":"YES_FOR_APPROPRIATELY_DEIDENTIFIED_ONLY",
        "independent_privacy_review":"NOT_ATTESTED",
        "hosted_uploads_in_this_preflight":0,
        "paid_inference_dispatches":0,
        "actual_hosted_accuracy":"NOT_MEASURED",
        "original_files_modified":False,
        "manifest_sha256":digest(data)}
    out=(json.dumps(result,indent=2)+"\n").encode()
    p=WORK/"preflight-v11.json"
    fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,"wb") as f: f.write(out)
    print(json.dumps(result))
    if issues: raise SystemExit(2)
if __name__=="__main__": main()
