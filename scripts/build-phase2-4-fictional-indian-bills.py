#!/usr/bin/env python3
"""Make development-only ORIGINAL fictional Indian hospital bills.
Each image and its arithmetic oracle is written to ignored work/ only.
No real patient information, real market rates, insurer decisions, or SIE calls.
The generated JSON is not independently annotated clinical/insurance gold.
"""
import hashlib,json,os,random
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

ROOT=Path(__file__).resolve().parents[1]
SOURCE=ROOT/"work/public-phase2-4/public-terminology-v1.json"
DEST=ROOT/"work/public-phase2-4/synthetic-indian-bills-v1"
FONTPATH="/System/Library/Fonts/Supplemental/Arial.ttf"
BOLDPATH="/System/Library/Fonts/Supplemental/Arial Bold.ttf"
def sha(data):return hashlib.sha256(data).hexdigest()
def money(paise):return f"{paise//100:,}.{paise%100:02d}"
def fonts():
    return {size:ImageFont.truetype(FONTPATH,size) for size in [20,22,26,30]},\
        {size:ImageFont.truetype(BOLDPATH,size) for size in [20,22,24,28,34]}
def source_terms():
    doc=json.loads(SOURCE.read_text())
    if doc.get("usage")!="LOCAL_RESEARCH_TERMINOLOGY_ONLY_NOT_INSURANCE_RULES":
        raise RuntimeError("UNVERIFIED_PUBLIC_TERMINOLOGY")
    # For visual layout tests only use short one-line labels: avoid truncation,
    # escaping and paragraph wrapping affecting the OCR record box.
    out=[]
    seen=set()
    for term in doc["candidates"]:
        s=term["label"].strip()
        if len(s)<8 or len(s)>49 or not any(c.isalpha() for c in s):
            continue
        if (s.casefold() in seen or term.get("human_label_reviewed") is not False or
            term.get("private_insurer_rate") is not None):
            continue
        seen.add(s.casefold())
        out.append(term)
    if len(out)<300:raise RuntimeError("PUBLIC_SOURCE_GLOSSARY_TOO_SMALL")
    return out,sha(SOURCE.read_bytes())
def box(draw,coords,fill=None,outline="#C7CFD9",width=2):
    draw.rectangle(coords,fill=fill,outline=outline,width=width)
def savepng(im,file):
    im.info.clear()
    im.save(file,format="PNG",optimize=True)
    os.chmod(file,0o600)
