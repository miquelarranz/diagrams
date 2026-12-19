# Local development

Needs Node 26 (`.nvmrc`).

`pnpm install`, copy `.env.example` to `.env`, then `pnpm dev` (Postgres and PlantUML through docker compose, the API, the web app and MCP). See the [README](../README.md) for the Docker run.

Run the checks before every push: lint, typecheck, test and build. Biome (`biome.json`) is the only linter and formatter.

## MCP server

The API serves MCP at `/mcp` (see `CLAUDE.md`, MCP and tokens). Try it with the MCP Inspector: `npx @modelcontextprotocol/inspector` and connect to `http://localhost:3000/mcp` (streamable HTTP).
