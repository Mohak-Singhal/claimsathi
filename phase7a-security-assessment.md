# Phase 7A Security and Privacy Assessment

**Status: PARTIAL; production and real-user use remain blocked.** Reviewed 2026-11-30. This is an engineering assessment, not legal advice, a penetration test, privacy impact assessment, or compliance sign-off.

## Implemented

- AUTH_MODE=oidc fails closed without external 32-byte storage and audit keys, direct HTTPS certificate/private key, protected client-secret file, issuer/client configuration, explicit role/tenant claims, role allowlist, HTTPS public origin, reviewed retention policy ID/duration, and reviewed consent-copy version. Key/secret/TLS files are protected non-symlink files with restrictive permissions. No secret is checked in.
- oidc-auth.js uses maintained openid-client 6.9.1 Authorization Code + PKCE (S256), state/nonce validation, opaque server-side sessions, secure HttpOnly SameSite=Lax __Host- cookies, CSRF token plus exact Origin checking, allowlisted role mapping, bounded sessions, and logout invalidation. The browser redirects to OIDC login, bootstraps CSRF, adds it to JSON and upload requests, and exposes logout.
- API authorization checks role, tenant and ownership. Assigned reviewers can submit only the evidence-review correction action; they cannot upload or process. The synthetic /api/demo route is disabled in OIDC mode. OIDC routes also provide owner-only purpose-consent, export and deletion.
- The local mock issuer (test-oidc-auth.js) exercises discovery, PKCE, state/nonce, signed ID token, secure opaque session, CSRF and ownership. Test credentials and signing keys are ephemeral; this is not a real IdP configuration test.
- Case JSON and document bytes use AES-256-GCM with external keys. Existing plaintext is never auto-migrated; startup blocks plaintext/mixed stores. HMAC-SHA256 chains use an external audit key, verify before case reads and cover global consent/export/deletion/retention events.
- Consent is recorded per case and purpose (claim_preparation, third_party_document_processing) with copy version, actor and timestamp. The newest record controls; withdrawal blocks subsequent processing. Secure mode requires operator-reviewed consent copy.
- Authenticated users can export their own claim and document bytes and explicitly confirm deletion. Retention duration is operator-configured and required at startup; no statutory period is invented. Expired records are purged lazily when records are read/listed. The global audit log is external-key HMAC chained.
- Local demo binds to loopback by default. CLAIMSATHI_ALLOW_NETWORK_DEMO=true opts into network binding and emits a synthetic-only warning. Local-demo APIs are intentionally unauthenticated and must contain synthetic data only.
- Upload limits/signature checks, security headers and bounded process-local rate limits remain active.

## Remaining deployment blockers and limitations

- No real IdP tenant, metadata, client registration, redirect URI, role/tenant claim contract, real credentials or revocation behavior were provided. Verify these with the IdP administrator and test signed production-like tokens before enabling users.
- A deployed-browser test against the real IdP, including expiry/recovery and account lifecycle, is still required. Sessions are in-memory and do not survive restart or coordinate across replicas.
- The operator must select and legally review the retention policy duration and consent wording. Retention purge is lazy, and key rotation/recovery and encrypted backup expiry/restore are unsupported. The deletion response explicitly says backup expiry is not managed.
- The audit file uses a local append-only JSONL file and key; concurrent multi-process locking/central retention is not provided. Audit-key rotation is unsupported.
- Direct HTTPS mode, host/network exposure, certificate lifecycle, trusted edge controls, dependency review, independent threat modeling and professional security/privacy review remain deployment work. Real-patient use stays blocked.

## Official Indian sources reviewed (as of 2026-11-30)

- Digital Personal Data Protection Act, 2023, official eGazette: https://egazette.gov.in/WriteReadData/2023/248045.pdf
- DPDP commencement notification G.S.R. 843(E), 13 November 2025, official eGazette: https://egazette.gov.in/WriteReadData/2025/267647.pdf
- Digital Personal Data Protection Rules, 2025, official MeitY Gazette PDF: https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf
- IT SPDI Rules 2011, official India Code file: https://upload.indiacode.nic.in/showfile?actid=AC_CEN_45_76_00001_200021_1517807324077&filename=GSR313E_10511%281%29_0.pdf&type=rule
- Information Technology Act 2000, official India Code: https://www.indiacode.nic.in/bitstream/123456789/13116/1/it_act_2000_updated.pdf
- CERT-In Directions under section 70B, 28 April 2022: https://www.cert-in.org.in/PDF/CERT-In_Directions_70B_28.04.2022.pdf

The DPDP Act commencement notification stages provisions. Core sections 3–17 and DPDP Rules 3, 5–16, 22 and 23 are scheduled to commence 18 months after publication (13 May 2027); other provisions have earlier or different dates. The IT SPDI Rules address health information and may remain relevant during the transition depending on entity and processing facts; applicability and the section 43A transition need legal review. CERT-In directions set six-hour reporting and 180-day log-retention requirements for covered entities; applicability to this operator needs counsel's assessment. IRDAI 2026 security-guideline applicability was not verified from an official first-party source. Entity role, data flows and deployment determine applicability. This is not a compliance determination.

## Verification

- node --test test-security-foundation.js test-oidc-auth.js test-phase8a-ui.js: passed (21 tests).
- npm run verify: passed on 2026-11-30; syntax checks, 179 tests, deliverable verification, and insurance-intelligence evaluation all passed. This does not assert production readiness.