def draw_one(index,items,fn,normal,bold,rng):
    width,height=1580,1810
    im=Image.new("RGB",(width,height),("#FAFAF8" if index%3 else "#FDFDFD"))
    d=ImageDraw.Draw(im)
    d.text((80,52),"FICTIONAL HOSPITAL BILL",font=bold[34],fill="#152C40")
    d.text((80,101),"DEVELOPMENT FIXTURE - NOT A REAL PATIENT OR INSURANCE CLAIM",
           font=bold[20],fill="#AE2B2B")
    d.text((80,153),f"Sample Teaching Hospital | Invoice SIM-{index:04d} | INR",
           font=normal[26],fill="#223E53")
    d.text((80,194),"All figures below are invented for software testing.",
           font=normal[22],fill="#53677A")
    box(d,(74,253,1500,327),fill="#EDF2F5")
    layouts=[
       {"header":["No.","Billing Heads","Quantity/Days","Rate (INR)","Net Amount"],
        "x":[94,162,1035,1247,1450]},
       {"header":["Sr.","Description","Qty","Unit Rate","Amount (Rs.)"],
        "x":[94,162,1035,1247,1450]},
       {"header":["No.","Service Details","Units","Rate","Total (INR)"],
        "x":[94,162,1035,1247,1450]}
    ]
    layout=layouts[index%3]
    for txt,x in zip(layout["header"],layout["x"]):
        font=bold[20]
        if x==1450:
            bb=d.textbbox((0,0),txt,font=font)
            x=1495-(bb[2]-bb[0])
        d.text((x,276),txt,font=font,fill="#1C3C4A")
    y=340
    entries=[]
    subsections=[]
    subtotal=0
    for n,row in enumerate(items):
        if n in (0,4):
            heading="SECTION A: ITEMIZED CHARGES" if n==0 else "SECTION B: ITEMIZED CHARGES"
            box(d,(74,y,1500,y+44),fill="#F2F4F5",outline="#E3E7EA",width=1)
            d.text((92,y+9),heading,font=bold[20],fill="#314D60")
            y+=50
        name=row["description"]
        rate=row["unit_rate_paise"]
        qty=row["quantity"]
        amt=rate*qty
        subtotal+=amt
        row_y=y
        d.text((96,y+9),str(n+1).rjust(2),font=normal[22],fill="#192F43")
        d.text((168,y+9),name,font=normal[22],fill="#192F43")
        d.text((1060,y+9),str(qty),font=normal[22],fill="#192F43")
        d.text((1265,y+9),money(rate),font=normal[22],fill="#192F43")
        am=money(amt)
        bb=d.textbbox((0,0),am,font=bold[24])
        d.text((1485-(bb[2]-bb[0]),y+6),am,font=bold[24],fill="#102C42")
        d.line((75,y+52,1498,y+52),fill="#CDD5DC",width=1)
        entries.append({
            "description":name,"source_code":row["code"],
            "source_reference_id":row["source_id"],
            "source_pdf_page":row["source_pdf_page"],
            "quantity":qty,"unit_rate_paise":rate,
            "amount_paise":amt,"source_row_number":n+1,
            "expected_description_bbox":[160,row_y+5,1025,row_y+50],
            "expected_amount_bbox":[1340,row_y+3,1498,row_y+50]})
        y+=66
        if n in (3,7):
            sec=sum(z["amount_paise"] for z in entries[n-3:n+1])
            box(d,(870,y,1500,y+49),fill="#EDF2F5",outline="#E2E8EB",width=1)
            d.text((927,y+10),f"Section {'A' if n==3 else 'B'} Total",
                   font=bold[20],fill="#1E3548")
            label=money(sec)
            bb=d.textbbox((0,0),label,font=bold[24])
            d.text((1485-(bb[2]-bb[0]),y+8),label,font=bold[24],fill="#1C3747")
            subsections.append({"label":f"Section {'A' if n==3 else 'B'} Total",
                                "amount_paise":sec,"source_rows":[n-2,n-1,n,n+1]})
            y+=60
    deposit=min(subtotal//3, rng.randrange(0,70)*10000)
    discount=min((subtotal-deposit)//6,rng.randrange(1,10)*1000)
    balance=subtotal-deposit-discount
    finances=[
      ("Sub Total",subtotal),
      ("Deposit Amt (-)",deposit),
      ("Discount Amt (-)",discount),
      ("Balance Due",balance)
    ]
    y+=23
    box(d,(800,y,1500,y+245),fill="#EFF4F7",outline="#CBD4DC",width=2)
    totals=[]
    for label,p in finances:
        d.text((834,y+19),label,font=bold[22],fill="#1C3549")
        display=money(p)
        bb=d.textbbox((0,0),display,font=bold[24])
        d.text((1482-(bb[2]-bb[0]),y+17),display,font=bold[24],fill="#1C3549")
        totals.append({"label":label,"amount_paise":p,
                       "expected_bbox":[830,y+14,1498,y+60]})
        y+=54
    d.text((80,1732),"END OF SYNTHETIC DOCUMENT | DO NOT SUBMIT TO ANY INSURER",
           font=bold[20],fill="#AB3737")
    savepng(im,fn)
    return {
      "document_kind":"ORIGINAL_SYNTHETIC_INDIAN_STYLE_HOSPITAL_INVOICE",
      "fictional":True,"real_patient_data":False,"actual_policy_benefit":False,
      "independent_gold_annotation":False,
      "sensitive_patient_data":False,
      "sha256":sha(fn.read_bytes()),
      "filename":fn.name,"total_line_items":len(entries),
      "line_items":entries,"section_totals":subsections,
      "financial_fields":totals,"balance_reconciles":balance+discount+deposit==subtotal,
      "printed_amounts_invented_not_source_tariff_rates":True
    }
def main():
    if not SOURCE.exists():raise SystemExit("PUBLIC_GLOSSARY_AUDIT_REQUIRED")
    if DEST.exists():raise SystemExit("NO_OVERWRITE_GENERATED_FIXTURE_DIRECTORY")
    terms,source_sha=source_terms()
    rng=random.Random(20261201)
    DEST.mkdir(mode=0o700,parents=True)
    normal,bold=fonts()
    invoices=[]
    for i in range(1,37):
        chosen=rng.sample(terms,8)
        items=[{"description":x["label"],"code":x["code"],
                "source_id":x["source_id"],"source_pdf_page":x["pdf_page"],
                "unit_rate_paise":rng.randrange(3,100)*5000,
                "quantity":rng.randrange(1,5)} for x in chosen]
        p=DEST/f"claimsathi-fictional-public-terms-{i:03d}.png"
        invoices.append(draw_one(i,items,p,normal,bold,rng))
    manifest={
        "schema_version":"1.0",
        "status":"ORIGINAL_SYNTHETIC_DEVELOPMENT_FIXTURES_NOT_HUMAN_GOLD",
        "source_public_terminology_sha256":source_sha,
        "count":len(invoices),
        "invoice_line_items":sum(len(x["line_items"]) for x in invoices),
        "invoice_named_financial_fields":sum(len(x["financial_fields"]) for x in invoices),
        "source_label_acceptance":"GOVERNMENT_DOCUMENT_EXTRACTION_UNREVIEWED",
        "source_rate_used":False,"hosted_sie_calls":0,
        "real_patient_images_used":0,"production_accuracy_measured":False,
        "invoices":invoices
    }
    with (DEST/"synthetic-ground-truth.json").open("x",encoding="utf8") as f:
        json.dump(manifest,f,ensure_ascii=False,indent=2);f.write("\n")
    os.chmod(DEST/"synthetic-ground-truth.json",0o600)
    print("SYNTHETIC_INDIAN_BILLS_CREATED",json.dumps({
        "images":len(invoices),"lines":manifest["invoice_line_items"],
        "financial_fields":manifest["invoice_named_financial_fields"],
        "sha_verified":all(len(x["sha256"])==64 for x in invoices),
        "paid_sie_calls":0,"source_public_rate_used":False,
        "synthetic_only":True}))
if __name__=="__main__":main()
