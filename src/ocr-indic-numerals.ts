"use strict";
// Narrow Unicode decimal-digit normalization, NOT a general character repair.
// Original OCR values remain in raw_values and every converted source value
// is marked review-required. No O/0, l/1, or inferred currency corrections.
const SCRIPTS: ReadonlyArray<readonly [string, number]> = Object.freeze([
  ["Arabic-Indic",0x0660],["Eastern Arabic-Indic",0x06F0],
  ["Devanagari",0x0966],["Bengali",0x09E6],["Gurmukhi",0x0A66],
  ["Gujarati",0x0AE6],["Odia",0x0B66],["Tamil",0x0BE6],
  ["Telugu",0x0C66],["Kannada",0x0CE6],["Malayalam",0x0D66]
]);
function normalizeIndicDecimalDigits(raw: unknown) {
  const original = String(raw ?? "");
  let changed = false;
  const scripts = new Set<string>();
  const value = [...original].map(char => {
    const cp = char.codePointAt(0);
    if (cp === undefined) return char;
    for (const [script, start] of SCRIPTS) {
      if (cp >= start && cp < start + 10) {
        scripts.add(script); changed = true;
        return String(cp - start);
      }
    }
    return char;
  }).join("");
  return { original, value, changed, scripts: [...scripts],
    normalization_status: changed ? "INDIC_DIGITS_NORMALIZED_REVIEW_REQUIRED" :
      "NO_DIGIT_NORMALIZATION" };
}
module.exports = { normalizeIndicDecimalDigits, SCRIPTS };