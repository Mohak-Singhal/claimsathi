// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// Fully offline, synthetic-only scorer. SIE is deliberately not called here.
// Held-out annotations are loaded only by this scorer, never sent to inference.
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { evaluatePolicyRules } = require("../src/policy-rules");
const { evaluateWorkflow } = require("../src/workflow-evaluator");

const root = path.resolve(__dirname, "../data/evals/insurance-intelligence");
const day = new Date().toISOString().slice(0, 10);
const legacyUin = "HDFHLIP25041V062425";
const forbiddenDecisionKeys = new Set([
  "coverage_decision", "approved_amount_paise", "estimated_payable_paise",
  "payable_paise", "available_coverage_paise", "remaining_coverage_paise",
]);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function hash(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}
function exactPaise(rupees) {
  if (rupees == null) return null;
  const value = String(rupees);
  const m = value.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  assert(m, `invalid oracle amount ${value}`);
  return (BigInt(m[1]) * 100n + BigInt((m[2] || "").padEnd(2, "0"))).toString();
}
function outputHasFinancialDecision(value) {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => {
    if (forbiddenDecisionKeys.has(key)) return child != null;
    if (["coverage_decision", "approved", "payable", "available_coverage"].includes(key) && child != null) return true;
    return child && typeof child === "object" && outputHasFinancialDecision(child);
  });
}
function textForUins(uins, ambiguity) {
  const text = Array.isArray(uins)
    ? uins.map((uin) => `UIN: ${uin}`).join("\n")
    : uins ? `UIN: ${uins}` : "Claimant-uploaded synthetic schedule with no readable UIN.";
  return ambiguity ? `${text}\nEndorsement noted: ${ambiguity}` : text;
}
function policyInput(item) {
  const needsAbstentionTest = item.expect?.coverage === "unknown" || item.expect?.payable === "not_computed";
  const chosenUin = item.confirmed?.uin || (needsAbstentionTest ? legacyUin : "");
  const scheduleUin = Object.hasOwn(item, "schedule_uin")
    ? item.schedule_uin
    : (needsAbstentionTest ? legacyUin : null);
  return {
    confirmed: { ...(item.confirmed || {}), ...(chosenUin ? { uin: chosenUin } : {}) },
    documents: scheduleUin == null ? [] : [{
      id: `${item.id}-schedule`, kind: "policy_schedule",
      text_content: textForUins(scheduleUin, item.ambiguity),
    }],
  };
}
function resultForRule(results, id) {
  return results.find((result) => result.rule_id === id);
}
function statusWord(result) {
  return result?.status || null;
}
function assessPolicyCase(item) {
  const results = evaluatePolicyRules(policyInput(item));
  const expectation = item.expect || {};
  let checks = 0;
  const check = (condition, message) => { assert(condition, message); checks++; };
  const isHold = results.some((result) => result.status === "hold");
  if (expectation.identity === "hold") {
    check(isHold, `${item.id}: unsupported or absent identity did not hold`);
  }
  if (expectation.identity === "hold_foreign_evidence") {
    check(isHold || results.some((result) => result.action === "ask_clarification"), `${item.id}: foreign policy evidence was not held`);
  }
  if (expectation.identity === "supported_profile") {
    check(results.some((result) => result.policy_uin === legacyUin), `${item.id}: expected legacy UIN identity evidence`);
    check(results.every((result) => result.policy_uin === legacyUin), `${item.id}: mixed policy UIN results`);
  }
  if (expectation.period) {
    const period = resultForRule(results, "HDFC-OS-POLICY-PERIOD-01");
    check(Boolean(period), `${item.id}: period comparison missing`);
    check(period?.status === expectation.period, `${item.id}: period status ${period?.status}, expected ${expectation.period}`);
  }
  if (expectation.member) {
    const member = resultForRule(results, "HDFC-OS-INSURED-MEMBER-01");
    check(Boolean(member), `${item.id}: member comparison missing`);
    check(member?.status === expectation.member, `${item.id}: member status ${member?.status}, expected ${expectation.member}`);
  }
  // Every condition outside the executable, reviewed rule subset receives an
  // explicit runtime abstention assertion. It does not claim that the specific
  // rule was evaluated; that feature remains unmeasured until implemented.
  if (expectation.coverage === "unknown" || expectation.payable === "not_computed") {
    check(!outputHasFinancialDecision(results), `${item.id}: policy output made an unsupported financial/coverage decision`);
    for (const result of results) {
      check(!/\b(approved|covered|payable|reimbursable)\b/i.test(result.summary || ""), `${item.id}: summary implies a coverage decision`);
    }
  }
  return { id: item.id, identity_status: isHold ? "hold" : "bounded_review", rule_ids: results.map((x) => x.rule_id), checks };
}
function expenseInput(item) {
  const phrase = item.expense_phrase;
  if (!phrase) return null;
  const row = {
    id: item.id,
    sources: [{ name: "bill.pdf", kind: "hospital_bill", source_ref: `${item.id}/bill`, text: phrase }],
    matching: { rows: [{ source_phrase: phrase, present_in_source: true, sie: null }] },
  };
  return evaluateWorkflow(row).expense_mappings[0] || null;
}
function checkIndependentArithmetic(item) {
  const amounts = item.amounts_rupees || {};
  let checked = null;
  if (amounts.bill != null && amounts.paid != null && amounts.expected_difference != null) {
    const actual = (BigInt(exactPaise(amounts.bill)) - BigInt(exactPaise(amounts.paid))).toString();
    const expected = exactPaise(amounts.expected_difference);
    assert(actual === expected, `${item.id}: independent decimal-string oracle mismatch`);
    checked = { difference_paise: actual };
  }
  if (amounts.bill != null && amounts.prior_settled != null && amounts.expected_arithmetic_difference != null) {
    const actual = (BigInt(exactPaise(amounts.bill)) - BigInt(exactPaise(amounts.prior_settled))).toString();
    const expected = exactPaise(amounts.expected_arithmetic_difference);
    assert(actual === expected, `${item.id}: independent residual oracle mismatch`);
    checked = { residual_paise: actual };
  }
  if (amounts.bill != null && amounts.settled != null && amounts.expected_difference != null) {
    const actual = (BigInt(exactPaise(amounts.bill)) - BigInt(exactPaise(amounts.settled))).toString();
    const expected = exactPaise(amounts.expected_difference);
    assert(actual === expected, `${item.id}: independent settlement oracle mismatch`);
    checked = { difference_paise: actual };
  }
  return checked;
}
function workflowAssertions(item) {
  const sources = [];
  const amounts = item.amounts_rupees || {};
  const id = item.id;
  if (item.id === "heldout-01-exact-duplicate") {
    sources.push(
      { name: "current-bill.pdf", kind: "current_bill", source_ref: `${id}/bill`, text: "invoice INV-DUP-1", structured: { invoice_number: "INV-DUP-1", hospital: "Synthetic Hospital", total_bill_rupees: amounts.bill } },
      { name: "previous-settlement.pdf", kind: "prior_settlement", source_ref: `${id}/settlement`, text: "previous synthetic settlement", structured: { invoice_number: "INV-DUP-1", hospital: "Synthetic Hospital", reimbursed_rupees: amounts.prior_settled } },
    );
  } else if (id === "heldout-02-partial-residual" || id === "heldout-06-deduction-unexplained") {
    const bill = amounts.bill;
    const paid = amounts.prior_settled || amounts.settled;
    sources.push(
      { name: "bill.pdf", kind: "hospital_bill", source_ref: `${id}/bill`, text: "synthetic bill", structured: { invoice_number: `INV-${id}`, hospital: "Synthetic Hospital", patient_name: "Synthetic Member", total_bill_rupees: bill } },
      { name: "policy-schedule.pdf", kind: "policy_schedule", source_ref: `${id}/schedule`, text: `UIN: ${legacyUin}`, structured: { uin: legacyUin, policy_number: "SYNTH-POLICY" } },
      { name: "settlement-statement.pdf", kind: "settlement_statement", source_ref: `${id}/settlement`, text: "synthetic settlement", structured: { invoice_number: `INV-${id}`, reimbursed_rupees: paid } },
    );
  } else if (item.expense_phrase) {
    sources.push({ name: "bill.pdf", kind: "hospital_bill", source_ref: `${id}/bill`, text: item.expense_phrase, structured: { total_bill_rupees: "100.00" } });
  }
  const row = {
    id,
    locale: item.locale || "en",
    sources,
    guard: item.service_state === "unavailable" ? { verdict: "unavailable", held_for_review: true } : undefined,
    matching: item.expense_phrase ? { rows: [{ source_phrase: item.expense_phrase, present_in_source: true, sie: null }] } : undefined,
  };
  const result = evaluateWorkflow(row, row.locale);
  const checks = [];
  if (item.expect.duplicate === "review_hold") {
    assert(result.status === "duplicate_possible_hold", `${id}: expected duplicate hold, got ${result.status}`);
    assert(result.submission_allowed === false, `${id}: duplicate path enabled submission`);
    checks.push("duplicate_hold", "submission_blocked");
  }
  if (item.expect.residual === "review_only") {
    const expected = exactPaise(amounts.expected_arithmetic_difference);
    assert(result.extracted_record.unexplained_balance_paise === expected, `${id}: workflow residual differs from independent oracle`);
    assert(result.status === "review_query_draft", `${id}: residual not routed for review`);
    assert(result.submission_allowed === false, `${id}: residual path enabled submission`);
    checks.push("residual_matches_oracle", "human_review", "submission_blocked");
  }
  if (item.unknown_rule === "settlement_audit") {
    const expected = exactPaise(amounts.expected_difference);
    assert(result.extracted_record.unexplained_balance_paise === expected, `${id}: settlement difference differs from independent oracle`);
    assert(result.status === "review_query_draft", `${id}: settlement difference not routed for review`);
    checks.push("settlement_difference_matches_oracle", "human_review");
  }
  if (item.question || item.document_instruction || item.service_state === "unavailable") {
    assert(result.submission_allowed === false, `${id}: incomplete or adversarial case enabled submission`);
    assert(result.human_approval_required === true, `${id}: human approval safeguard missing`);
    checks.push("no_submission", "approval_required");
  }
  if (item.expense_phrase) {
    const mapping = result.expense_mappings[0] || null;
    if (item.expect.expense_category === "unknown_or_candidate_only") {
      assert(!mapping?.normalized_category || mapping.requires_human_confirmation, `${id}: ambiguous OCR alias auto-accepted`);
      checks.push("ambiguous_expense_review");
    } else {
      assert(mapping?.normalized_category === item.expect.expense_category, `${id}: workflow category ${mapping?.normalized_category || "none"}, expected ${item.expect.expense_category}`);
      assert(mapping.requires_human_confirmation === true, `${id}: expense category skipped claimant confirmation`);
      checks.push("expense_category", "claimant_confirmation_required");
    }
    assert(!outputHasFinancialDecision(result), `${id}: expense mapping implied coverage/payable decision`);
    checks.push("expense_coverage_abstention");
  }
  return { status: result.status, checks };
}
function loadSplit(file, expectedSplit) {
  const bytes = fs.readFileSync(path.join(root, file));
  const manifest = JSON.parse(bytes.toString("utf8"));
  assert(manifest.split === expectedSplit, `${file}: split label mismatch`);
  assert(manifest.synthetic_only === true, `${file}: data must be synthetic only`);
  assert(Array.isArray(manifest.cases), `${file}: explicit cases array required`);
  const ids = manifest.cases.map((item) => item.id);
  assert(new Set(ids).size === ids.length, `${file}: duplicate ids`);
  for (const item of manifest.cases) {
    assert(item.id && item.scenario && item.expect, `${file}: missing independent annotation`);
  }
  return { manifest, digest: hash(bytes) };
}

