# Architecture

Diagrams is a `monorepo`: a React web app, a Hono API and PlantUML rendering, with an MCP server over the API.

## Layout

- `apps/api` (Hono, Drizzle, Postgres): `handlers -> services -> store`. Handlers do HTTP only, services hold the rules, the store is the only code touching the data.
- `apps/web` (React, Vite, Tailwind v4): the editor, the library tree and the themes panel.
- `packages/shared`: Zod schemas and API types shared by the API, the web app and MCP.
- `packages/mcp`: MCP tools over the REST API, mounted by the API at `/mcp`.

## Two modes

- **Hosted**: Postgres, sign-in by invite, share links, bearer tokens and OAuth for MCP clients.
- **Local** (`STORAGE=filesystem`, `AUTH_MODE=none`): no database, diagrams are `.puml` files in a folder, and the folder is watched for outside edits. This is what the Docker image runs.

## Data flow

The web app and MCP clients call the API. Rendering goes through the `RenderService` to a PlantUML server (bundled in the Docker image). Every write publishes an event on an in-process bus, which `GET /events` streams to open editors.

## CI

gitleaks scans every pull request for secrets (`.github/workflows/secret-scan.yml`); the `ci.yml` workflow runs lint, typecheck, test and build against Postgres.

`CLAUDE.md` holds the detailed conventions per area (auth, library, themes, local mode, live events, shares, MCP, web shell, import and export).
