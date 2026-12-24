# Layout

The repo is a pnpm monorepo.

- `apps/api` (Hono, Drizzle, Postgres): `handlers -> services -> store`. Handlers do HTTP only, services hold the rules, the store is the only code touching the data.
- `apps/web` (React, Vite, Tailwind v4): the app shell, the editor and the theme, template and settings pages. It also draws Mermaid diagrams; PlantUML is drawn by a server ([Rendering](rendering.md#where-a-diagram-is-drawn)).
- `packages/shared`: Zod schemas and API types shared by the API, the web app and MCP.
- `packages/mcp`: MCP tools over the REST API, mounted by the API at `/mcp`.

Also: `docs/` (these pages), `Dockerfile` and `docker-compose*.yml` (the one image for local and hosted, and the dev services), `fly.toml` and `fly.plantuml.toml` (Fly), `scripts/deploy-wizard.sh`, `.github/workflows/` (CI).

## The web app

The app has two layouts. The line between them is **768 px**: below it is the phone layout, from 768 px up the desktop layout (`apps/web/src/use-mobile.ts`, the same line as Tailwind's `max-md:`). One exception: on a short touch screen (at most 500 px high, so a phone held sideways) the diagram editor keeps its phone editor (diagram, code sheet and bottom sheets), while the shell around it stays desktop.

### Desktop (768 px and up)

The sidebar holds the **New** menu (diagram, folder, from template, manage templates), search (Ctrl/Cmd+K), the library tree and the collapsible **Themes** and **Templates** sections. Hover or focus a folder in the tree for `+` (new diagram in it) and `⋯` (rename, delete); a diagram has `⋯`. Drag and drop moves items.

**Formats.** The **New** menu has a row for PlantUML and one for Mermaid, and From template has a switch between them. `+` on a folder uses the format of the last diagram you created. Once you have a Mermaid diagram, the tree, search results and history show each diagram's format.

![The New menu open, with a PlantUML row and a Mermaid row under New diagram](screenshots/new-menu-formats.png)

![A Mermaid flowchart in the editor with the Customize panel open](screenshots/editor-mermaid-customize.png)

The header of an open diagram has its title, save state, theme menu, **History** and **Share** (hosted only). The account menu at the right has dark mode, import and export, and on a hosted install also settings and sign out. The preview's toolbar has Fit, SVG and PNG, plus Copy image for Mermaid. The source and the preview sit side by side, and Customize and History open as a card beside them.

### Phone (below 768 px)

**Drawer.** The sidebar is replaced by a drawer, opened from the menu button in the header. It holds New, search, the library tree, the Themes and Templates sections and the account row. A choice made in it closes it.

**Header.** An open diagram shows its title over the save state, Share (hosted only) and a **More actions** menu with Customize, History, themes and the SVG and PNG downloads (and Copy image for Mermaid). On a phone, New opens a sheet with one format switch for the blank diagram and the templates.

**Editor.** The diagram fills the editor: drag to pan, pinch to zoom, Fit to go back. Theme, Customize, History and Fit float on it. The source is in the **code sheet**, a sheet at the bottom that leaves the diagram usable. Its handle moves it between three heights:

- **Peek:** the first line of the source and an **Edit** button.
- **Half:** the source editor under the diagram. Edit opens it here; while the editor is focused on a touch screen, a row of symbol keys for the diagram's format sits under the text.
- **Full:** the source only, with any conflict or deleted notice.

| Peek | Half |
| --- | --- |
| ![The phone editor with a Mermaid diagram and the code sheet at peek](screenshots/editor-phone-peek.png) | ![The phone editor with the code sheet half open](screenshots/editor-phone-half.png) |

**Bottom sheets.** The editor's other panels also slide up from the bottom:

- **Customize** takes the code sheet's place, at two heights (never full), and leaves the diagram visible above it. On a phone held sideways it is a card beside the diagram instead.
- **History** and **Share** open over a dimmed page; Escape, a tap outside or a swipe down closes them.

**Other pages.** The theme and template editors stack: the sample or preview on top, Details as a collapsed row, then the controls or source, with Save (or Duplicate) and a More actions menu in the header. Search is full screen.

### Routes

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
