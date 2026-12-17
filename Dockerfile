# One image: the API process also serves the built web app. Configuration comes from
# environment variables, nothing host-specific.
FROM node:22-slim AS base
RUN npm install -g pnpm@9.15.9
WORKDIR /app

FROM base AS web-build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @diagrams/web... --ignore-scripts
COPY tsconfig.base.json ./
COPY apps/web apps/web
COPY packages/shared packages/shared
RUN pnpm --filter @diagrams/web build

FROM base
ENV NODE_ENV=production \
    WEB_DIST=/app/apps/web/dist
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
# Dev dependencies are needed too: the code is TypeScript run by tsx, and the release
# command runs drizzle-kit.
RUN pnpm install --frozen-lockfile --filter @diagrams/api... --prod=false --ignore-scripts
COPY tsconfig.base.json ./
COPY apps/api apps/api
COPY packages/shared packages/shared
COPY --from=web-build /app/apps/web/dist apps/web/dist

USER node
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node_modules/.bin/tsx", "src/server.ts"]
