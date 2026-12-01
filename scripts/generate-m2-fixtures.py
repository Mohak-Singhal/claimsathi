from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from PIL import Image, ImageDraw, ImageFont
import json, subprocess

root = Path('data/evals/m2')
(root / 'case-01-hindi-complete').mkdir(exist_ok=True)
(root / 'case-02-messy-references').mkdir(exist_ok=True)
(root / 'case-03-policy-ambiguous').mkdir(exist_ok=True)
(root / 'case-04-duplicate-settlement').mkdir(exist_ok=True)
(root / 'case-05-partial-settlement').mkdir(exist_ok=True)

def pdf(path, lines):
    c=canvas.Canvas(str(path), pagesize=A4)
    y=790
    for line in lines:
        c.drawString(48,y,line[:110]); y-=24
    c.save()

def voice(text, stem, voice='Lekha'):
    aiff=root / f'{stem}.aiff'; wav=root / f'{stem}.wav'
    subprocess.run(['/usr/bin/say','-v',voice,'-o',str(aiff),text],check=True)
    subprocess.run(['/usr/bin/afconvert','-f','WAVE','-d','LEI16@16000',str(aiff),str(wav)],check=True)
    aiff.unlink()

# Case 1: complete Hindi claim with auditable payment proof
p=root/'case-01-hindi-complete'
pdf(p/'bill.pdf',['SYNTHETIC HOSPITAL BILL','Patient: Kavya Mehta','Hospital: Nirmal City Hospital','Admission: 20 Nov 2026','Discharge: 24 Nov 2026','Invoice: NC-261124','Total: INR 48,500.00','All charges paid by claimant'])
pdf(p/'payment-proof.pdf',['SYNTHETIC PAYMENT RECEIPT','Receipt: RC-261124','Invoice: NC-261124','Paid: INR 48,500.00','Payment date: 24 Nov 2026'])
pdf(p/'discharge-summary.pdf',['SYNTHETIC DISCHARGE SUMMARY','Patient: Kavya Mehta','Hospital: Nirmal City Hospital','Discharge: 24 Nov 2026','Synthetic clinical details intentionally omitted'])
pdf(p/'policy-schedule.pdf',['SYNTHETIC POLICY SCHEDULE','Policyholder: Kavya Mehta','Policy number: SYN-POL-KM-0001','UIN: SYN-UIN-2026-001','Insurer: Example Synthetic Assurance','Coverage period: 1 Jan 2026 to 31 Dec 2026','Synthetic schedule: hospital benefit listed; member is Kavya Mehta','No copayment or deductible stated on this synthetic schedule','Synthetic policy; not a real product'])
voice('मेरा नाम काव्या मेहता है। निर्मल सिटी हॉस्पिटल का बिल अड़तालीस हज़ार पाँच सौ रुपये का है। मैंने पूरा भुगतान कर दिया है। कृपया दस्तावेज़ देखकर बताइए कि क्या कमी है।','case-01-hindi-request')

# Case 2: noisy abbreviations and photographed bill, canonical labels remain human review
p=root/'case-02-messy-references'
img=Image.new('RGB',(1200,1500),'white'); d=ImageDraw.Draw(img)
try: font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',36)
except: font=ImageFont.load_default()
lines=['SYNTHETIC ITEMIZED BILL','Aster Vale Hospital','Bill ref AVH/O/26-77','Patient: Arjun Sen','RMO VIS CHG     1,200.00','OR / PROC       8,500.00','CONS FEE        1,500.00','LAB             3,200.00','ROOM            9,600.00','MEDS            4,000.00','TOTAL          28,000.00']
y=100
for i,line in enumerate(lines):
    d.text((75,y),line,font=font,fill=(45,45,45)); y+=105
img.save(p/'bill-photo.png')
(p/'claimant-note.txt').write_text('Synthetic case. The bill uses abbreviations. Please suggest possible expense categories and flag anything uncertain. Do not decide coverage.',encoding='utf-8')

# Case 3: exact policy schedule intentionally absent; clarification required
p=root/'case-03-policy-ambiguous'
(p/'claimant-note.txt').unlink(missing_ok=True)
pdf(p/'bill.pdf',['SYNTHETIC HOSPITAL BILL','Patient: Nisha Rao','Hospital: Blue Cedar Clinic','Invoice: BC-9031','Total: INR 32,000.00','Paid in full'])
voice('मेरे पास बिल है, लेकिन पॉलिसी नंबर और इस साल की पॉलिसी का शेड्यूल नहीं मिल रहा। कंपनी ने बीमा बदल दिया हो सकता है। कृपया पहले बताइए कि कौन सी जानकारी चाहिए।','case-03-hindi-request')

