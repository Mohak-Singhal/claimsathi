# Gates: ClaimSathi M1 delivery

OWNS: server.js, public/**, test-e2e.js, scripts/**, .relay/specs/2026-11-30-claimsathi/**, outputs/**, Dockerfile, docker-compose.yml, README.md, .github/**

Scope: implement and verify a local voice-first reimbursement-preparation demo and its M1 submission package.

- [x] G1: syntax checks and local API safety tests pass
  CHECK: npm run verify
  EXPECT: deliverable verification passed
  EVIDENCE: passed locally; syntax checks, five API lifecycle/validation tests and 15 spec-file / 9 P0-mapping / 5-page PDF checks all passed.

- [x] G2: Docker Compose configuration is valid without a .env file
  CHECK: node scripts/check-compose.js
  EXPECT: compose configuration verification passed
  EVIDENCE: passed locally; `docker compose config --quiet` also passed earlier.

- [x] G3: the visible browser workflow reaches an approved package and downloadable JSON
  EVIDENCE: ego-browser on localhost:3000 showed the synthetic case, completeness-only finding, explicit approval, package-prepared state and downloaded claim JSON.

- [ ] G4: Compose builds and serves the application on port 3000
  CHECK: node scripts/docker-smoke.js
  EXPECT: docker smoke verification passed
  EVIDENCE: pending; current Docker context points to missing Colima socket and other daemon sockets are unavailable

- [ ] G5: approved insurer-specific official claim form is populated only against a matching policy UIN/version
  EVIDENCE: unmet; HDFC ERGO's current wording page lists UIN HDFHLIP26058V082526, while its currently listed my: Optima Secure claim form still contains HDFHLIP25041V062425. Generic preparation sheet is exported; no insurer form is populated.

- [ ] G6: market landscape meets the planning skill's verified pricing gate
  EVIDENCE: unmet; ten candidates are documented, but most public pricing tiers were not verified and are labeled unverified. Research exact paid tiers before using competitor claims externally.
