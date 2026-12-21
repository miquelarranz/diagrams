# Architecture

Diagrams is a `monorepo`: a React web app, a Hono API and PlantUML rendering, with an MCP server over the API.

## Layout

See [Layout](layout.md).

## Two modes

- **Hosted**: Postgres, sign-in with accounts made by command, share links, bearer tokens and OAuth for MCP clients.
- **Local** (`STORAGE=filesystem`, `AUTH_MODE=none`): no database, diagrams are `.puml` files in a folder, and the folder is watched for outside edits. This is what the Docker image runs.

## Data flow

The web app and MCP clients call the API. Rendering goes through the `RenderService` to a PlantUML server (bundled in the Docker image). Every write publishes an event on an in-process bus, which `GET /events` streams to open editors.

## CI

gitleaks scans every pull request for secrets (`.github/workflows/secret-scan.yml`); the `ci.yml` workflow runs lint, typecheck, test and build against Postgres.

`CLAUDE.md` holds the detailed conventions per area (auth, library, themes, local mode, live events, shares, MCP, web shell, import and export).
