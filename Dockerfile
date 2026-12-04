FROM node:22-bookworm-slim AS base

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies

WORKDIR /app

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build npm ci

FROM base AS builder

WORKDIR /app

ARG NEXT_PUBLIC_INTERCOM_APP_ID
ARG NEXT_PUBLIC_TRACKING_DOMAIN
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY

COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build npm run build
RUN npm prune --omit=dev

FROM base AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/scripts ./scripts

USER node

EXPOSE 3000

CMD ["sh", "-c", "node scripts/setup-db-replication.js --pause && npm run db:migrate:deploy && npm run db:coolify:prepare && npm run db:replica:setup && node server.js"]
