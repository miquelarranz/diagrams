# MCP server

Claude can list, read, create, update and move PlantUML and Mermaid diagrams over MCP (streamable HTTP) at `BASE_URL/mcp` (`BASE_URL` defaults to `http://HOST:PORT`; set it behind a proxy or domain). Tools: `list_diagrams`, `get_diagram`, `create_diagram` (optional `format`, `plantuml` by default), `update_diagram` (needs `expectedVersion`; a stale one is a tool error), `move_diagram`, `list_themes`, `list_templates`. PlantUML source is checked by rendering it (see [Rendering](rendering.md)) and Mermaid source with Mermaid's parser; invalid source comes back as a tool error with the message. Mermaid is only parsed on the server, never drawn there: the web app draws it. `list_themes` and `list_templates` show each entry's format and take an optional `format`.

Two ways to connect:

- **Personal access token:** Settings in the web app creates one (shown once, `dg_...`); send it as `Authorization: Bearer dg_...`. Revoke it in Settings and it gets 401 at once.
- **claude.ai connector:** add `BASE_URL/mcp` as a custom connector. It registers itself (OAuth 2.1, PKCE), then `/authorize` shows the password login and a consent page. Connectors are listed and disconnected in Settings.

A token (personal or OAuth) can call only the routes the tools use and is refused (403) on anything else, including token management. The reverse proxy must send `/mcp`, `/authorize`, `/token`, `/register` and `/.well-known/*` to the API as well as `/api/*`.

## Local mode

The MCP endpoint is `http://localhost:8080/mcp` (streamable HTTP). Local mode needs no token.

- Claude Code: `claude mcp add --transport http diagrams http://localhost:8080/mcp`
- Other clients: add a remote MCP server with that URL.

Tools: `list_diagrams`, `get_diagram`, `create_diagram`, `update_diagram`, `move_diagram`, `list_themes`, `list_templates`. A diagram created through MCP shows up as a `.puml` (Mermaid: `.mmd`) file in the folder and in the open browser. claude.ai connectors need a public HTTPS URL, so they are for a hosted install, not this one.

`list_templates` is read-only: it returns the built-in templates and the signed-in user's own (id, name, format, title, source, whether it is built-in), never another user's. To start a diagram from one, pass its source (and format) to `create_diagram`.
