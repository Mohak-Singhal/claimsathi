FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN apk add --no-cache poppler-utils
# Explicit application-module allowlist; never COPY the full worktree.
COPY \
    server.js \
    fictional-policy-demo.js \
    hackathon-sie-policy-bridge.js \
    hackathon-review-workflow.js \
    hackathon-synthetic-intake.js \
    claim-routes.js \
    sie-provider.js \
    hosted-pdf-raster-primary.js \
    sie-credential.js \
    sie-budget-controller.js \
    sie-production-config.js \
    sie-image-qa.js \
    sie-enrichment.js \
    sie-expense-classifier.js \
    privacy-screen.js \
    claim-readiness.js \
    readiness-translation.js \
    visual-bill-verification.js \
    ocr-image-crop.js \
    workflow-evaluator.js \
    expense-selection.js \
    insurer-form.js \
    policy-rules.js \
    policy-clause-retrieval.js \
    financial-ledger.js \
    waiting-period.js \
    financial-rule-definitions.js \
    financial-scenario.js \
    source-evidence.js \
    security-foundation.js \
    oidc-auth.js \
    phase7-session-store.js \
    phase7-retention.js \
    bill-review.js \
    document-intelligence.js \
    ocr-pipeline.js \
    ocr-layout.js \
    ocr-sie-financial.js \
    ocr-sie-reconciliation.js \
    ocr-retry.js \
    ocr-candidate-comparison.js \
    ocr-source-preview.js \
    ocr-normalization.js \
    ocr-verification.js \
    ocr-structured.js \
    ocr-cache.js \
    ocr-spatial.js \
    ocr-spatial-invoice.js \
    ocr-indic-numerals.js \
    phase5a-pdf-raster.js \
    phase6-review-service.js \
    phase6-expert-review.js \
    outgoing-message-guard.js \
    claim-qa.js \
    typed-claim-record.js \
    policy-fulltext-api.js \
    policy-fulltext.js \
    policy-corpus-store.js \
    ./
COPY data/policies ./data/policies
COPY data/expense-catalog ./data/expense-catalog
COPY data/hackathon-fictional ./data/hackathon-fictional
# Only the synthetic four-format hackathon demo sources; needed to verify the
# exact historical SIE PNG source hash in the no-billing OCR bridge.
COPY data/evals/m2 ./data/evals/m2
COPY public ./public
# Read-only operator inspection from an actual mounted production container.
# Does not ship the development-key canary or any private source documents.
COPY scripts/check-production-sie-config.js ./scripts/check-production-sie-config.js
RUN mkdir -p /app/runtime && chown -R node:node /app
USER node
ENV PORT=3000 DATA_DIR=/app/runtime
EXPOSE 3000
CMD ["node", "server.js"]
