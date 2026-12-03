# ClaimSathi Phase 7 — Security operations and acceptance boundary

**Status 2026-11-30:** Single-instance secure-mode engineering completed and locally tested using synthetic identities/claims and disposable keys. **Production security approval is not complete.** No real patient records, real production identity provider, external insurer integration, independent penetration test or professional sign-off was used.

## Implemented

### Authenticated single-instance sessions

- Standard OIDC authorization code + PKCE, issuer validation, role/tenant allowlist, scoped authorization, strict cookie options, CSRF and origin checks, logout revocation.
- Secure server uses an **encrypted durable session store** under `$DATA_DIR/oidc-sessions`, using the existing protected 32-byte `CLAIMSATHI_STORAGE_KEY_FILE`. Cookie identifiers are hashed as filenames and session records are AES-256-GCM sealed and integrity checked.
- Valid sessions can survive **process restarts in the same single-instance deployment**; expired, revoked, malformed or tampered sessions are rejected. OIDC login transactions are temporary and restart-invalidated by design.
- `test-oidc-auth.js` verifies session persistence across distinct OIDC runtime instances, revoked-session denial across instances, PKCE, nonce, roles, CSRF and logout. `test-phase7-session-store.js` checks encrypted bytes, TTL, tampering, protected permissions and symlink protection.
- **This is not a distributed session database.** Multi-replica deployments require an atomic shared store, coherent revoke/session versions, load balancer configuration and independent concurrency testing. Identity-provider account-disable events are not immediately reflected in existing sessions (up to 30 minutes by default) until session expiry or logout.

### Protected offline backup / restore / key rotation

`phase7-maintenance.js` provides four **operator-initiated, offline** actions, with non-overwriting, encrypted output:

```sh
# Required operator-provisioned 0600 key files; do not put secret values in shell history:
export CLAIMSATHI_STORAGE_KEY_FILE=/absolute/protected/storage.key
export CLAIMSATHI_AUDIT_KEY_FILE=/absolute/protected/audit.key
export CLAIMSATHI_BACKUP_KEY_FILE=/absolute/protected/backup.key

# Stop ClaimSathi before backups and migrations, and verify storage isn't changing.
npm run security:backup -- /absolute/secure-data-dir /absolute/new-backup.enc
npm run security:backup-verify -- /absolute/new-backup.enc
npm run security:restore -- /absolute/new-backup.enc /absolute/new-empty-data-dir

# Rotation requires a newly verified, matching encrypted backup AND a distinct new key.
export CLAIMSATHI_NEW_STORAGE_KEY_FILE=/absolute/protected/new-storage.key
npm run security:rotate-storage -- /absolute/secure-data-dir /absolute/new-backup.enc
```

- Backup is encrypted with a **separate dedicated backup key** and contains no key material; only encrypted cases/documents and the authenticated audit history are captured. All included document hashes and audit chains are validated. Archive writes use mode 0600; existing destinations are refused.
- Restores only to a **nonexistent destination**, checks authenticated contents and cleans partial destinations on verification failure. Test restores reproduce exact ciphertext and preserve audit proofs.
- Rotation first verifies that the encrypted backup matches **the current data exactly**, re-encrypts cases/documents under the new storage key in sibling staging storage, verifies the result and swaps directories. Existing opaque sessions are intentionally invalidated. An interrupted disk operation may still require an operator-assisted rollback from the separate encrypted backup; this is **not** a live, multi-replica key-management service. Audit signing keys are not automatically rotated, and pre-rotation backups require the old keys.
- Backup size is deliberately capped at 128 MiB of source data; large/real deployments need streaming, remote immutable storage, storage-tier encryption and recovery operations. No unattended backup schedule, external backup validation, retention propagation or key escrow is installed here.
- Recovery copies and SSD-level snapshots may retain encrypted historical data after a rotation or deletion. Access to the old keys and recovery data must follow an approved retention/destruction process.

### Proactive retention sweep

- `phase7-retention.js` scans encrypted claims, checks per-claim and global audit integrity, verifies file paths, and applies a **reviewed positive retention duration**. The default server sweep interval is 1 hour; `CLAIMSATHI_RETENTION_SWEEP_MS` may be set between 60,000 and 86,400,000 ms.
- It runs on secure-mode startup and periodically while the server is running, in addition to the preexisting on-access expiry behavior. A corrupt case or invalid global audit prevents that sweep's deletion batch.
- Offline operator preview/apply also exists:
```sh
export CLAIMSATHI_RETENTION_DAYS=30 # illustration only: must match approved policy
export CLAIMSATHI_RETENTION_REVIEWED=true
npm run security:retention:preview -- /absolute/secure-data-dir
# Review results and confirm the legal hold/backup process, then stop the app:
npm run security:retention:apply -- /absolute/secure-data-dir
```
- Secure-mode purges are accompanied by a tamper-evident global audit entry. This removes live local case and document files; it **does not remove backups, third-party processor copies, immutable logs or operator snapshots**. Backup-aware erasure receipts, legal holds and deletion confirmation remain operational gaps.

### Deployment and test evidence

- Active Docker context: **OrbStack**, running on the external WD-SN770 SSD. Synthetic demo Compose exposes Mac-loopback only; its application binds to the Docker interface. The real OrbStack `npm run docker:smoke` passed after fixes.
- Full repository verification (before this document): **207/207 Node tests** and **229 offline insurance assertions**, with actual headless Chrome OIDC callback/CSRF/claim-list and a separate real Chrome synthetic approval/export flow.
- `npm run security:verify` includes all Phase 7 focused controls, data-envelope safeguards, backup/rotation/retention and container dependency tests. The new functionality has no insurer payout/coverage authority and no external claim submission.

## Production release gate — **BLOCKED**

The following need operational owners or external evidence and cannot be truthfully signed off from this synthetic repository:

1. **Real identity provider** and reviewed client/issuer/tenant role registration, account provisioning/disable/revocation and incident-tested recovery. Temporary test issuer is not production IAM.
2. **Multi-replica/durable distributed sessions** if high availability is required; centralized rate limiting, atomic revocation and user lifecycle event handling.
3. **Backups and key management in production:** scheduled encrypted offsite backups, independent disaster-recovery/restore drill, production secret storage, storage/audit key-rotation ceremony and versioned access, backup-retention and deletion propagation.
4. **Real operational privacy:** legal review of notice, processing grounds and retention durations, third-party data processor agreements, data-subject requests and deletion receipts, DPDPA applicability assessment and external service egress controls.
5. **Security review:** independent penetration test, threat model, dependency/host hardening, audit monitoring and incident-response plan, operational supervision and owner sign-off.
6. **Actual live deployment evidence:** trusted TLS/registered origin, real IdP identity/role lifecycle, production network validation and failover/monitoring. OrbStack's passing **synthetic** smoke test is not a production go-live test.

**Do not accept real medical records until these gates are verified.** Do not label Phase 7 "production complete" solely on test counts. The engineering track is ready for operator-controlled deployment integration, not clearance for real claimant data.
