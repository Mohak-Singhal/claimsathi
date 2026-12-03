// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { PII_LABELS, DOCUMENT_LABELS, chunkText, mergeSpans, redactText,
  classifyDocument, groundFields, needsTranslation, translationPlan,
  applyTranslation, duplicateChargeCandidates, runEnrichment } = require("../src/sie-enrichment");

test("overlapping PII spans collapse to the widest region and redact deterministically", () => {
  const text = "Patient Ramesh Kumar, phone 9876543210, Aadhaar 1234 5678 9012";
  // The hosted model returns both the labelled span and the digits alone.
  const entities = [
    { text: "Ramesh Kumar", label: "person", start: 8, end: 20 },
    { text: "9876543210", label: "phone number", start: 28, end: 38 },
    { text: "Aadhaar 1234 5678 9012", label: "aadhaar", start: 40, end: 62 },
    { text: "1234 5678 9012", label: "aadhaar", start: 48, end: 62 },
  ];
  assert.deepEqual(mergeSpans(entities).map((s) => [s.start, s.end]), [[8, 20], [28, 38], [40, 62]]);
  const result = redactText(text, entities);
  // The hosted model spans the whole labelled phrase, so the word "Aadhaar"
  // is redacted with the digits rather than left behind as a hint.
  assert.equal(result.text,
    "Patient [PERSON], phone [PHONE_NUMBER], [AADHAAR]");
  assert.deepEqual(result.counts, { person: 1, phone_number: 1, aadhaar: 1 });
  assert.equal(result.span_count, 3);
  assert.equal(result.character_count, text.length);
});

test("a long bill is scanned in windows and spans keep absolute offsets", async () => {
  const filler = ("Ward charges 2000.00\n").repeat(120);
  const tail = "Attending doctor: Ramesh Kumar, phone 9876543210\n";
  const text = filler + tail;
  const chunks = chunkText(text, 1200);
  assert.ok(chunks.length > 1, "the bill spans several model windows");
  assert.equal(chunks.at(-1).offset + chunks.at(-1).text.length, text.length);
  assert.equal(chunks.map((chunk) => chunk.text).join(""), text, "no character is lost or duplicated");

  const seen = [];
  const result = await runEnrichment({ document: { id: "d", sha256: "a".repeat(64) },
    text, declaredKind: "hospital bill",
    adapters: {
      // The name only exists in the final window, exactly as a short-context
      // model would see it after chunking.
      redactChunk: (chunk) => {
        seen.push(chunk.length);
        const at = chunk.indexOf("Ramesh Kumar");
        return { model: "pii-redact", entities: at < 0 ? [] : [{ text: "Ramesh Kumar",
          label: "person", start: at, end: at + 12 }], usage: { request_id: "x" } };
      },
    } });
  assert.equal(seen.length, chunks.length);
  const redaction = result.evidence.redaction;
  assert.equal(redaction.span_count, 1, "a name in the last window is still redacted");
  assert.equal(redaction.text.includes("Ramesh Kumar"), false);
  assert.match(redaction.text, /\[PERSON\]/);
  assert.equal(redaction.character_count, text.length);
});

test("hostile or malformed spans can never corrupt the redacted text", () => {
  const text = "Total 100.00";
  assert.equal(redactText(text, [{ text: "x", label: "person", start: 2, end: 999 }]).text, text);
  assert.equal(redactText(text, [{ text: "x", label: "person", start: 5, end: 5 }]).text, text);
  assert.equal(redactText(text, null).text, text);
  assert.equal(redactText(text, [{ text: "x", label: "person", start: -1, end: 3 }]).text, text);
});

test("a declared document kind is only ever confirmed or flagged, never overwritten", () => {
  const bill = classifyDocument({ declared: "hospital bill", classifications: [
    { label: "hospital bill", score: 0.8310 }, { label: "discharge summary", score: 0.1688 }] });
  assert.equal(bill.suggested_kind, "hospital bill");
  assert.equal(bill.declared_matches_suggestion, true);
  assert.equal(bill.requires_claimant_confirmation, false);
  assert.equal(bill.confidence, 0.831);

  const mismatch = classifyDocument({ declared: "hospital bill", classifications: [
    { label: "discharge summary", score: 0.72 }] });
  assert.equal(mismatch.declared_matches_suggestion, false);
  assert.equal(mismatch.requires_claimant_confirmation, true);
  assert.equal(mismatch.declared_kind, "hospital bill");

  const empty = classifyDocument({ classifications: [] });
  assert.equal(empty.suggested_kind, null);
  assert.equal(empty.confidence, null);
});

