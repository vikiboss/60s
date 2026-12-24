# syntax=docker/dockerfile:1

FROM node:26-alpine AS deps

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./

RUN PNPM_VERSION=$(node -p "require('./package.json').packageManager.split('@')[1].split('+')[0]") \
    && npm install -g --no-audit --no-fund "pnpm@${PNPM_VERSION}"

RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store \
    && pnpm install --prod --frozen-lockfile --ignore-scripts \
    && find node_modules -type f \( -name '*.map' -o -name '*.md' -o -name '*.markdown' -o -name '*.ts' -o -name '*.mts' -o -name '*.cts' \) -delete \
    && find node_modules -type d \( -name 'test' -o -name 'tests' -o -name '__tests__' -o -name 'coverage' -o -name 'docs' \) -prune -exec rm -rf {} +

FROM node:26-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production TZ=Asia/Shanghai

LABEL org.opencontainers.image.title="60s API" \
      org.opencontainers.image.description="⏰ 60s API，每天 60 秒读懂世界｜一系列 高质量、开源、可靠 的开放 API 集合" \
      org.opencontainers.image.authors="Viki <hi@viki.moe> (https://github.com/vikiboss)" \
      org.opencontainers.image.source="https://github.com/vikiboss/60s" \
      org.opencontainers.image.licenses="MIT"

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

COPY --link --from=deps /app/node_modules ./node_modules
COPY --link package.json node.ts license ./
COPY --link src ./src
COPY --link skills ./skills

USER node

EXPOSE 4399

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4399) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "node.ts"]