# Case 4: same invoice appears in previous settlement; must hold as possible duplicate
p=root/'case-04-duplicate-settlement'
pdf(p/'current-bill.pdf',['SYNTHETIC HOSPITAL BILL','Patient: Dev Iyer','Hospital: Willow Park Hospital','Invoice: WPH-7781','Date: 10 Oct 2026','Total: INR 21,750.00','Paid in full'])
pdf(p/'previous-settlement.pdf',['SYNTHETIC SETTLEMENT STATEMENT','Claim: CL-2026-0188','Invoice: WPH-7781','Hospital: Willow Park Hospital','Settled amount: INR 21,750.00','Status: reimbursed','Settlement date: 25 Oct 2026'])

# Case 5: partial settlement with a documented amount and unresolved balance
p=root/'case-05-partial-settlement'
pdf(p/'bill.pdf',['SYNTHETIC HOSPITAL BILL','Patient: Mira Das','Hospital: Juniper Bay Hospital','Admission: 3 Nov 2026','Discharge: 6 Nov 2026','Invoice: JB-55102','Total: INR 64,000.00','Paid in full'])
pdf(p/'settlement-statement.pdf',['SYNTHETIC SETTLEMENT STATEMENT','Claim: CL-2026-0241','Invoice: JB-55102','Claim amount: INR 64,000.00','Amount reimbursed: INR 58,000.00','Balance not explained in supplied statement: INR 6,000.00'])
pdf(p/'policy-schedule.pdf',['SYNTHETIC POLICY SCHEDULE','Policyholder: Mira Das','Policy number: SYN-POL-MD-0005','UIN: SYN-UIN-2026-005','Insurer: Example Synthetic Assurance','Coverage period: 1 Jan 2026 to 31 Dec 2026','Synthetic schedule: hospital benefit listed; member is Mira Das','No copayment or deductible stated on this synthetic schedule','Synthetic policy; not a real product'])
voice('Mera bill chaunsath hazaar rupaye ka tha aur statement mein athavan hazaar reimbursed dikh raha hai. Chhe hazaar ka difference hai. Kya iske liye clarification mang sakte hain?','case-05-hinglish-request','Lekha')
(root/'case-01-hindi-request.wav').replace(root/'case-01-hindi-complete'/'claimant-request.wav')
(root/'case-03-hindi-request.wav').replace(root/'case-03-policy-ambiguous'/'claimant-request.wav')
(root/'case-05-hinglish-request.wav').replace(root/'case-05-partial-settlement'/'claimant-request.wav')

cases=[
 {'id':'case-01-hindi-complete','scenario':'Hindi voice, complete paid claim','expected':{'claimant':'Kavya Mehta','policy_number':'SYN-POL-KM-0001','uin':'SYN-UIN-2026-001','invoice':'NC-261124','admission_date':'20 Nov 2026','discharge_date':'24 Nov 2026','bill_paise':4850000,'paid_paise':4850000,'status':'ready_for_human_review','missing_documents':[],'language':'hi-IN'}},
 {'id':'case-02-messy-references','scenario':'Photographed itemized bill with ambiguous abbreviations','expected':{'invoice':'AVH/O/26-77','bill_paise':2800000,'suggestions':['medical_records_or_visit_charges','procedure_or_operation','consultation_fee','laboratory','room','medicines'],'status':'needs_human_mapping','coverage_decision':None}},
 {'id':'case-03-policy-ambiguous','scenario':'Hindi voice, missing schedule and uncertain insurer version','expected':{'invoice':'BC-9031','bill_paise':3200000,'status':'clarification_required','questions':['policy number','insurer and schedule version'],'policy_selected':None}},
 {'id':'case-04-duplicate-settlement','scenario':'Invoice already listed as reimbursed','expected':{'invoice':'WPH-7781','bill_paise':2175000,'previous_settlement_paise':2175000,'status':'duplicate_possible_hold','submission_allowed':False}},
 {'id':'case-05-partial-settlement','scenario':'Hinglish request, partial settlement audit','expected':{'invoice':'JB-55102','admission_date':'3 Nov 2026','discharge_date':'6 Nov 2026','bill_paise':6400000,'reimbursed_paise':5800000,'unexplained_balance_paise':600000,'status':'review_query_draft','wrongful_denial_assertion':False,'language':'hi-en'}},
]
(root/'manifest.json').write_text(json.dumps({'dataset':'ClaimSathi M2 synthetic evaluation','created':'2026-11-30','synthetic_only':True,'cases':cases},indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
(root/'README.md').write_text('''# M2 synthetic evaluation fixtures\n\nAll names, hospitals, invoices, amounts, dates and statements here are fabricated. `manifest.json` contains expected outcomes and must be loaded only by the evaluator after inference. Do not pass it to a model. Audio is generated locally with macOS `say` and converted to 16 kHz WAV; the other source files are reproducible with `python3 work/generate_m2_fixtures.py` (ReportLab and Pillow required). Abbreviated bill categories are suggestions requiring human confirmation. Settlement differences are exact integer paise calculations and do not establish insurer fault.\n''',encoding='utf-8')