test("field grounding converts pixel boxes to clamped fractions and drops junk", () => {
  const result = groundFields({ width: 1000, height: 1400, objects: [
    { label: "grand total", score: 0.1087555885, bbox: [88, 347, 407, 76] },
    { label: "negative", score: 0.9, bbox: [10, 10, -5, 20] },
    { label: "zero width", score: 0.9, bbox: [10, 10, 0, 20] },
    { label: "off page", score: 0.5, bbox: [1200, 10, 100, 20] },
  ] });
  assert.equal(result.usable, true);
  assert.equal(result.boxes.length, 1, "degenerate and off-page boxes are dropped");
  const [left, top, right, bottom] = result.boxes[0].bbox_fraction;
  assert.equal(left, 0.088);
  assert.equal(top, 0.247857);
  assert.equal(right, 0.495);
  assert.ok(right <= 1 && bottom <= 1);
  assert.equal(result.boxes[0].score, 0.109);
  assert.match(result.note, /Candidate areas only/);
});

test("grounding without known dimensions draws nothing instead of guessing", () => {
  const result = groundFields({ objects: [{ label: "grand total", score: 0.2,
    bbox: [10, 10, 50, 10] }], width: null, height: null });
  assert.equal(result.usable, false);
  assert.deepEqual(result.boxes, []);
});

test("translation is requested only for non-Latin lines and keeps the original", () => {
  assert.equal(needsTranslation("वार्ड शुल्क 2,000"), true);
  assert.equal(needsTranslation("Tamil வார்டு கட்டணம்"), true);
  assert.equal(needsTranslation("Ward charges 2000"), false);
  const plan = translationPlan({ lines: ["Ward 2000", "वार्ड शुल्क 2000", "", "सीजीएसटी 360"] });
  assert.equal(plan.required, true);
  assert.equal(plan.line_count, 2);
  assert.deepEqual(plan.selected.map((line) => line.index), [1, 3]);
  assert.equal(translationPlan({ lines: ["only english"] }).required, false);
});

test("translated lines pair only when the model keeps the line count", () => {
  const plan = translationPlan({ lines: ["वार्ड 2000", "जीएसटी 360"] });
  const good = applyTranslation({ plan, translateBatch: () => "Ward 2000\nGST 360" });
  assert.equal(good.status, "TRANSLATED");
  assert.deepEqual(good.lines.map((line) => line.english), ["Ward 2000", "GST 360"]);
  assert.deepEqual(good.lines.map((line) => line.original), ["वार्ड 2000", "जीएसटी 360"]);
  assert.equal(good.original_preserved, true);

  // A merged answer must not be split by guesswork.
  const merged = applyTranslation({ plan, translateBatch: () => "Ward 2000, GST 360" });
  assert.equal(merged.status, "PARTIAL");
  assert.deepEqual(merged.lines.map((line) => line.english), [null, null]);
  assert.deepEqual(merged.lines.map((line) => line.status),
    ["TRANSLATION_LINE_ALIGNMENT_UNVERIFIED", "TRANSLATION_LINE_ALIGNMENT_UNVERIFIED"]);

  // An answer that is still non-Latin is unusable, not a translation.
  const unresolved = applyTranslation({ plan, translateBatch: () => "वार्ड 2000\nजीएसटी 360" });
  assert.equal(unresolved.translated_count, 0);

  const failed = applyTranslation({ plan, translateBatch: () => {
    const error = new Error("timeout"); error.code = "SIE_TRANSLATE_TIMEOUT"; throw error; } });
  assert.equal(failed.lines[0].status, "SIE_TRANSLATE_TIMEOUT");
});

test("duplicate charge candidates are review-only and need real similar vectors", () => {
  const rows = [{ id: "a", reported_total_paise: "200000" },
    { id: "b", reported_total_paise: "200000" },
    { id: "c", reported_total_paise: "50000" }];
  const vectors = [[1, 0], [0.99, 0.141], [0, 1]];
  const result = duplicateChargeCandidates({ rows, vectors });
  assert.equal(result.usable, true);
  assert.equal(result.pairs.length, 1);
  assert.equal(result.pairs[0].first_item_id, "a");
  assert.equal(result.pairs[0].second_item_id, "b");
  assert.equal(result.pairs[0].same_reported_total, true);
  assert.equal(result.pairs[0].review_only, true);
  assert.match(result.note, /Nothing is merged/);

  const unrelated = duplicateChargeCandidates({ rows, vectors: [[1, 0], [0, 1], [0, 1]] });
  assert.equal(unrelated.pairs.length, 1, "the two orthogonal rows are not similar");
  assert.equal(unrelated.pairs[0].first_item_id, "b");

  assert.deepEqual(duplicateChargeCandidates({ rows, vectors: [[1]] }), { pairs: [], usable: false });
});

