"use strict";
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { PDFDocument } = require("pdf-lib");
const { parseBillText } = require("./document-intelligence");
const run = promisify(execFile);
const sha256 = (x) => crypto.createHash("sha256").update(x).digest("hex");
async function rasterizePdfPages(pdfBytes) {
  if (!Buffer.isBuffer(pdfBytes) || pdfBytes.length > 20 * 1024 * 1024) throw Error("PDF_RASTER_INPUT_INVALID");
  const pdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const count = pdf.getPageCount();
  if (!count || count > 8) throw Error("PDF_RASTER_PAGE_LIMIT");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "claimsathi-pdf-raster-"));
  try {
    await fs.chmod(dir, 0o700);
    const filename = path.join(dir, "document.pdf");
    await fs.writeFile(filename, pdfBytes, { mode: 0o600, flag: "wx" });
    await run("pdftoppm", ["-f", "1", "-l", String(count), "-scale-to", "1600", "-png", filename, path.join(dir, "page")], {timeout:30000,maxBuffer:1024*1024});
    const files = (await fs.readdir(dir)).filter(x => /^page-\d+\.png$/.test(x)).sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));
    if (files.length !== count) throw Error("PDF_RASTER_PAGE_MISMATCH");
    const images = [];
    for (const file of files) {
      const bytes = await fs.readFile(path.join(dir,file));
      if (bytes.length > 8*1024*1024 || bytes.subarray(0,8).toString("hex") !== "89504e470d0a1a0a") throw Error("PDF_RASTER_IMAGE_INVALID");
      images.push({bytes,sha256:sha256(bytes)});
    }
    return {page_count:count,images};
  } finally { await fs.rm(dir,{recursive:true,force:true}); }
}
function choosePdfOcrReviewCandidate({pdfSha256,primary,secondary}) {
  const parse = (text) => parseBillText({id:"provisional",sha256:pdfSha256,pages:String(text||"").split(/\f/).map((t,i)=>({page_number:i+1,text:t,confidence:null}))});
  const a=parse(primary.text),b=parse(secondary.text);
  const improve=b.items.length>a.items.length && b.reconciliation.status==="RECONCILED" &&
    b.items.every(x=>x.calculated_total_paise!=null && x.discrepancy_paise==="0" && !x.duplicate);
  return {selected:improve?"raster_review":"primary",reason:improve?"more_complete_reconciled_candidate_requires_claimant_review":"raster_candidate_not_more_complete",primary_item_count:a.items.length,raster_item_count:b.items.length,review_required:true};
}
module.exports={rasterizePdfPages,choosePdfOcrReviewCandidate};