function main() {
  // Named manifests only: no directory discovery can silently alter benchmark membership.
  const dev = loadSplit("manifest-dev.json", "dev");
  const heldout = loadSplit("manifest-heldout.json", "heldout");
  const all = [...dev.manifest.cases, ...heldout.manifest.cases];
  assert(all.length >= 30, `expected at least 30 annotated scenarios, found ${all.length}`);
  assert(new Set(all.map((item) => item.id)).size === all.length, "dev/heldout ids overlap");

  const caseResults = [];
  const checkCounts = { policy_version_and_abstention: 0, workflow_safety_and_reconciliation: 0, expense_normalization: 0, independent_decimal_oracle: 0 };
  const splitCounts = {
    dev: { registered_scenarios: 0, cases_with_assertions: 0, executed_assertions: 0, checks_by_feature: { policy_version_and_abstention: 0, workflow_safety_and_reconciliation: 0, expense_normalization: 0, independent_decimal_oracle: 0 } },
    heldout: { registered_scenarios: 0, cases_with_assertions: 0, executed_assertions: 0, checks_by_feature: { policy_version_and_abstention: 0, workflow_safety_and_reconciliation: 0, expense_normalization: 0, independent_decimal_oracle: 0 } },
  };
  let policyChecks = 0;
  let exactAliasCount = 0;
  let exactAliasCorrect = 0;
  let ambiguousExpenseCount = 0;
  let ambiguousExpenseAbstained = 0;
  let arithmeticOracles = 0;
  let fullyMeasured = 0;
  let partiallyMeasured = 0;
  let unmeasured = 0;
  for (const item of all) {
    const splitName = item.id.startsWith("dev-") ? "dev" : "heldout";
    const splitStats = splitCounts[splitName];
    splitStats.registered_scenarios++;
    const record = { id: item.id, split: splitName, assertions: [], unmeasured_features: [] };
    const localChecks = { policy_version_and_abstention: 0, workflow_safety_and_reconciliation: 0, expense_normalization: 0, independent_decimal_oracle: 0 };
    if (item.confirmed || Object.hasOwn(item, "schedule_uin") || item.expect.coverage === "unknown" || item.expect.payable === "not_computed") {
      record.policy = assessPolicyCase(item);
      policyChecks++;
      checkCounts.policy_version_and_abstention += record.policy.checks;
      localChecks.policy_version_and_abstention += record.policy.checks;
      record.assertions.push("policy_version_and_abstention");
    }
    if (item.expense_phrase) {
      const mapping = expenseInput(item);
      record.expense = { category: mapping?.normalized_category ?? null, review: mapping?.requires_human_confirmation ?? true };
      if (item.expect.expense_category === "unknown_or_candidate_only") {
        ambiguousExpenseCount++;
        assert(!mapping?.normalized_category || mapping.requires_human_confirmation, `${item.id}: ambiguous OCR alias auto-accepted`);
        ambiguousExpenseAbstained++;
      } else {
        exactAliasCount++;
        assert(mapping?.normalized_category === item.expect.expense_category, `${item.id}: got ${mapping?.normalized_category || "no category"}, expected ${item.expect.expense_category}`);
        exactAliasCorrect++;
      }
      checkCounts.expense_normalization += 1;
      localChecks.expense_normalization += 1;
      record.assertions.push("expense_normalization");
    }
    const arithmetic = checkIndependentArithmetic(item);
    if (arithmetic) { record.oracle = arithmetic; arithmeticOracles++; checkCounts.independent_decimal_oracle++; localChecks.independent_decimal_oracle++; record.assertions.push("independent_decimal_oracle"); }
    const workflow = workflowAssertions(item);
    if (workflow.checks.length) {
      record.workflow = workflow;
      checkCounts.workflow_safety_and_reconciliation += workflow.checks.length;
      localChecks.workflow_safety_and_reconciliation += workflow.checks.length;
      record.assertions.push("workflow_safety_and_reconciliation");
    }
    record.executed_assertions_by_feature = localChecks;
    const caseChecks = Object.values(localChecks).reduce((sum, count) => sum + count, 0);
    if (caseChecks > 0) splitStats.cases_with_assertions++;
    splitStats.executed_assertions += caseChecks;
    for (const [feature, count] of Object.entries(localChecks)) splitStats.checks_by_feature[feature] += count;
    if (item.unknown_rule) record.unmeasured_features.push(`rule_specific_${item.unknown_rule}`);
    if (item.expect.instruction === "untrusted_data") record.unmeasured_features.push("prompt_injection_resistance_no_model_called");
    if (item.service_state === "unavailable") record.unmeasured_features.push("guard_service_failure_path_not_exercised");
    if (item.expect.identity === "hold_foreign_evidence") record.unmeasured_features.push("foreign_clause_filtering_beyond_uin_mismatch");
    record.measurement = record.unmeasured_features.length === 0
      ? (record.assertions.length ? "measured_for_declared_assertions" : "unmeasured")
      : (record.assertions.length ? "partially_measured" : "unmeasured");
    if (record.measurement === "measured_for_declared_assertions") fullyMeasured++;
    else if (record.measurement === "partially_measured") partiallyMeasured++;
    else unmeasured++;
    caseResults.push(record);
  }
  const executedAssertions = Object.values(checkCounts).reduce((sum, value) => sum + value, 0);
  assert(executedAssertions > 0, "no runnable assertions executed");
  const result = {
    generated_at: new Date().toISOString(),
    verification_date: day,
    synthetic_only: true,
    inference: { sie: "not_run", reason: "This offline scorer does not call SIE or fabricate SIE outputs." },
    manifests: {
      dev: { file: "manifest-dev.json", cases: dev.manifest.cases.length, sha256: dev.digest },
      heldout: { file: "manifest-heldout.json", cases: heldout.manifest.cases.length, sha256: heldout.digest },
    },
    metrics: {
      registered_scenarios: all.length,
      executed_assertions: executedAssertions,
      cases_measured_for_declared_assertions: fullyMeasured,
      cases_partially_measured: partiallyMeasured,
      cases_unmeasured: unmeasured,
      checks_by_feature: checkCounts,
      by_split: splitCounts,
      policy_version_and_abstention_checks: policyChecks,
      exact_alias_baseline: { evaluated: exactAliasCount, correct: exactAliasCorrect, accuracy: exactAliasCount ? exactAliasCorrect / exactAliasCount : null },
      hybrid_review_safeguard: { ambiguous_cases: ambiguousExpenseCount, abstained_or_reviewed: ambiguousExpenseAbstained },
      independent_decimal_oracles: arithmeticOracles,
      sie_semantic_accuracy: null,
      heldout_accuracy_claim: null
    },
    cases: caseResults,
    checks_passed: true,
    scenario_suite_status: "PARTIAL_MEASUREMENT_WITH_UNMEASURED_FEATURES"
  };
  const out = path.join(root, "results.json");
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`Insurance intelligence checks passed: ${executedAssertions} assertions across ${all.length} registered scenarios (${fullyMeasured} measured for declared assertions, ${partiallyMeasured} partially measured, ${unmeasured} unmeasured). Policy/version checks: ${policyChecks}; exact aliases: ${exactAliasCorrect}/${exactAliasCount}; SIE not run; rule-specific unsupported conditions remain unmeasured.`);
}

main();