test("enrichment degrades per capability and adopts nothing", async () => {
  const calls = [];
  const result = await runEnrichment({
    document: { id: "d1", sha256: "a".repeat(64), bill_review: { items: [
      { id: "i1", extracted: { description: "Ward bed", reported_total_paise: "200000" } },
      { id: "i2", extracted: { description: "Ward bed charge", reported_total_paise: "200000" } },
    ] } },
    text: "CITY HOSPITAL\nPatient Ramesh Kumar\nअस्पताल शुल्क 2000\nGRAND TOTAL 18000.00",
    image: { bytes: Buffer.from([1, 2, 3]), format: "png", width: 1000, height: 1400 },
    declaredKind: "hospital bill",
    adapters: {
      redactChunk: () => { throw Object.assign(new Error("down"), { code: "SIE_REDACT_TIMEOUT" }); },
      classify: async () => ({ model: "gliclass", classifications: [
        { label: "hospital bill", score: 0.9 }], usage: { request_id: "r1" } }),
      ground: async () => ({ model: "owlv2", objects: [
        { label: "grand total", score: 0.11, bbox: [88, 347, 407, 76] }] }),
      translateBatch: null,
      embed: async () => ({ model: "bge-m3", vectors: [[1, 0], [0.995, 0.1]] }),
    },
  });
  assert.equal(result.human_review_required, true);
  assert.equal(result.resolves_automatically, false);
  assert.equal(result.evidence.redaction, null, "a failed capability is absent, not invented");
  assert.ok(result.evidence.notes.some((n) => /redaction/.test(n)));
  assert.equal(result.evidence.classification.declared_matches_suggestion, true);
  assert.equal(result.evidence.grounding.boxes.length, 1);
  assert.equal(result.evidence.translation.status, "NOT_REQUESTED",
    "non-Latin text is detected but translation stays opt-in");
  assert.equal(result.evidence.duplicates.pairs.length, 1);
  assert.equal(result.evidence.duplicates.pairs[0].review_only, true);
  assert.deepEqual(Object.keys(result.evidence.models).sort(),
    ["classification", "duplicates", "grounding"]);
});

test("hosted provider exception text cannot be persisted as enrichment notes", async () => {
 const result=await runEnrichment({
  document:{id:"synthetic-error",sha256:"c".repeat(64)},text:"Fictional hospital bill",
  adapters:{
   redactChunk:async()=>{throw new Error("PRIVATE_MODEL_RESPONSE_DO_NOT_RETURN");},
   classify:async()=>{throw Object.assign(new Error("OTHER_PRIVATE_TEXT"),
      {code:"SIE_CLASSIFY_TIMEOUT"});}
  }
 });
 assert.ok(result.evidence.notes.includes("redaction: FAILED"));
 assert.ok(result.evidence.notes.includes("classification: SIE_CLASSIFY_TIMEOUT"));
 assert.doesNotMatch(JSON.stringify(result.evidence.notes),
  /PRIVATE_MODEL_RESPONSE_DO_NOT_RETURN|OTHER_PRIVATE_TEXT/);
});
test("async hosted translation is awaited before accepting aligned lines", async () => {
 const result = await runEnrichment({
  document:{id:"synthetic-async",sha256:"b".repeat(64)},
  text:"वार्ड शुल्क 2000",
  declaredKind:"hospital bill",
  adapters:{
   redactChunk: async()=>({entities:[],model:"synthetic-redact"}),
   classify: async()=>({classifications:[{label:"hospital bill",score:1}],model:"synthetic-classify"}),
   translateBatch: async(text)=>{
    assert.equal(text,"वार्ड शुल्क 2000");
    return "Ward charges 2000";
   },
   translationModel:"synthetic-translate",
  }
 });
 assert.equal(result.evidence.translation.status,"TRANSLATED");
 assert.equal(result.evidence.translation.lines[0].english,"Ward charges 2000");
 assert.equal(result.evidence.translation.lines[0].original,"वार्ड शुल्क 2000");
});
test("the enrichment vocabulary is the one the UI and server share", () => {
  assert.deepEqual([...PII_LABELS].includes("aadhaar"), true);
  assert.deepEqual([...DOCUMENT_LABELS].includes("hospital bill"), true);
  assert.equal(PII_LABELS.length, 8);
});
