# Layout

The repo is a pnpm monorepo.

- `apps/api` (Hono, Drizzle, Postgres): `handlers -> services -> store`. Handlers do HTTP only, services hold the rules, the store is the only code touching the data.
- `apps/web` (React, Vite, Tailwind v4): the app shell, the editor and the theme, template and settings pages.
- `packages/shared`: Zod schemas and API types shared by the API, the web app and MCP.
- `packages/mcp`: MCP tools over the REST API, mounted by the API at `/mcp`.

Also: `docs/` (these pages), `Dockerfile` and `docker-compose*.yml` (the one image for local and hosted, and the dev services), `fly.toml` and `fly.plantuml.toml` (Fly), `scripts/deploy-wizard.sh`, `.github/workflows/` (CI).

## The web app

The sidebar holds the **New** menu (diagram, folder, from template, manage templates), search (Ctrl/Cmd+K), the library tree and the collapsible **Themes** and **Templates** sections. Hover or focus a folder in the tree for `+` (new diagram in it) and `⋯` (rename, delete); a diagram has `⋯`. Drag and drop moves items.

The header of an open diagram has its title, save state, theme menu, **History** and **Share** (hosted only). The account menu at the right has dark mode, import and export, and on a hosted install also settings and sign out. The preview's toolbar has Fit, SVG and PNG.

| Route | Page |
| --- | --- |
| `/` | Empty state (a logged-out visitor on a hosted install gets the landing page) |
| `/d/:id` | A diagram in the editor |
| `/themes/:id`, `/themes/new` | Theme editor, with a live sample |
| `/templates` | List of templates |
| `/templates/:id`, `/templates/new` | Template editor |
| `/settings` | Access tokens, connectors and appearance (light, dark, system) |
| `/s/:token` | A shared diagram, no sign-in ([Share links](share-links.md)) |

Project type: `monorepo` (with the `mcp` module), hosted on Fly ([Deploy](deploy.md)).
