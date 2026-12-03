#!/usr/bin/env python3
"""Generate a wholly original fictitious INR hospital bill for SIE live testing.
Contains no real hospital/patient data, source from webpages or personal info.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import hashlib, json, os, sys

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"work"/"ocr-upgrade"/"sie-hackathon-original-synthetic"
PNG=OUT/"original-indian-hospital-bill.png"
LABELS=OUT/"original-indian-hospital-bill.labels.json"
if PNG.exists() or LABELS.exists():
    raise SystemExit("SYNTHETIC_SIE_FIXTURE_ALREADY_EXISTS")
OUT.mkdir(parents=True,exist_ok=True,mode=0o700)
os.chmod(OUT,0o700)

rows=[
    ("General ward bed", 3, 1800, 5400),
    ("Nursing care", 3, 600, 1800),
    ("Doctor consultation", 2, 900, 1800),
    ("Blood count laboratory", 1, 750, 750),
    ("Ultrasound abdomen", 1, 1200, 1200),
    ("Medicines and pharmacy", 1, 2430, 2430),
    ("Dressing and consumables", 2, 310, 620),
    ("Procedure room", 1, 4500, 4500),
]
assert all(q*rate==total for _,q,rate,total in rows)
subtotal=sum(row[-1] for row in rows)
discount, tax, advance=500, 0, 5000
final=subtotal-discount+tax
balance=final-advance
canvas=Image.new("RGB",(1600,1900),"white")
draw=ImageDraw.Draw(canvas)
fontfile="/System/Library/Fonts/Supplemental/Arial.ttf"
boldfile="/System/Library/Fonts/Supplemental/Arial Bold.ttf"
def font(n,bold=False):
    try: return ImageFont.truetype(boldfile if bold else fontfile,n)
    except OSError: return ImageFont.load_default()
def text(pos,string,size=32,bold=False,fill="#14253a"):
    draw.text(pos,string,font=font(size,bold),fill=fill)
draw.rounded_rectangle((52,45,1548,1850),outline="#cbd5e1",width=3,radius=20)
draw.rectangle((54,46,1546,220),fill="#ecf6fc")
text((100,92),"CLAIMSATHI DEMO HOSPITAL",49,True)
text((100,164),"FICTIONAL SAMPLE - NOT A PATIENT RECORD",26,True,"#9c3151")
text((100,276),"ITEMIZED HOSPITAL BILL  |  CURRENCY: INR",35,True)
text((100,350),"Demo reference: EXAMPLE-0001",26)
text((100,393),"Issue date: 2026-12-01   |   Hospital: Fictional Demonstration",24)
headers=[("Service / Description",95),("Qty",830),("Unit INR",1040),("Amount INR",1288)]
draw.rectangle((89,470,1510,542),fill="#e1edfa")
for item,x in headers:text((x,492),item,26,True)
y=560
for idx,(description,qty,rate,amount) in enumerate(rows):
    if idx%2==0:draw.rectangle((89,y-12,1510,y+64),fill="#f7fafc")
    text((95,y+7),description,29)
    text((855,y+7),str(qty),28)
    text((1047,y+7),f"{rate:,}.00",28)
    text((1288,y+7),f"{amount:,}.00",28)
    y+=92
draw.line((89,y+25,1510,y+25),fill="#64748b",width=2)
for label,amount in [
    ("SUBTOTAL",subtotal),("DISCOUNT",discount),
    ("TAX",tax),("GRAND TOTAL",final),
    ("ADVANCE PAID",advance),("BALANCE DUE",balance)]:
    y+=72
    text((950,y),label,24,True)
    text((1288,y),f"{amount:,}.00",26,True)
text((110,1786),"All names, charges and cases in this image are fictional.",24,False,"#6b7280")
canvas.save(PNG,format="PNG",optimize=True)
digest=hashlib.sha256(PNG.read_bytes()).hexdigest()
gold={
 "kind":"ORIGINAL_SYNTHETIC_NOT_REAL_PATIENT",
 "origin":"Created locally for ClaimSathi SIE hackathon OCR",
 "license":"Project-authored fictional sample for OCR diagnostics",
 "source_sha256":digest,
 "invoice_total_inr":str(final),
 "balance_due_inr":str(balance),
 "rows":[{"label":desc,"quantity":qty,"unit_inr":rate,"total_inr":amt}
         for desc,qty,rate,amt in rows],
 "financial":{"subtotal":subtotal,"discount":discount,"tax":tax,
              "grand_total":final,"advance":advance,"balance_due":balance}
}
fd=os.open(LABELS,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,"w",encoding="utf8") as f:
    json.dump(gold,f,indent=2);f.write("\n")
print(json.dumps({"kind":gold["kind"],"image_sha256":digest,
                  "rows":len(rows),"expected_total_inr":final,
                  "image_bytes":PNG.stat().st_size}))
