"use strict";

// The five-case hackathon runner used to hard-code "PARTIAL" on both branches of
// its status ternary, so a perfect run could never be labelled PASS. The rule is
// derived here, once, from the evidence the run actually produced:
//   BLOCKED  the run could not finish (provider down, timeout, missing fixture)
//   FAIL     at least one case check is false
//   PARTIAL  checks pass but a coverage requirement (formats, languages, JSON) is unmet
//   PASS     five cases, every check true, every requirement met
function evaluateRunStatus({ blocker = null, caseCount = 0, checks = [],
  requirements = {} } = {}) {
  if (blocker) return "BLOCKED";
  const values = Object.values(requirements);
  const requirementsMet = values.length > 0 && values.every((value) =>
    typeof value === "number" ? value >= 1 : value === true);
  const allChecks = Array.isArray(checks) && checks.length > 0 &&
    checks.every((value) => value === true);
  if (requirementsMet && caseCount === 5 && allChecks) return "PASS";
  if (Array.isArray(checks) && checks.some((value) => value === false)) return "FAIL";
  return "PARTIAL";
}

module.exports = { evaluateRunStatus };
