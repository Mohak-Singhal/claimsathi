// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

const crypto = require("node:crypto");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");

const PROFILE = Object.freeze({
  id: "hdfc-ergo-my-optima-secure-legacy",
  insurer: "HDFC ERGO General Insurance Company Limited",
  product: "my: Optima Secure",
  uin: "HDFHLIP25041V062425",
  formVersion: "CF/Ver - 1 FEB 2021",
  sourceUrl:
    "https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/claim-forms/myoptima-secure---cf-58675432702.pdf",
  sourceSha256:
    "59ea31d360652b468c0a06cfdc86902c64398cf0c58aad7828c6625cbba13cef",
  pageCount: 11,
});

const SCALE = 72 / 110;
const INK = rgb(0.07, 0.1, 0.14);
const DRAFT_RED = rgb(0.72, 0.08, 0.12);

function asText(value, max = 100) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function dateParts(value) {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`);
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== `${year}-${month}-${day}`
  )
    return null;
  return `${day}${month}${year}`;
}

function drawField(page, font, value, { key, x, top, width, fontSize = 7.2 }) {
  const text = asText(value);
  if (!text) return null;
  const maxWidth = width * SCALE;
  try {
    font.widthOfTextAtSize(text, 1);
  } catch {
    return { key, skipped_reason: "The insurer form requires English block letters." };
  }
  const size = Math.min(fontSize, maxWidth / font.widthOfTextAtSize(text, 1));
  if (size < 4.8) throw new Error("A confirmed form value does not fit its field.");
  const y = page.getHeight() - (top + 10.5) * SCALE;
  page.drawText(text, {
    x: x * SCALE,
    y,
    size,
    font,
    color: INK,
    maxWidth,
  });
  return { key, x, top, width, value: text };
}

function extractPolicyUins(schedule) {
  const text = [schedule?.text_content, schedule?.extraction?.text]
    .filter(Boolean)
    .join("\n");
  return [...new Set(text.match(/\b[A-Z]{4,}\d{5}V\d{6}\b/gi) || [])];
}

function formatMoney(value) {
  const text = asText(value, 24);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) return "";
  const [whole, fraction = ""] = text.split(".");
  return `${whole}.${(fraction + "00").slice(0, 2)}`;
}

async function prepareInsurerClaimForm(claim, sourceBytes, profile = PROFILE) {
  if (!claim?.approved_at || !["USER_APPROVED", "PACKAGE_EXPORTED"].includes(claim.status)) {
    throw Object.assign(new Error("Approve the review-ready claim package before exporting its insurer form."), { code: "APPROVAL_REQUIRED" });
  }
  if (asText(claim.confirmed?.uin, 40).toUpperCase() !== profile.uin) {
    throw Object.assign(new Error("No verified HDFC ERGO claim form is available for this policy UIN."), { code: "FORM_VERSION_MISMATCH" });
  }
  const schedule = (claim.documents || []).find((doc) => doc.kind === "policy_schedule");
  if (!schedule) {
    throw Object.assign(new Error("Attach the policy schedule and confirm its UIN before exporting this form."), { code: "POLICY_SCHEDULE_REQUIRED" });
  }
  const sourceUins = extractPolicyUins(schedule);
  if (sourceUins.length !== 1 || sourceUins[0].toUpperCase() !== profile.uin) {
    throw Object.assign(new Error("The uploaded schedule shows a different UIN. This form version was not used."), { code: "POLICY_SCHEDULE_UIN_CONFLICT" });
  }

  const submittedForm = (claim.documents || []).find((doc) => doc.kind === "claim_form");
  if (!submittedForm) {
    throw Object.assign(new Error("Download the matching insurer form from its official source and attach it before approving the package."), { code: "FORM_SOURCE_REQUIRED" });
  }
  if (submittedForm.mime_type !== "application/pdf" || !Buffer.isBuffer(sourceBytes)) {
    throw Object.assign(new Error("Attach the official claim form as a PDF before exporting."), { code: "FORM_SOURCE_INVALID" });
  }
  const actualHash = crypto.createHash("sha256").update(sourceBytes).digest("hex");
  if (submittedForm.sha256 !== actualHash || actualHash !== profile.sourceSha256) {
    throw Object.assign(new Error("The uploaded form does not match the source-verified policy form version."), { code: "FORM_SOURCE_HASH_MISMATCH" });
  }

  const pdf = await PDFDocument.load(sourceBytes);
  const pages = pdf.getPages();
  if (pages.length !== profile.pageCount) throw new Error("The verified insurer form has an unexpected page count.");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const values = claim.confirmed || {};
  const billNumber = asText(values.bill_number, 32);
  const billDate = dateParts(values.bill_issue_date);
  const billTotal = formatMoney(values.total_bill_rupees);
  const fields = [];

  // Page 1 is Part A, completed by the insured. Coordinates are in the
  // official A4 form's 110-dpi reference render; only confirmed fields map.
  const partA = pages[0];
  fields.push(drawField(partA, bold, "CLAIMSATHI DRAFT - REVIEW BEFORE SIGNING", {
    key: "draft_notice", x: 44, top: 1140, width: 820, fontSize: 8,
  }));
  fields.push(drawField(partA, font, values.policy_number, {
    key: "policy_number", x: 108, top: 240, width: 188,
  }));
  fields.push(drawField(partA, font, values.patient_name, {
    key: "patient_name", x: 156, top: 573, width: 700, fontSize: 7.5,
  }));
  fields.push(drawField(partA, font, values.hospital, {
    key: "hospital", x: 219, top: 780, width: 642,
  }));
  fields.push(drawField(partA, font, dateParts(values.admission_date), {
    key: "admission_date", x: 579, top: 849, width: 130,
  }));
  fields.push(drawField(partA, font, dateParts(values.discharge_date), {
    key: "discharge_date", x: 148, top: 865, width: 132,
  }));

  // Page 2 is Part A's bill index. Dates and invoice IDs are included only
  // when claimant-confirmed; the hospital certification and signature stay blank.
  const billRowTop = 553;
  fields.push(drawField(pages[1], font, "1", {
    key: "bill_row_number", x: 44, top: billRowTop, width: 34, fontSize: 7,
  }));
  fields.push(drawField(pages[1], font, billNumber, {
    key: "bill_number", x: 82, top: billRowTop, width: 69, fontSize: 6.8,
  }));
  fields.push(drawField(pages[1], font, billDate, {
    key: "bill_issue_date", x: 156, top: billRowTop, width: 110, fontSize: 6.8,
  }));
  fields.push(drawField(pages[1], font, values.hospital, {
    key: "bill_issuer", x: 272, top: billRowTop, width: 121, fontSize: 6.8,
  }));
  fields.push(drawField(pages[1], font, "Hospital bill", {
    key: "bill_purpose", x: 399, top: billRowTop, width: 250, fontSize: 6.8,
  }));
  fields.push(drawField(pages[1], font, billTotal, {
    key: "bill_amount", x: 658, top: billRowTop, width: 205, fontSize: 7,
  }));

  const output = Buffer.from(await pdf.save());
  const writtenFields = fields.filter((field) => field && !field.skipped_reason);
  const unfilledFields = fields
    .filter((field) => field?.skipped_reason)
    .map(({ key, skipped_reason }) => ({ key, skipped_reason }));
  return {
    bytes: output,
    profile,
    fields: writtenFields,
    unfilled_fields: unfilledFields,
    source_document_ids: [schedule.id, submittedForm.id, ...(claim.documents || []).filter((doc) => doc.kind === "hospital_bill").map((doc) => doc.id)],
  };
}

module.exports = { PROFILE, prepareInsurerClaimForm, dateParts };
