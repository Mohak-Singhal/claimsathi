FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN apk add --no-cache poppler-utils
COPY server.js sie-provider.js workflow-evaluator.js expense-selection.js insurer-form.js policy-rules.js policy-clause-retrieval.js financial-ledger.js waiting-period.js financial-rule-definitions.js financial-scenario.js source-evidence.js bill-review.js document-intelligence.js phase5a-pdf-raster.js ./
COPY data/policies ./data/policies
COPY data/expense-catalog ./data/expense-catalog
COPY public ./public
RUN mkdir -p /app/runtime && chown -R node:node /app
USER node
ENV PORT=3000 DATA_DIR=/app/runtime
EXPOSE 3000
CMD ["node", "server.js"]
