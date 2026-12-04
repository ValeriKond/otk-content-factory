# Контент-завод ОТК: один образ для веба (Next standalone) и воркера (бандл esbuild).
FROM node:22-bookworm-slim AS build
# better-sqlite3 может собираться из исходников — нужны компиляторы (только в этапе сборки)
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build \
 && npx esbuild src/worker/index.ts --bundle --platform=node --target=node22 --format=cjs \
      --outfile=dist/worker.cjs --external:better-sqlite3 --log-level=warning \
 && npx esbuild src/collect/cli.ts --bundle --platform=node --target=node22 --format=cjs \
      --outfile=dist/collect.cjs --external:better-sqlite3 --log-level=warning

FROM node:22-bookworm-slim
# ffmpeg — облегчение готового MP4 (пережатие под лимит веса площадки) на сервере, без повторной загрузки из браузера
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/app/data
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/lib/codegen/skills ./src/lib/codegen/skills
EXPOSE 3000
CMD ["node", "server.js"]
