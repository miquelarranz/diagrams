# Local development

Needs Node 26 (`.nvmrc`), pnpm 9 and Docker (Postgres and PlantUML run through docker compose).

```sh
nvm use
cp .env.example .env
pnpm install
pnpm dev   # Postgres :5432, PlantUML :8080, API :3000, web :5173
```

The API answers `GET /health`; the web app proxies `/api/*` to it. Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

See the [README](../README.md) for the Docker run.

Run the checks before every push: lint, typecheck, test and build. Biome (`biome.json`) is the only linter and formatter.

## MCP server

The API serves MCP at `/mcp` (see `CLAUDE.md`, MCP and tokens). Try it with the MCP Inspector: `npx @modelcontextprotocol/inspector` and connect to `http://localhost:3000/mcp` (streamable HTTP).
