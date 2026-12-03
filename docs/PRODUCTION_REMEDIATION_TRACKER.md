# Production remediation tracker — December 3, 2026

**Deployment decision: NO-GO for real patient data.** These are evidence-based acceptance gates, not an assertion that they can be signed off by an engineer or a successful CI run. The first scope is **human-reviewed bill intake, correction and export**, not automated coverage/adjudication or estimated insurer payout. See [release checklist](RELEASE_CHECKLIST.md), [commercial readiness](commercial-mvp-readiness-2026-12-03.md), and [operations gates](phase7-operations-and-gates.md).

| Priority | Workstream / accountable approver | Required proof to close the gate | Current state |
|---|---|---|---|
| P0 | Authorized representative Indian hospital invoices — data owner/privacy reviewer | Written processing rights and a predefined, stratified acquisition and blind independent double-annotation/adjudication plan; no patient data in Git | BLOCKED: independent lawful corpus absent |
| P0 | Real-bill extraction quality — independent billing/clinical evaluator | Frozen model/parser versions and untouched real-bill evaluation; all-strata original-denominator precision/recall/F1, page/field accuracy, exact paise and total reconciliation, holds, latency and confidence intervals against preapproved gates | BLOCKED: existing synthetic OCR metrics fail target; no independent real-bill acceptance |
| P0 | Privacy/security — counsel, customer data owner, external assessor | Reviewed processing ground, disclosures/consent, vendor/subprocessor and transfer permission, deletion and incident plan, independent threat model/penetration test and remediation | BLOCKED: external clearance missing |
| P0 | Production deployment — named SRE/security operator | Real identity provider and tenant-role tests, TLS/allowed egress, secrets storage, audit/logging/alerts, offsite encrypted backup and timed restore drill, incident recovery, rollback/disable evidence, capacity and availability targets | BLOCKED: synthetic single-instance engineering only; current offline backup has 128 MiB source cap |
| P1 | Policy rule and reviewer operations — qualified independent insurance expert and customer lead | Independently validated professional identity and rule/version applicability; human-review, correction/escalation and export acceptance; no automatic payable or coverage decision | BLOCKED: qualified review/customer acceptance not verified |
| P1 | Customer pilot and claims-system integration — named design partner | Signed narrow workflow, export schema/interface, explicit success/stop thresholds, operational owner, representative user sessions and privacy-reviewed pilot protocol | BLOCKED: design partner/customer integration not accepted |
| P1 | Engineering assurance — maintainers | Strict types without suppression, approved dependency versions, passing fresh CI/production-image test, dependency audit, protected main, reviewed changes and verified rollback | IN PROGRESS: incremental TypeScript hardening; not all sources are checked |

## Engineering safeguards

- Run `npm ci && npm run check && npm run lint && npm run test:portable && npm run security:verify && npm run compose:check` for source changes. CI additionally builds the Docker runtime and checks high/critical dependency advisories.
- Dependabot major TypeScript and Node declaration upgrades must be coordinated with parser and runtime versions rather than merged by failing dependency checks.
- The TypeScript migration gate ratchets the **explicit legacy suppression allowlist**: every removal increases strict source coverage and newly added suppressions fail CI. A successful `tsc` on suppressed files is not evidence of their type safety.
- Keep insurer submission, autonomous coverage decisions and payable estimation **disabled**. Hosted real-patient inference remains disabled unless explicitly authorized after vendor, privacy, model and budget review.
- Never create or imply external permissions, independent labels, reviewer credentials, customer agreements or penetration-test certificates from repo-generated files or synthetic fixtures.

## Exit criteria

The production go/no-go decision must identify the exact deployment/model artifact digests, operator, independently signed evidence for **each** P0 line, reviewed recovery instructions, pilot success and stop conditions, a disable/rollback drill, and the accountable final authorizer. Without these, the only approved boundary is synthetic/local demonstration and design-partner discovery.
