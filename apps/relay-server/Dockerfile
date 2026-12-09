# ==============================================================================
# TapKeyPass Relay Server — Dockerfile Multi-Stage Endurecido (Producción)
# Autor: Ing. Heri Espinosa
# Características: non-root (`node`), solo dependencias prod, HEALTHCHECK, cero secretos.
# ==============================================================================

FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable && corepack prepare pnpm@12.11.2 --activate

FROM base AS builder
WORKDIR /workspace

# Copiamos manifiestos primero para maximizar caché de capas Docker
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/tsconfig.json ./packages/shared-types/
COPY apps/relay-server/package.json apps/relay-server/tsconfig.json ./apps/relay-server/

RUN pnpm install --frozen-lockfile --filter @tapkeypass/relay-server...

# Copiamos código fuente estrictamente necesario
COPY packages/shared-types/src ./packages/shared-types/src
COPY apps/relay-server/src ./apps/relay-server/src

RUN pnpm --filter @tapkeypass/shared-types build \
  && pnpm --filter @tapkeypass/relay-server build \
  && pnpm --filter @tapkeypass/relay-server --prod deploy --legacy /prod/relay-server

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV RELAY_HOST=0.0.0.0
ENV RELAY_PORT=8787

# Copiamos el bundle de producción con permisos pertenecientes al usuario no-root `node`
COPY --from=builder --chown=node:node /prod/relay-server ./

USER node
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.RELAY_PORT || '8787') + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/main.js"]
