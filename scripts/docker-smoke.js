"use strict";
const { spawnSync } = require("node:child_process");
const { setTimeout: sleep } = require("node:timers/promises");
const port = process.env.CLAIMSATHI_HOST_PORT || "3000";
const projectName = `claimsathi-smoke-${process.pid}`;
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  console.error("CLAIMSATHI_HOST_PORT must be a valid TCP port number");
  process.exit(1);
}
function run(args, quiet = false) {
  const r = spawnSync("docker", ["compose", "--project-name", projectName, ...args], { encoding: "utf8" });
  if (r.status !== 0) {
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    throw Error(`docker compose ${args[0]} failed`);
  }
  if (!quiet && r.stdout) process.stdout.write(r.stdout);
}
(async () => {
  let started = false;
  try {
    started = true;
    run(["up", "--build", "-d"]);
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/health`);
        if (res.ok) {
          const body = await res.json();
          if (body.mode === "local-demo") {
            const home = await fetch(`http://127.0.0.1:${port}/`);
            if (home.ok && /<title>ClaimSathi\b/i.test(await home.text())) {
              healthy = true;
              break;
            }
          }
        }
      } catch {}
      await sleep(500);
    }
    if (!healthy)
      throw Error(`ClaimSathi health endpoint and home page did not become ready on port ${port}`);
    const demoResponse = await fetch(`http://127.0.0.1:${port}/api/demo`, {
      method: "POST", headers: { "content-type": "application/json" }, body: "{}",
    });
    if (!demoResponse.ok) throw Error("Container failed to load the policy profile for a synthetic demo");
    const demo = await demoResponse.json();
    if (!demo.waiting_period_screen || demo.waiting_period_screen.policy_decision !== null)
      throw Error("Container did not preserve the initial waiting-period evidence screen and abstention");
    if (demo.financial_rule_readiness?.rules?.length !== 9 ||
        demo.financial_rule_readiness?.estimated_payable_paise !== null ||
        demo.financial_rule_readiness?.rules?.some((r) => r.rule_execution_allowed))
      throw Error("Container financial rule registry failed exact-UIN review/abstention checks");
    const bill = demo.documents.find((doc) => doc.kind === "hospital_bill");
    if (!bill?.id) throw Error("Container synthetic demo had no hospital bill source");
    const ledgerResponse = await fetch(`http://127.0.0.1:${port}/api/claims/${demo.id}/financial-ledger`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        confirmed_line_items: [{ id: "EXP-001", description: "Synthetic entire bill", amount_rupees: "48500.00", source_document_id: bill.id }],
      }),
    });
    if (!ledgerResponse.ok) throw Error("Container financial ledger endpoint failed");
    const ledger = await ledgerResponse.json();
    if (ledger.confirmed_line_item_sum_paise !== "4850000" || ledger.preliminary_estimated_payable_paise !== null)
      throw Error("Container financial ledger did not reconcile safely");
    const sourceRecord = await fetch(`http://127.0.0.1:${port}/api/claims/${demo.id}/source-evidence`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fact_key: "hospital.actual_room_daily_rate",
        value: "48500.00", source_quote: "Total: INR 48500.00",
        source_document_id: bill.id, source_sha256: bill.sha256,
        claimant_acknowledged: true,
      }),
    });
    if (!sourceRecord.ok) throw Error("Container source anchor API failed");
    const recorded = await sourceRecord.json();
    if (recorded.status !== "AWAITING_HUMAN_CROSSCHECK" ||
        recorded.review.estimated_payable_paise !== null ||
        recorded.review.qualified_insurance_signoff !== false)
      throw Error("Container source anchor unsafe status");
    const sourceReview = await fetch(`http://127.0.0.1:${port}/api/claims/${demo.id}/source-evidence-review`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fact_key: recorded.fact_key, record_id: recorded.record.record_id,
        decision: "matches_source", reviewer_role: "claimant",
        reviewer_note: "The synthetic bill includes the same text and the value.",
      }),
    });
    if (!sourceReview.ok) throw Error("Container source human crosscheck API failed");
    const checked = await sourceReview.json();
    if (checked.status !== "HUMAN_CROSSCHECK_ATTESTED_UNVERIFIED" ||
        checked.record.reviewer.credential_verified !== false ||
        checked.review.estimated_payable_paise !== null)
      throw Error("Container source review presented false qualified verification");
    const schedule = demo.documents.find((doc) => doc.kind === "policy_schedule");
    const scenarioResponse = await fetch(`http://127.0.0.1:${port}/api/claims/${demo.id}/financial-scenario`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        acknowledge_hypothetical_only: true, base_rupees: "1000.00",
        base_source: { document_id: bill.id, source_sha256: bill.sha256 },
        stages: [
          { operation: "CAP", rule_id: "HDFC-OS-FIN-ROOM-01", amount_rupees: "800.00", source: { document_id: schedule.id, source_sha256: schedule.sha256 }},
          { operation: "DEDUCTIBLE", rule_id: "HDFC-OS-FIN-AGG-DED-01", amount_rupees: "100.00", source: { document_id: schedule.id, source_sha256: schedule.sha256 }},
          { operation: "COPAY", rule_id: "HDFC-OS-FIN-COPAY-01", rate_percent: "10.00", source: { document_id: schedule.id, source_sha256: schedule.sha256 }},
        ],
      }),
    });
    if (!scenarioResponse.ok) throw Error("Container assumption-only financial scenario endpoint failed");
    const scenario = await scenarioResponse.json();
    if (scenario.illustrative_remaining_paise !== "63000" ||
        scenario.policy_order_verified !== false ||
        scenario.estimated_payable_paise !== null ||
        scenario.insurer_approved_settlement_paise !== null)
      throw Error("Container assumption-only scenario produced an unsafe calculation");
    console.log("docker smoke verification passed (policy manifest, catalog, ledger, arithmetic scenario, health and home)");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    if (started) {
      const down = spawnSync("docker", ["compose", "--project-name", projectName, "down", "--volumes"], {
        encoding: "utf8",
      });
      if (down.status !== 0) {
        process.stderr.write(down.stderr || "compose cleanup failed\n");
        process.exitCode = 1;
      }
    }
  }
})();
