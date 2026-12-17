# Diagrams

Diagram builder. See `CLAUDE.md` for conventions.

## Local development

```sh
cp .env.example .env
pnpm install
pnpm dev   # Postgres :5432, PlantUML :8080, API :3000, web :5173
```

The API answers `GET /health`; the web app proxies `/api/*` to it.

## Sign-in

Users are created by a command, there is no signup: `pnpm --filter @diagrams/api db:migrate`, then `pnpm --filter @diagrams/api create-user <username>`. Set `SESSION_SECRET` in `.env`. For a local run without sign-in set `AUTH_MODE=none` (the API then only binds to localhost). Failed logins are limited to 5 per source per 15 minutes; behind a proxy it must set `x-real-ip`.
