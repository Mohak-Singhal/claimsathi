#!/usr/bin/env python3
"""Produce PII-minimized charge-table-only screenshots from user-provided bills.
No hosted calls. Source SHA-256 must match the original immutable local pilot.
Only exact reviewed page+pixel rectangles are allowed. No OCR/full document copy.
"""
import hashlib,json,os,re
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
SOURCE_ENV=os.environ.get("CLAIMSATHI_BILL_SCREENSHOT_DIR")
if not SOURCE_ENV:raise SystemExit("LOCAL_SCREENSHOT_DIRECTORY_ENV_REQUIRED")
SOURCE=Path(SOURCE_ENV).expanduser().resolve()
DEST=ROOT/"work"/"ocr-upgrade"/"sie-real-bill-table-crops-v1"
BASELINE=ROOT/"work"/"ocr-upgrade"/"phase1-local-user-bills-v1.json"
GOLD=ROOT/"work"/"ocr-upgrade"/"phase1-private-screenshot-selected-reference-v1.json"
def digest(data):return hashlib.sha256(data).hexdigest()
specs=[
 {"page":4,"id":"real_table_p04_final_bill","crop":[52,359,724,702],"scale":3,
  "source_kind":"REAL_HOSPITAL_FINAL_BILL_BILLING_AND_SETTLEMENT_TABLE_ONLY"},
 {"page":7,"id":"real_table_p07_hospital_invoice","crop":[92,481,714,1073],"scale":2,
  "source_kind":"REAL_HOSPITAL_ITEMIZED_INVOICE_ROOM_ICU_PROFESSIONAL_TABLE_ONLY"}
]
data=json.loads(BASELINE.read_text())
ref=json.loads(GOLD.read_text())
assert data["source_page_count"]==22 and len(data["screenshots"])==22
files=sorted(SOURCE.glob("*.png"),key=lambda f: tuple(map(int,re.search(
    r"at\s+(\d+)\.(\d+)\.(\d+)",f.name).groups())))
assert len(files)==22
if DEST.exists():raise RuntimeError("REDACTED_CROP_FOLDER_ALREADY_EXISTS")
DEST.mkdir(parents=True,mode=0o700)
os.chmod(DEST,0o700)
manifest={
 "kind":"PII_MINIMIZED_REAL_BILL_CHARGE_TABLE_ONLY_CROPS",
 "source_is_original_real_hospital_statement_images":True,
 "human_verified_redaction":"PENDING_VISUAL_REVIEW_BEFORE_ANY_NETWORK_REQUEST",
 "never_upload_full_original_images":True,
 "include_patient_names_addresses_ids_in_crops":False,
 "rights_to_reuse_licence_independently_verified":False,
 "independent_corpus_acceptance_met":False,
 "includes_only_table_sections":True,
 "samples":[]
}
for spec in specs:
 i=spec["page"]-1
 p=files[i]
 source_bytes=p.read_bytes()
 original_sha=data["screenshots"][i]["source_sha256"]
 assert digest(source_bytes)==original_sha, "ORIGINAL_IMAGE_CHANGED"
 if ref["pages"][str(spec["page"])]["source_sha256"]!=original_sha:
  raise ValueError("SELECTED_LABELS_SOURCE_MISMATCH")
 im=Image.open(p)
 x0,y0,x1,y1=spec["crop"]
 if x0<0 or y0<0 or x1>im.width or y1>im.height or x1<=x0 or y1<=y0:
  raise ValueError("INVALID_CROP")
 if spec["page"]==4 and y0<355:raise ValueError("CROP_EXPOSES_PERSON_DETAILS")
 if spec["page"]==7 and y0<480:raise ValueError("CROP_EXPOSES_PERSON_DETAILS")
 cropped=im.convert("RGB").crop((x0,y0,x1,y1))
 if spec["page"]==4:
  # Remove left-side footer, signatory/seal and hospital provider metadata;
  # keep table and financial reconciliation column on the right.
  from PIL import ImageDraw
  dc=ImageDraw.Draw(cropped)
  dc.rectangle((0,210,475,cropped.height),fill="white")
 zoom=spec["scale"]
 cropped=cropped.resize((cropped.width*zoom,cropped.height*zoom),
                        Image.Resampling.LANCZOS)
 target=DEST/(spec["id"]+".png")
 cropped.info.clear()  # Discard copied ICC profile and other PNG metadata.
 cropped.save(target,format="PNG",optimize=True)
 os.chmod(target,0o600)
 raw=target.read_bytes()
 manifest["samples"].append({
  "id":spec["id"],"source_page":spec["page"],
  "source_original_sha256":original_sha,
  "redacted_crop_sha256":digest(raw),
  "source_original_full_image_copied":False,
  "pixel_crop":spec["crop"],"resize_factor":zoom,
  "crop_width":cropped.width,"crop_height":cropped.height,
  "expected_reference_charge_rows":len(ref["pages"][str(spec["page"])]["rows"]),
  "expected_reference_financial_labels":len(ref["pages"][str(spec["page"])]["totals"]),
  "contains_personal_identifiers_verified_absent":False,
  "billing_table_only":True,
  "separate_source_document_group":data["screenshots"][i]["document_group"],
  "source_kind":spec["source_kind"]
 })
mfile=DEST/"source-manifest.json"
fd=os.open(mfile,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,"w",encoding="utf8") as f:json.dump(manifest,f,indent=2);f.write("\n")
print("REDACTED_CROP_PREPARED",json.dumps({"count":len(specs),
 "source_pages":[4,7],"crop_dimensions":[[x["crop_width"],x["crop_height"]] for x in manifest["samples"]],
 "status":manifest["human_verified_redaction"]}))
