#!/usr/bin/env python3
"""Local-only fast pilot screening: no hosted traffic, no billing, no human attestations."""
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
PRIVATE=ROOT/"work/ocr-upgrade/real-sie-pilot-v1"
PLAN=PRIVATE/"conditional-plan-v1.json"
SHA=lambda data:hashlib.sha256(data).hexdigest()
SUSPICIOUS={
    "patient_name":r"\bpatient\s*(?:name|full\s*name)\s*[:=-]",
    "record_identifier":r"\b(?:UHID|MRN|IPD\s*No|patient\s*(?:id|no)|admission\s*no)\s*[:=-]",
    "personal_contact":r"\b(?:mobile|phone|e-?mail|address)\s*[:=-]",
    "date_of_birth":r"\b(?:DOB|date\s*of\s*birth)\s*[:=-]",
    "aadhaar":r"\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b",
}
def create(path, content):
    fd=os.open(path,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    with os.fdopen(fd,"wb") as output:output.write(content)
def main():
    planbytes=PLAN.read_bytes()
    p=json.loads(planbytes)
    if p["status"]!="BLOCKED_PENDING_CONDITIONAL_APPROVALS" or p["paid_execution_authorized_now"]:
        raise RuntimeError("FAILED_SAFE_PENDING_PRECONDITION")
    items=[]
    for c in p["cases"]:
        source=ROOT/c["filename"]
        if source.is_symlink() or source.parent.resolve()!=(ROOT/"work/ocr-upgrade/real-corpus-staging-v2").resolve():
            raise RuntimeError("UNAPPROVED_SOURCE_PATH")
        data=source.read_bytes()
        if SHA(data)!=c["redacted_image_sha256"]:
            raise RuntimeError("SOURCE_SHA256_MISMATCH")
        with Image.open(source) as im:
            meta=sorted(im.info.keys())
            image_format=im.format
        if image_format!="PNG" or meta:
            raise RuntimeError("IMAGE_METADATA_NOT_STRIPPED")
        run=subprocess.run(["tesseract",str(source),"stdout","--psm","6","-l","eng"],
          capture_output=True,timeout=35,check=True)
        ocr=run.stdout
        t=ocr.decode("utf8","replace")
        alerts=[label for label,regex in SUSPICIOUS.items()
                if re.search(regex,t,re.IGNORECASE)]
        output=PRIVATE/(c["id"]+"-local-tesseract-draft.txt")
        create(output,ocr)
        # This is an automated regex scan: not an expert pixel privacy clearance.
        items.append({"id":c["id"],"source_sha256":c["redacted_image_sha256"],
                      "local_ocr_sha256":SHA(ocr),"local_ocr_bytes":len(ocr),
                      "local_ocr_lines":len(t.splitlines()),
                      "metadata_fields":meta,"automated_phi_indicator_types":alerts,
                      "automated_screen_only":True,
                      "qualified_privacy_clearance":"NOT_RECEIVED",
                      "source_rights":"NOT_RECEIVED","provider_billing":"NOT_RECONCILED",
                      "reference_status":"UNVERIFIED_MACHINE_OCR_DRAFT_NOT_GOLD",
                      "hosted_upload_allowed":False})
    result={"kind":"LOCAL_ONLY_REAL_SIE_PILOT_TECHNICAL_SCREEN_V1",
      "plan_sha256":SHA(planbytes),
      "status":"TECHNICAL_PREPARATION_DONE_EXTERNAL_APPROVALS_PENDING",
      "scanned_exact_images":len(items),
      "items":items,
      "hosted_upload_count":0,"paid_inference_count":0,
      "privacy_independently_approved":False,
      "provider_account_checked":False,
      "source_data_rights_approved":False}
    body=(json.dumps(result,indent=2)+"\n").encode()
    create(PRIVATE/"technical-screen-v1.json",body)
    print(json.dumps({"status":result["status"],
      "cases_scanned":len(items),
      "automated_indicator_types_by_case":{x["id"]:x["automated_phi_indicator_types"] for x in items},
      "result_sha256":SHA(body),"paid_sie_calls":0}))
if __name__=="__main__":main()
