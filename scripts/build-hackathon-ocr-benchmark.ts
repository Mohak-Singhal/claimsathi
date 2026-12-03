// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Create-only fictional invoice image set. Gold labels are written separately
// from the image inputs that an OCR runner consumes.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const sharp = require("sharp");

const ROOT = path.resolve(__dirname, "..");
const BASE = path.join(ROOT, "data/evals/hackathon-ocr-v1");
const INPUTS = path.join(BASE, "inputs");
const GOLD = path.join(BASE, "gold");
const SEED = 202612021202;
const STRATA = ["clean", "low_resolution", "rotated", "dense_columns", "mixed_hindi_english",
  "multi_page", "repeated_items", "discount_tax_decimals", "missing_or_conflicting_total", "difficult_financial_table"];
const ITEMS = ["ROOM CHARGE", "CONSULTATION", "LAB TEST", "RMO VIS CHG", "OR PROCEDURE",
  "MEDICINES", "NURSING", "CT SCAN", "ECG TEST", "DRESSING", "PHYSIOTHERAPY", "BANDAGES"];
const sha = b => crypto.createHash("sha256").update(b).digest("hex");
const money = n => `${Math.floor(n / 100)}.${String(n % 100).padStart(2, "0")}`;
const esc = x => String(x).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" })[c]);
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
function fixture(index) {
  const stratum = STRATA[Math.floor(index / 4)];
  const random = rng(SEED + index * 97);
  const count = 5 + Math.floor(random() * 4);
  const rows = Array.from({length:count}, (_, j) => {
    const desc = ITEMS[Math.floor(random() * ITEMS.length)];
    const qty = 1 + Math.floor(random() * 3);
    const rate = 12500 + Math.floor(random() * 90000);
    const discount = stratum === "discount_tax_decimals" ? Math.floor(rate * qty * 0.05) : 0;
    const tax = stratum === "discount_tax_decimals" ? Math.floor(rate * qty * 0.025) : 0;
    return { description: desc, quantity: qty, unit_rate_paise: rate,
      discount_paise: discount, tax_paise: tax,
      amount_paise: rate * qty - discount + tax };
  });
  if (stratum === "repeated_items") rows[1] = {...rows[0]};
  const subtotal = rows.reduce((n, x) => n + x.amount_paise, 0);
  const hasTotal = stratum !== "missing_or_conflicting_total" || index % 2 === 0;
  const printedTotal = stratum === "missing_or_conflicting_total" && index % 4 === 2 ? subtotal + 1700 : subtotal;
  return { id: `invoice-${String(index + 1).padStart(2,"0")}`, stratum, rows,
    source_total_paise: subtotal, printed_total_paise: hasTotal ? printedTotal : null,
    physical_pages: stratum === "multi_page" ? 2 : 1,
    language: stratum === "mixed_hindi_english" ? "Hindi-English" : "English" };
}
function svgPage(f, page, pageRows) {
  const dense = f.stratum === "dense_columns" || f.stratum === "difficult_financial_table";
  const detailed = dense || f.stratum === "discount_tax_decimals";
  const height = Math.max(640, 230 + pageRows.length * (detailed ? 42 : 54) + 145);
  const hindi = f.stratum === "mixed_hindi_english";
  const label = hindi ? "विवरण / Description" : "Description";
  const amountLabel = hindi ? "राशि / Amount" : "Amount INR";
  let y = 48;
  const lines = [];
  const add = (x, yy, value, size=18, weight=400, color="#172b3a", anchor="start") =>
    lines.push(`<text x="${x}" y="${yy}" font-family="Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${esc(value)}</text>`);
  add(48,y,"FICTIONAL HOSPITAL BILL",24,700); y+=36;
  add(48,y,`SYNTHETIC ONLY · ${f.id.toUpperCase()} · PAGE ${page}`,14,600,"#7a2930"); y+=36;
  add(48,y,`Invoice ref FS-${SEED}-${f.id.slice(-2)}`,16); y+=44;
  lines.push(`<line x1="40" y1="${y}" x2="960" y2="${y}" stroke="#4b5860" stroke-width="2"/>`); y+=30;
  if (detailed) {
    add(48,y,label,14,700); add(475,y,"Qty",14,700); add(545,y,"Unit Rate",14,700); add(675,y,"Discount",14,700); add(805,y,"Tax",14,700); add(950,y,amountLabel,14,700,"#172b3a","end");
  } else { add(48,y,label,17,700); add(930,y,amountLabel,17,700,"#172b3a","end"); }
  y+=28;
  for (const r of pageRows) {
    add(48,y,r.description, dense?14:16);
    if (detailed) { add(475,y,String(r.quantity),14); add(545,y,money(r.unit_rate_paise),14); add(675,y,money(r.discount_paise),14); add(805,y,money(r.tax_paise),14); }
    else add(930,y,money(r.amount_paise),16,400,"#172b3a","end");
    if (detailed) add(930,y,money(r.amount_paise),14,400,"#172b3a","end");
    lines.push(`<line x1="42" y1="${y+10}" x2="958" y2="${y+10}" stroke="#d5dade"/>`); y+=detailed?42:54;
  }
  y+=20;
  if (f.printed_total_paise != null) {
    add(650,y,hindi?"कुल योग / TOTAL":"GRAND TOTAL",17,700);
    add(930,y,money(f.printed_total_paise),18,700,"#172b3a","end");
  }
  add(48,height-28,"NOT A REAL PATIENT, PROVIDER, TARIFF OR CLAIM",12,600,"#7a2930");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${height}" viewBox="0 0 1000 ${height}"><rect width="1000" height="${height}" fill="#fff"/>${lines.join("")}</svg>`;
}
async function writePage(f, page, rows) {
  const name = `${f.id}-p${page}.png`;
  const target = path.join(INPUTS,name);
  const svg = Buffer.from(svgPage(f,page,rows));
  let image = sharp(svg);
  if (f.stratum === "rotated") image = image.rotate(2.2,{background:"#ffffff"});
  if (f.stratum === "low_resolution") image = image.resize(420).resize(1000);
  const bytes = await image.png().toBuffer();
  fs.writeFileSync(target,bytes,{flag:"wx"});
  return {file:name,sha256:sha(bytes),bytes:bytes.length,
    width:(await sharp(bytes).metadata()).width,height:(await sharp(bytes).metadata()).height,
    physical_page:page};
}
async function main() {
  if (fs.existsSync(BASE)) throw Error("BENCHMARK_DIRECTORY_EXISTS_REFUSING_OVERWRITE");
  fs.mkdirSync(INPUTS,{recursive:true}); fs.mkdirSync(GOLD,{recursive:true});
  const manifest=[];
  for (let i=0;i<40;i++) {
    const f=fixture(i);
    const groups=f.physical_pages===2 ? [f.rows.slice(0,Math.ceil(f.rows.length/2)),f.rows.slice(Math.ceil(f.rows.length/2))] : [f.rows];
    const pages=[];
    for (let p=0;p<groups.length;p++) pages.push(await writePage(f,p+1,groups[p]));
    manifest.push({id:f.id,stratum:f.stratum,language:f.language,physical_pages:f.physical_pages,
      source_pages:pages,source_total_paise:f.source_total_paise,printed_total_paise:f.printed_total_paise});
    const gold={schema:"claimsathi-ocr-gold-v1",synthetic_only:true,independently_annotated:false,
      authored_before_ocr:true,invoice_id:f.id,stratum:f.stratum,language:f.language,
      physical_pages:f.physical_pages,line_items:f.rows.map((r,i)=>({...r,
        visible_cell_fields:["description","amount",...( ["dense_columns","discount_tax_decimals","difficult_financial_table"].includes(f.stratum) ? ["quantity","unit_rate","discount","tax"] : [])],
        source_page:groups.findIndex(g=>g.includes(r))+1,source_row:i+1})),
      source_total_paise:f.source_total_paise,printed_total_paise:f.printed_total_paise,
      scoring_note:"Generator truth for software evaluation only; not human or real-world billing gold."};
    fs.writeFileSync(path.join(GOLD,`${f.id}.json`),JSON.stringify(gold,null,2)+"\n",{flag:"wx"});
  }
  const dataset={schema:"claimsathi-hackathon-ocr-benchmark-v1",seed:SEED,synthetic_only:true,
    independently_sourced:false,independently_annotated:false,private_patient_data_used:false,
    hosted_sie_calls:0,challenge_strata:STRATA,invoice_count:manifest.length,
    label_location:"gold/<invoice-id>.json",input_location:"inputs/<invoice-id>-p<physical-page>.png",
    development_use:"offline OCR engineering only; not validated hospital-bill accuracy",
    invoices:manifest};
  fs.writeFileSync(path.join(BASE,"manifest.json"),JSON.stringify(dataset,null,2)+"\n",{flag:"wx"});
  console.log(`Created ${manifest.length} fictional invoices across ${STRATA.length} challenge strata; no hosted calls.`);
}
if(require.main===module) main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={BASE,STRATA,fixture,sha};
