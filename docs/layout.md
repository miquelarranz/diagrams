# Layout

The repo is a pnpm monorepo.

- `apps/api` (Hono, Drizzle, Postgres): `handlers -> services -> store`. Handlers do HTTP only, services hold the rules, the store is the only code touching the data.
- `apps/web` (React, Vite, Tailwind v4): the editor, the library tree and the themes panel.
- `packages/shared`: Zod schemas and API types shared by the API, the web app and MCP.
- `packages/mcp`: MCP tools over the REST API, mounted by the API at `/mcp`.

Also: `docs/` (these pages), `Dockerfile` and `docker-compose*.yml` (the one image for local and hosted, and the dev services), `fly.toml` and `fly.plantuml.toml` (Fly), `scripts/deploy-wizard.sh`, `.github/workflows/` (CI).

Project type: `monorepo` (with the `mcp` module), hosted on Fly ([Deploy](deploy.md)).
