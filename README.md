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

Users are created by a command, there is no signup: `pnpm --filter @diagrams/api db:migrate`, then `pnpm --filter @diagrams/api create-user <username>`. Set `SESSION_SECRET` in `.env`. For a local run without sign-in set `AUTH_MODE=none` (the API then only binds to localhost). The owner invites others from the app ("Create invite link"): links are single-use and expire after `INVITE_TTL_DAYS` (default 7); invited people get the `member` role and see only their own data. For a local run with no database at all, set `STORAGE=filesystem`, `DATA_DIR=/path/to/folder` and `AUTH_MODE=none`: folders and `.puml` files in that folder are your library, themes live in `DATA_DIR/.diagrams/themes/`, and history is yours to keep in git (the app also keeps the last revisions under `.diagrams/`). Share links are not available in this mode. Failed logins are limited to 5 per source per 15 minutes; behind a proxy it must set `x-real-ip`.


## Folders and diagrams API

All routes need a session. Folders form a tree; diagrams have a `format` (only `plantuml` for now, the default).

| Route | Notes |
| --- | --- |
| `GET/POST /folders`, `PATCH /folders/:id`, `POST /folders/:id/move` | Move into itself or a descendant: 422 |
| `DELETE /folders/:id` | 409 `folder_not_empty` unless `?confirm=true` (then everything inside goes) |
| `GET/POST /diagrams`, `GET/PUT/DELETE /diagrams/:id`, `POST /diagrams/:id/move` | List takes `?folderId=<id>` or `?folderId=root`. `PUT` needs `expectedVersion`; a stale one is a 409 and changes nothing |
| `GET /diagrams/:id/revisions[/:version]`, `POST .../:version/restore` | One revision per save, newest 50 kept. Restore is a new save and needs `expectedVersion` |

Bodies that fail validation (including an unknown `format`) get 422. Another user's ids get 404.

## Rendering

`POST /render` (authenticated) takes `{ source, themeId?, format?, output? }` (`format` defaults to `plantuml`, `output` to `svg`; `png` is also supported) and returns the image. Errors: 422 invalid source (`{ error, line? }`), unknown format or remote `!include`; 413 source over `RENDER_MAX_SOURCE_BYTES`; 504 after `RENDER_TIMEOUT_MS`; 502 PlantUML server unavailable. Results are cached in an in-memory LRU (`RENDER_CACHE_SIZE`) keyed by preamble, source and output. The PlantUML server runs with `PLANTUML_SECURITY_PROFILE=SANDBOX` (no file or URL access). Renderers implement the `Renderer` interface in `apps/api/src/render/renderer.ts`.

`/render` sits behind the sign-in guard (401 without a session).

### Per-user limits

`/render` is rate limited per signed-in user (`RENDER_RATE_PER_MINUTE`, default 30, 0 disables; in memory, fixed one-minute window, `rateLimitByUser` in `apps/api/src/rate-limit.ts`). Past it: 429 `rate_limited` with a `Retry-After` header. One user's traffic never counts against another. Caps live in `apps/api/src/limits.ts` (`LIMIT_MAX_DIAGRAMS`, `RENDER_MAX_SOURCE_BYTES`, `LIMIT_MAX_REVISIONS_PER_DIAGRAM`, `LIMIT_MAX_ACTIVE_SHARE_LINKS`). Caps are enforced in the services (`createLibraryService(store, limits)`, `createShareService({ ..., limits })`), which throw `LimitError`; the library and share handlers answer 422 `{ error: "limit_exceeded", message, limit, max }`, where `limit` names the cap: `maxDiagrams` (on create), `maxSourceBytes` (on create and save), `maxRevisionsPerDiagram` (on save and restore) and `maxActiveShareLinks` (on share create, counted across the user's diagrams). Caps are per user, so one user hitting a cap never affects another.

## Zip import and export

`GET /api/export.zip` downloads every diagram as `.puml` files in folders mirroring the tree. `POST /api/import` (multipart `file`) recreates them for the signed-in user; existing diagrams (same folder and title) are skipped, files with other extensions are ignored, and zips with `../` paths or over the size limits (10 MB zip, 50 MB unpacked, 5000 files) are rejected. Both are buttons in the app header. Only built-in themes travel in a zip (as `!theme <id>`); a custom theme is not exported.

## Themes and templates

A theme is a plain-text PlantUML preamble (skinparams) with a format, a name and a default flag. A diagram is styled by its own theme, else your default theme, else nothing; rendering is theme plus source, so changing the default restyles every diagram without an override.

| Route | Notes |
| --- | --- |
| `GET /themes` | Built-in themes (`plain`, `blueprint`, `sketchy-outline`; `builtin: true`), then yours |
| `POST /themes`, `GET/PATCH/DELETE /themes/:id` | Session needed. Another user's theme: 404. Deleting a theme a diagram uses: 409 `theme_in_use` |
| `POST /render` with `themeId` or `preamble` | Own theme, else the default; `preamble` tries raw text |

A theme can only be set on diagrams of its own format (422 otherwise). "New from template" in the library offers component, sequence and flow starters in the house style.

## Share links

Read-only links to one diagram, openable without signing in. The token is 256 random bits, URL-safe.

| Route | Notes |
| --- | --- |
| `POST/GET /diagrams/:id/shares`, `DELETE /diagrams/:id/shares/:token` | Session needed. Another user's diagram: 404 |
| `GET /public/shares/:token` | Open. `{ title }` only |
| `GET /public/shares/:token/image` | Open. The current render as an SVG with `Content-Security-Policy: sandbox` and `no-store`; the source is never returned |

Unknown, revoked or malformed tokens and deleted diagrams all give 404. The web page `/s/:token` shows the image through `<img>` (never inline SVG). `ShareDialog` (`apps/web/src/share-dialog.tsx`) creates, copies and revokes links; it takes a `diagramId`, so the app shell must mount it.
## MCP server

Claude can list, read, create, update and move diagrams over MCP (streamable HTTP) at `BASE_URL/mcp` (`BASE_URL` defaults to `http://HOST:PORT`; set it behind a proxy or domain). Tools: `list_diagrams`, `get_diagram`, `create_diagram` (optional `format`, `plantuml` by default), `update_diagram` (needs `expectedVersion`; a stale one is a tool error), `move_diagram`, `list_themes`. Source is checked by rendering it (see Rendering) and invalid source comes back as a tool error with the message.

Two ways to connect:

- **Personal access token:** Settings in the web app creates one (shown once, `dg_...`); send it as `Authorization: Bearer dg_...`. Revoke it in Settings and it gets 401 at once.
- **claude.ai connector:** add `BASE_URL/mcp` as a custom connector. It registers itself (OAuth 2.1, PKCE), then `/authorize` shows the password login and a consent page. Connectors are listed and disconnected in Settings.

A token (personal or OAuth) can call only the routes the tools use and is refused (403) on anything else, including token management. The reverse proxy must send `/mcp`, `/authorize`, `/token`, `/register` and `/.well-known/*` to the API as well as `/api/*`.
