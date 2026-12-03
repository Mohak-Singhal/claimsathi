FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN apk add --no-cache poppler-utils
# Explicit application-module allowlist; never COPY the full worktree.
COPY server.js ./
COPY src/ ./src/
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
