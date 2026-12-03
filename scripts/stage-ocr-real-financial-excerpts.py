#!/usr/bin/env python3
"""Stage minimum-necessary, locally redacted financial-table excerpts for OCR review.
No network access, no provider inference, no copied patient header/record pages.
Immutable output under ignored work/. Crops are NOT independently privacy-approved.
"""
from __future__ import annotations
import hashlib
import io
import json
import os
from pathlib import Path
from PIL import Image, ImageOps

SOURCE = Path("/Users/mohaksinghal/Documents/GitHub/claimsathi/data")
DEST = Path(__file__).resolve().parents[1] / "work/ocr-upgrade/real-corpus-staging-v2"
# 1-based index in sorted directory, deliberately excludes discharge records,
# consent/preauth forms and duplicate administrative pages.
# x0,y0,x1,y1 fractions: financial tables ONLY; repeated patient headers,
# unique bill numbers, dates, provider names and signatures are excluded.
CROPS = [
    (1, "episode-a", "inpatient_summary", (.088,.236,.926,.615)),
    (4, "episode-b", "inpatient_bill", (.074,.367,.974,.715)),
    (7, "episode-c", "inpatient_lines_page1", (.105,.443,.823,.977)),
    (8, "episode-c", "inpatient_lines_page2", (.102,.096,.834,.530)),
    (9, "episode-c", "outpatient_bill", (.142,.363,.630,.470)),
    (10, "episode-d", "final_bill_categories", (.390,.383,.963,.568)),
    (15, "episode-d", "financial_settlement", (.054,.275,.886,.497)),
    (18, "episode-d", "bill_breakup_page1", (.462,.158,.950,.880)),
    (19, "episode-d", "bill_breakup_page2", (.468,.168,.945,.890)),
    (20, "episode-d", "bill_breakup_page3", (.472,.168,.942,.890)),
    (21, "episode-d", "bill_breakup_page4", (.472,.168,.942,.890)),
    (22, "episode-d", "bill_breakup_page5", (.470,.165,.943,.427)),
    (22, "episode-d", "bill_breakup_final_totals", (.179,.422,.637,.690)),
]
EXCLUDED_REASONS = {
    2: "administrative_continuation_no_itemized_financial_table",
    3: "discharge_summary", 5: "discharge_summary", 6: "discharge_summary",
    11: "discharge_summary", 12: "discharge_summary", 13: "discharge_summary",
    14: "discharge_summary",
    16: "medical_authorization_letter", 17: "cashless_pre_authorization",
}
def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
def create_only(destination: Path, data: bytes) -> None:
    fd = os.open(destination, os.O_CREAT|os.O_EXCL|os.O_WRONLY, 0o600)
    try:
        with os.fdopen(fd,"wb") as out:
            out.write(data)
    except BaseException:
        destination.unlink(missing_ok=True)
        raise
def build() -> None:
    files = sorted(SOURCE.glob("*.png"))
    if len(files)!=22 or any(not p.is_file() or p.is_symlink() for p in files):
        raise RuntimeError("SOURCE_INVENTORY_CHANGED_REVIEW_REQUIRED")
    os.makedirs(DEST,mode=0o700,exist_ok=True)
    if (DEST/"intake-v1.json").exists():
        raise RuntimeError("CREATE_ONLY_INTAKE_ALREADY_EXISTS")
    inventory=[]
    sources={}
    for i,p in enumerate(files,1):
        raw=p.read_bytes()
        with Image.open(io.BytesIO(raw)) as im:
            w,h=im.size
        sources[i]={"source_index":i,"original_basename":p.name,
                    "sha256":sha(raw),"width":w,"height":h,
                    "classification":("financial_source" if any(x[0]==i for x in CROPS)
                         else EXCLUDED_REASONS.get(i,"unclassified_requires_review"))}
        inventory.append(sources[i])
    excerpts=[]
    for sequence,(i,episode,kind,box) in enumerate(CROPS,1):
        raw=files[i-1].read_bytes()
        with Image.open(io.BytesIO(raw)) as original:
            im=ImageOps.exif_transpose(original).convert("RGB")
        w,h=im.size
        rect=(round(box[0]*w),round(box[1]*h),round(box[2]*w),round(box[3]*h))
        if rect[0]>=rect[2] or rect[1]>=rect[3]:
            raise RuntimeError("BAD_CROP_REGION")
        # Re-encode fresh PNG to discard image EXIF, thumbnail and original names.
        region=im.crop(rect)
        cropped=Image.new("RGB",region.size,(255,255,255))
        cropped.paste(region)
        buffer=io.BytesIO()
        cropped.save(buffer,"PNG",optimize=True)
        cropped_bytes=buffer.getvalue()
        name=f"finance-excerpt-{sequence:02d}.png"
        create_only(DEST/name,cropped_bytes)
        excerpts.append({"id":f"finance-excerpt-{sequence:02d}",
            "episode_group":episode,"source_index":i,"source_sha256":sources[i]["sha256"],
            "source_type":kind,"roi_fraction":box,"roi_pixels":rect,
            "path":name,"mime_type":"image/png","sha256":sha(cropped_bytes),
            "dimensions":cropped.size,"annotation_status":"NOT_DUAL_REVIEWED",
            "deidentification_status":"MINIMUM_NECESSARY_CROP_REQUIRES_INDEPENDENT_VISUAL_SIGNOFF",
            "eligible_for_hosted_upload":False})
    manifest={"schema_version":"1.0","corpus_kind":"REAL_HOSPITAL_DOCUMENTS_USER_SUPPLIED",
        "originals_unchanged":True,
        "chat_authorization":"USER_PERMITS_APPROPRIATELY_DEIDENTIFIED_HOSTED_SIE_PROCESSING",
        "patient_consent_or_data_license":"NOT_INDEPENDENTLY_VERIFIED",
        "independent_privacy_review":"PENDING",
        "independent_dual_gold_annotations":"MISSING",
        "hosted_paid_inference_authorized":False,
        "hosted_upload_permitted_by_preflight":False,
        "production_acceptance_status":"BLOCKED",
        "source_directory_count":len(inventory),"financial_source_pages":len({x[0] for x in CROPS}),
        "financial_excerpts":len(excerpts),"apparent_patient_episode_groups":4,
        "note":"Four visual episode groups are not four formally verified independent patients.",
        "sources":inventory,"excerpts":excerpts}
    data=(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n").encode()
    create_only(DEST/"intake-v1.json",data)
    print(json.dumps({"status":"LOCAL_MINIMUM_NECESSARY_STAGING_ONLY",
        "source_count":len(inventory),"financial_page_count":manifest["financial_source_pages"],
        "financial_excerpt_count":len(excerpts),"excluded_source_pages":len(EXCLUDED_REASONS),
        "manifest_sha256":sha(data),"vendor_uploads":0,"paid_extract_calls":0,
        "privacy_review":"REQUIRED","independent_gold":"MISSING"}))
if __name__=="__main__":
    build()
