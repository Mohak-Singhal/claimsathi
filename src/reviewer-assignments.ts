// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Local, synthetic-only reviewer assignment and offline capability-token
// submission checking. Tokens establish possession, NOT reviewer identity,
// qualifications, independence, consent, or professional sign-off.
const crypto = require("node:crypto");
const { assertUnlabeledManifest, sha } = require("./prospective-expense-benchmark");
const catalog = require("../data/expense-catalog/catalog.json");
const allowedCategories = new Set(catalog.categories.map((c) => c.id));
const roles = ["reviewer_a", "reviewer_b", "adjudication"];
const idPattern = /^[a-zA-Z0-9_-]{4,64}$/;
const tokenPattern = /^[0-9a-f]{64}$/;
function fail(reason) { throw Error(reason); }
function isObject(x) { return x !== null && typeof x === "object" && !Array.isArray(x); }
function exactKeys(obj, required, optional = []) {
  if (!isObject(obj)) return false;
  const keys = Object.keys(obj);
  return required.every((k) => Object.hasOwn(obj,k)) &&
    keys.every((k) => required.includes(k) || optional.includes(k));
}
function canonical(x) { return JSON.stringify(x); }
function rosterCheck(roster) {
  if (!exactKeys(roster, ["schema_version", "reviewers"]) ||
      roster.schema_version !== "1.0" || !Array.isArray(roster.reviewers) ||
      roster.reviewers.length < 3 || roster.reviewers.length > 100)
    fail("Roster must contain 3–100 distinct pseudonymous reviewer IDs");
  const ids = roster.reviewers;
  if (!ids.every((id) => typeof id === "string" && idPattern.test(id)) ||
      new Set(ids).size !== ids.length)
    fail("Reviewer IDs must be unique, opaque, and match the allowed ID format");
  return ids;
}
function tokenHash(token) { return sha("claimsathi-offline-review-token-v1:" + token); }
function generateAssignments(manifest, roster) {
  assertUnlabeledManifest(manifest);
  const reviewers = rosterCheck(roster);
  const hash = sha(canonical(manifest));
  const plan = {
    schema_version: "1.0", protocol: "OFFLINE_BLIND_DUAL_REVIEW_V1",
    synthetic_only: true, frozen_manifest_sha256: hash,
    categories_sha256: sha(canonical([...allowedCategories])),
    credentials_verified: false, independence_verified: false,
    assignments: [],
  };
  const packets = new Map(reviewers.map((id) => [id, {
    schema_version: "1.0", protocol: "OFFLINE_REVIEWER_SUBMISSION_TEMPLATE_V1",
    synthetic_only: true, manifest_sha256: hash, reviewer_id: id,
    reviewer_identity_verified: false, items: [],
  }]));
  const sealed = new Map(reviewers.map((id) => [id, {
    schema_version:"1.0", protocol:"OFFLINE_REVIEWER_SUBMISSION_TEMPLATE_V1",
    synthetic_only:true, manifest_sha256:hash, reviewer_id:id,
    reviewer_identity_verified:false, items:[],
  }]));
  for (const [i, item] of manifest.cases.entries()) {
    const entry = { id: item.id, roles: {} };
    for (let k=0; k<3; k++) {
      const role = roles[k];
      const reviewerId = reviewers[(i+k) % reviewers.length];
      const token = crypto.randomBytes(32).toString("hex");
      entry.roles[role] = { reviewer_id: reviewerId, token_sha256: tokenHash(token) };
      (role === "adjudication" ? sealed : packets).get(reviewerId).items.push({
        id: item.id, role, query: item.query, token,
        category: null, note: "", independently_reviewed: false,
      });
    }
    plan.assignments.push(entry);
  }
  return { plan, packets: [...packets.values()].filter((p) => p.items.length),
    sealed_adjudicator_packets: [...sealed.values()].filter((p) => p.items.length) };
}
function checkPlan(plan, manifest) {
  assertUnlabeledManifest(manifest);
  if (!exactKeys(plan, ["schema_version", "protocol", "synthetic_only",
      "frozen_manifest_sha256","categories_sha256","credentials_verified",
      "independence_verified","assignments"]) ||
      plan.schema_version !== "1.0" || plan.protocol !== "OFFLINE_BLIND_DUAL_REVIEW_V1" ||
      plan.synthetic_only !== true || plan.credentials_verified !== false ||
      plan.independence_verified !== false ||
      plan.frozen_manifest_sha256 !== sha(canonical(manifest)) ||
      plan.categories_sha256 !== sha(canonical([...allowedCategories])) ||
      !Array.isArray(plan.assignments) || plan.assignments.length !== manifest.cases.length)
    fail("Assignment plan does not match the unchanged synthetic manifest and category taxonomy");
  for (const [i,a] of plan.assignments.entries()) {
    if (!exactKeys(a,["id","roles"]) || a.id !== manifest.cases[i].id ||
        !isObject(a.roles) || Object.keys(a.roles).length !== 3)
      fail("Plan has missing, reordered or unexpected case assignment");
    const used = new Set();
    for (const role of roles) {
      const r = a.roles[role];
      if (!exactKeys(r,["reviewer_id","token_sha256"]) ||
          typeof r.reviewer_id !== "string" || !idPattern.test(r.reviewer_id) ||
          !tokenPattern.test(r.token_sha256) || used.has(r.reviewer_id))
        fail("All case roles require distinct valid reviewer assignments and token hashes");
      used.add(r.reviewer_id);
    }
  }
  return true;
}
function validateSubmissions(plan, manifest, submissions, { requireAdjudicators = true } = {}) {
  checkPlan(plan, manifest);
  if (!Array.isArray(submissions) || !submissions.length)
    fail("Reviewer submissions are missing");
  const submitted = new Map();
  for (const packet of submissions) {
    if (!exactKeys(packet,["schema_version","protocol","synthetic_only",
      "manifest_sha256","reviewer_id","reviewer_identity_verified","items"]) ||
        packet.schema_version !== "1.0" ||
        packet.protocol !== "OFFLINE_REVIEWER_SUBMISSION_TEMPLATE_V1" ||
        packet.synthetic_only !== true ||
        packet.manifest_sha256 !== plan.frozen_manifest_sha256 ||
        packet.reviewer_identity_verified !== false ||
        typeof packet.reviewer_id !== "string" || !idPattern.test(packet.reviewer_id) ||
        !Array.isArray(packet.items) || packet.items.length === 0)
      fail("Submission packet schema, declared identity or manifest reference invalid");
    for (const item of packet.items) {
      if (!exactKeys(item,["id","role","query","token","category","note","independently_reviewed"]) ||
          typeof item.id !== "string" || !roles.includes(item.role) ||
          typeof item.query !== "string" || !tokenPattern.test(item.token || "") ||
          !allowedCategories.has(item.category) ||
          typeof item.note !== "string" || item.note.trim().length < 12 ||
          item.note.length > 600 || item.independently_reviewed !== true)
        fail("Each submission needs an assigned token, valid category, explicit independent-review statement and source note");
      const index = manifest.cases.findIndex((x) => x.id === item.id);
      const expected = plan.assignments[index]?.roles[item.role];
      if (index < 0 || item.query !== manifest.cases[index].query ||
          expected?.reviewer_id !== packet.reviewer_id ||
          !crypto.timingSafeEqual(Buffer.from(tokenHash(item.token),"hex"),
            Buffer.from(expected.token_sha256 || "0".repeat(64),"hex")))
        fail("Submission reviewer, assigned role, token, case or original query mismatch");
      const key = item.id + ":" + item.role;
      if (submitted.has(key)) fail("Duplicate assignment submission");
      submitted.set(key,{...item, reviewer_id: packet.reviewer_id});
    }
  }
  const disagreements = [];
  for (const entry of plan.assignments) {
    const a = submitted.get(entry.id+":reviewer_a");
    const b = submitted.get(entry.id+":reviewer_b");
    if (!a || !b) fail("Both independent primary reviewers must submit every assigned case");
    const third = submitted.get(entry.id+":adjudication");
    if (a.category !== b.category) {
      disagreements.push(entry.id);
      if (requireAdjudicators && !third) fail("Reviewer disagreement requires the assigned third adjudicator");
    } else if (third) fail("Adjudication must not occur when the two primary reviewers agree");
  }
  for (const key of submitted.keys()) {
    const [id,role] = key.split(":");
    if (role === "adjudication" && !disagreements.includes(id))
      fail("Unrequested adjudication submission");
  }
  return { submitted, disagreements };
}
function createAdjudicationPackets(plan, manifest, submissions) {
  const { disagreements } = validateSubmissions(plan,manifest,submissions,{requireAdjudicators:false});
  const grouped = new Map();
  // Third reviewer sees only the disputed IDs and original query in their
  // pre-generated sealed packet, never either primary category.
  for (const id of disagreements) {
    const entry = plan.assignments.find((a) => a.id === id);
    grouped.set(id,entry.roles.adjudication.reviewer_id);
  }
  return { disagreements, adjudicators: Object.fromEntries(grouped),
    instructions: "Request the previously sealed third-reviewer packet for each disputed case; do not share primary labels." };
}
function assembleAnnotations(plan, manifest, submissions) {
  const { submitted } = validateSubmissions(plan,manifest,submissions);
  return {
    schema_version:"1.0",protocol:"EXTERNAL_DUAL_REVIEW_TERMINOLOGY",
    synthetic_only:true, frozen_manifest_sha256:plan.frozen_manifest_sha256,
    annotations:plan.assignments.map((a) => {
      const first=submitted.get(a.id+":reviewer_a");
      const second=submitted.get(a.id+":reviewer_b");
      const third=submitted.get(a.id+":adjudication");
      const row={ id:a.id,
        final_category: third?.category || first.category,
        reviewer_a:{reviewer_id:first.reviewer_id,category:first.category},
        reviewer_b:{reviewer_id:second.reviewer_id,category:second.category} };
      if (third) row.adjudication={reviewer_id:third.reviewer_id,category:third.category};
      return row;
    }),
  };
}
module.exports={generateAssignments,checkPlan,validateSubmissions,
  createAdjudicationPackets,assembleAnnotations,rosterCheck,tokenHash};
