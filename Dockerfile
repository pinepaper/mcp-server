FROM oven/bun:1.3.4-slim AS builder

WORKDIR /app
COPY package.json bun.lock ./
RUN PUPPETEER_SKIP_DOWNLOAD=true bun install --frozen-lockfile
COPY . .
RUN bun run build

FROM node:22-bookworm-slim

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium \
      fonts-dejavu-core \
      fonts-liberation \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/package.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/skills ./skills
COPY --from=builder /app/docs ./docs
COPY --from=builder /app/skills-manifest.json ./
COPY --from=builder /app/manifest.json ./
COPY --from=builder /app/server.json ./

RUN npm install --no-save --omit=dev puppeteer-core \
    && mkdir -p /tmp/pinepaper-exports \
    && chown -R node:node /app /tmp/pinepaper-exports

ENV NODE_ENV=production \
    PINEPAPER_CHROME_PATH=/usr/bin/chromium \
    PINEPAPER_EXPORT_DIR=/tmp/pinepaper-exports

USER node
ENTRYPOINT ["node", "/app/dist/cli.js"]
