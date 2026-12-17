# Diagrams

Diagram builder. See `CLAUDE.md` for conventions.

## Local development

```sh
cp .env.example .env
pnpm install
pnpm dev   # Postgres :5432, PlantUML :8080, API :3000, web :5173
```

The API answers `GET /health`; the web app proxies `/api/*` to it.
