# Build the TypeScript sources with development-only compiler dependencies.
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.production.json ./
COPY server.ts ./
COPY src/ ./src/
COPY scripts/check-production-sie-config.ts ./scripts/
RUN npm run build:production
# Do not ship TypeScript source or the compiler in the runtime layer.
RUN find /app/src -type f -name '*.ts' -delete

# Runtime contains only production dependencies and compiled server modules.
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN apk add --no-cache poppler-utils
COPY --from=builder /app/server.js ./server.js
COPY --from=builder /app/src/ ./src/
COPY data/policies ./data/policies
COPY data/expense-catalog ./data/expense-catalog
COPY data/hackathon-fictional ./data/hackathon-fictional
# The synthetic four-format hackathon demo inputs support offline verification.
COPY data/evals/m2 ./data/evals/m2
COPY public ./public
# Read-only production configuration inspection.
COPY --from=builder /app/scripts/check-production-sie-config.js ./scripts/check-production-sie-config.js
RUN mkdir -p /app/runtime && chown -R node:node /app
USER node
ENV PORT=3000 DATA_DIR=/app/runtime
EXPOSE 3000
CMD ["node", "server.js"]
