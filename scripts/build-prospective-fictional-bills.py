#!/usr/bin/env python3
"""Generate a NEW, seed-pinned set of fictional hospital-bill image challenges.

These are wholly synthetic rendered PNGs. Not a real or independent hospital
dataset. The generated labels are kept separate from the OCR runner, which
only receives image paths. This is not a Superlinked SIE provider evaluation.
"""
import hashlib
import json
import random
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "evals" / "prospective-fictional-vision"
SEED = 2026120217
FONT = "/System/Library/Fonts/SFNSMono.ttf"
TERMS = [
    "ROOM CHARGE", "CONS FEE", "LAB TESTS", "RMO VIS CHG",
    "OR / PROC", "MEDICINES", "NURSING", "CT SCAN",
    "ECG TEST", "BANDAGES", "PROCEDURE", "DRESSING",
]
STYLES = ["clean-mono", "two-column", "light-scan", "low-res"]
VARIANTS = (
    [("development", i, style) for i, style in enumerate(STYLES)]
    + [("heldout", i, STYLES[i % len(STYLES)]) for i in range(12)]
)
def draw_bill(kind, i, style):
    rng = random.Random(SEED + i * 113 + (1 if kind == "heldout" else 891))
    names = rng.sample(TERMS, rng.randint(4, 6))
    charges = [f"{rng.randint(1, 49) * 100 + rng.randint(0, 99):d}.00" for _ in names]
    # Each figure is authored before any OCR; no result-dependent tuning.
    total_paise = sum(int(x.replace(".", "")) for x in charges)
    total = f"{total_paise // 100}.00"
    reference = f"FS/{'H' if kind == 'heldout' else 'D'}/26-{i+101:03d}"
    label = f"{kind}-{i+1:02d}-{style}"
    if style == "clean-mono":
        width, height, font_size, step = 1120, 820, 28, 47
    elif style == "two-column":
        width, height, font_size, step = 1220, 850, 30, 52
    elif style == "light-scan":
        width, height, font_size, step = 1080, 830, 28, 48
    else:
        width, height, font_size, step = 1030, 780, 24, 42
    font = ImageFont.truetype(FONT, font_size)
    heading = ImageFont.truetype(FONT, font_size + 3)
    image = Image.new("RGB", (width, height), (250, 250, 248))
    d = ImageDraw.Draw(image)
    left, right = 72, width - 100
    dark = (34, 39, 43)
    d.text((left, 46), "FICTIONAL HOSPITAL BILL", font=heading, fill=dark)
    d.text((left, 105), "SYNTHETIC TEST ONLY - NO PATIENT DATA", font=font, fill=dark)
    d.text((left, 160), f"Bill ref {reference}", font=font, fill=dark)
    d.line((left, 220, right+20, 220), fill=(95, 100, 105), width=2)
    d.text((left, 235), "DESCRIPTION", font=font, fill=dark)
    d.text((right-120, 235), "INR", font=font, fill=dark)
    d.line((left, 280, right+20, 280), fill=(110, 110, 110), width=2)
    base_y = 297
    if style == "two-column":
        d.line((right-198, 281, right-198, base_y + step*(len(names)+1)+12),
               fill=(167, 169, 171), width=2)
    for j, (name, amount) in enumerate(zip(names, charges)):
        y = base_y + j * step
        d.text((left, y), name, font=font, fill=dark)
        bbox = d.textbbox((0, 0), amount, font=font)
        d.text((right+20 - (bbox[2]-bbox[0]), y), amount, font=font, fill=dark)
        if style in ("two-column", "light-scan"):
            d.line((left, y + step - 4, right+20, y + step - 4),
                   fill=(205, 204, 203), width=1)
    y_total = base_y + step * len(names) + 18
    d.line((left, y_total-10, right+20, y_total-10), fill=(80, 80, 80), width=2)
    d.text((left, y_total+5), "TOTAL", font=heading, fill=dark)
    bbox = d.textbbox((0, 0), total, font=heading)
    d.text((right+20 - (bbox[2]-bbox[0]), y_total+5), total, font=heading, fill=dark)
    d.text((left, height-51), "NOT AN INSURER CLAIM OR REAL BILL", font=font, fill=(50, 55, 55))
    if style == "light-scan":
        image = image.filter(ImageFilter.GaussianBlur(0.6))
        image = image.rotate(0.4, resample=Image.Resampling.BICUBIC,
                             expand=False, fillcolor=(251, 251, 249))
    if style == "low-res":
        reduced=image.resize((width*67//100, height*67//100),
                              Image.Resampling.BILINEAR)
        image=reduced.resize((width, height), Image.Resampling.BILINEAR)
        image=image.filter(ImageFilter.GaussianBlur(0.4))
    path=OUT / f"{label}.png"
    image.save(path, format="PNG", optimize=True)
    source=path.read_bytes()
    return {
        "id":label, "split":kind, "style":style,
        "source_file":path.name, "source_image_sha256":hashlib.sha256(source).hexdigest(),
        "source_bytes":len(source), "source_width":width, "source_height":height,
        "invoice_reference":reference,
        "items":[{"description":name, "amount_rupees":amount}
                 for name, amount in zip(names, charges)],
        "total_rupees":total,
        "expected_safe_use":"local_ocr_diagnostic_only_not_real_claim"
    }

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    expected={f"{kind}-{i+1:02d}-{style}.png" for kind,i,style in VARIANTS}
    for path in OUT.iterdir():
        if path.suffix.lower()==".png" and path.name not in expected:
            raise RuntimeError(f"Unknown image cannot be overwritten: {path.name}")
    cases=[draw_bill(kind,i,style) for kind,i,style in VARIANTS]
    manifest={
        "schema":"claimsathi-prospective-fictional-image-ocr-v1",
        "generator_seed":SEED, "synthetic_only":True,
        "authored_before_model_ocr":True,
        "independently_sourced_hospital_bills":False,
        "new_hosted_superlinked_calls":0,
        "private_patient_images_used":False,
        "renderer":"Pillow generated PNGs; not natural photographed documents",
        "label_provenance":"deterministically generated from seed, NOT independently human annotated",
        "split_definition":"4 development images, 12 heldout from an untouched seeded batch",
        "cases":cases
    }
    target=OUT/"reference-labels.json"
    if target.exists():
        old=json.loads(target.read_text())
        if old != manifest:
            raise RuntimeError("Prospective reference labels differ from committed source")
    target.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({"status":"FICTIONAL_RENDERED_IMAGES_READY",
                      "images":len(cases),
                      "development":sum(c["split"]=="development" for c in cases),
                      "heldout":sum(c["split"]=="heldout" for c in cases),
                      "total_bytes":sum(c["source_bytes"] for c in cases),
                      "private_patient_files":0,
                      "references":str(target)}))
if __name__=="__main__":main()
