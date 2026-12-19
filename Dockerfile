# Local single-user image: the web app, the API in local mode (a folder, no database, no login)
# and a bundled PlantUML renderer. See README "Run it locally with Docker".
FROM node:26-bookworm-slim AS build
RUN npm install -g pnpm@9.15.9
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @diagrams/web build

FROM node:26-bookworm-slim
ARG PLANTUML_VERSION=1.2025.2
RUN apt-get update \
  && apt-get install -y --no-install-recommends default-jre-headless graphviz fonts-dejavu-core curl ca-certificates \
  && curl -fsSL -o /opt/plantuml.jar \
     "https://github.com/plantuml/plantuml/releases/download/v${PLANTUML_VERSION}/plantuml-${PLANTUML_VERSION}.jar" \
  && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@9.15.9
WORKDIR /app
COPY --from=build /app /app
RUN pnpm install --frozen-lockfile --prod --filter @diagrams/api... \
  && mkdir /data && chown node:node /data
USER node
ENV STORAGE=filesystem \
    AUTH_MODE=none \
    IN_CONTAINER=true \
    HOST=0.0.0.0 \
    PORT=8080 \
    DATA_DIR=/data \
    WEB_DIR=/app/apps/web/dist \
    PLANTUML_URL=http://127.0.0.1:8081 \
    COOKIE_SECURE=false \
    PLANTUML_SECURITY_PROFILE=SANDBOX
VOLUME /data
EXPOSE 8080
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
ENTRYPOINT ["docker-entrypoint.sh"]
