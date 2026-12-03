# Delta reconnaissance

Baseline commit: `196ebe60a8a63dd54f1a82cb8c9c91aa0487a05c`; preserved M1 tag: `m1-2026-11-30` at `3630b34e0f76449a2011521d7e615f85215a0e49`. Work branch: `claimsathi/insurance-intelligence`.

Existing architecture: Node built-in HTTP API and JSON local store (`server.js`), deterministic policy checks (`policy-rules.js`), optional SIE provider (`sie-provider.js`), review UI (`public/index.html`, `public/app.js`, `public/styles.css`), and Node test suites. Baseline `npm test` has 31 tests. Existing policy code binds one legacy HDFC UIN but only claimant-confirmed dates/member names; schedule version/profile identity and endorsement ambiguity need stronger binding. Existing expense aliases hardcode `RMO VIS CHG` to an unsupported “medical records or visit charges” category and the six-row M2 metric is not generalizable. Existing settlement arithmetic is source-linked but narrowly reconciles totals.

Primary-source research verified 2026-11-30:

- HDFC legacy wording UIN `HDFHLIP25041V062425`, source hash `79662228bf4a304621c15fd76425f1fd8ac4ff915b688c9033f2ff3c210216e5`: https://customer-portal-assets.hdfcergo.com/assets/v2/docs/default-source/downloads/policy-wordings/health/optima-secure-revision/optima-secure-revision-pw-647504209314.pdf
- HDFC wording for periods starting 2026-04-02, UIN `HDFHLIP26058V082526`, hash `195eb0499db969c6789472e7f87ef1c72da110e2a8c7761ecb5add378fe964c1`: https://customer-portal-assets.hdfcergo.com/documents/PolicyWordings_myOptimaSecure-76673175551.pdf
- Star Family Health Optima UIN `SHAHLIP26046V092526`, hash `033d6a9576c73efc25aae29c20e97a0cc89d43e43896269a4ed64d663798a54c`: https://d28c6jni2fmamz.cloudfront.net/Policy_Family_Health_Optima_Insurance_Plan_V_21_bbe089bd74.pdf
- CGHS terminology/rates PDF: https://dgehs.delhi.gov.in/sites/default/files/inline-files/cghs_rate.pdf. This is a terminology source only; rates and package inclusion are not private-policy coverage rules.
- PM-JAY HBP manual: https://nha.gov.in/img/resources/HBP-2.2-manual.pdf. Scheme-specific vocabulary/structure only.
- NRCeS/C-DAC ABDM/NHCX FHIR implementation guide: https://nrces.in/download/files/pdf/Implementation_Guide_for_Adoption_of_FHIR_in_ABDM_and_NHCX.pdf. Transaction/resource structure only, not a generic charge ontology.

Legacy wording may mention optional variants and benefits. Individual schedule, endorsements, options, prior utilization, continuity and complete policy records are not available in this synthetic-only project. No new policy-specific financial calculation can safely be enabled from generic wording alone.
