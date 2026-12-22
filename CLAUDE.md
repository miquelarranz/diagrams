# Diagrams

Diagram builder: React web app + Hono API + PlantUML rendering. TypeScript monorepo, same conventions as `week`. See `README.md`.

## Layout

- `apps/api` (Hono, Drizzle, Postgres), `apps/web` (React, Vite, Tailwind v4): the applications
- `packages/shared` (Zod schemas, API types). `packages/mcp` (MCP tools over the REST API).

## Commands (run from the repo root)

```sh
pnpm install      # install, sets up the pre-commit hook
pnpm lint         # Biome check
pnpm format       # Biome format --write
pnpm typecheck    # tsc in every workspace
pnpm test         # Vitest in every workspace
pnpm build        # build every workspace
pnpm dev          # Postgres + PlantUML (docker compose), then the API and the web app
```

Needs Node 26 (`.nvmrc`), pnpm 9 and Docker. Copy `.env.example` to `.env` first. Run one workspace: `pnpm --filter @diagrams/api test`.

## Layering (apps/api)

`handlers -> services -> store`. Handlers do HTTP only, services hold business rules with no HTTP or SQL, the store is the only code touching the database. Services depend on a store interface.

## Conventions

- Zod schemas live in `packages/shared`; types are inferred from them.
- Configuration comes from environment variables, validated at startup in `apps/api/src/config.ts` (a missing one fails with a clear message). List new ones in `.env.example`.
- TypeScript strict with `noUncheckedIndexedAccess`.
- Biome is the only linter and formatter. File names are kebab-case.
- Tests are required and written test-first (Vitest; integration tests on real Postgres).
- **User scoping:** every table has a `user_id` and every query is scoped by the signed-in user. A new route needs an isolation test (user B gets 404 or an empty list for user A's data).
- Conventional commits: `feat(MIQ-nn): lowercase description`.

## Definition of done

Acceptance criteria met, lint, typecheck and tests green, tests added including failure paths, docs updated (README and the relevant `CLAUDE.md`).

## Secrets

Never commit secrets or private keys. CI runs gitleaks (`.github/workflows/secret-scan.yml`, config `.gitleaks.toml`). If a secret leaks: rotate it first, then remove it. Never write the value anywhere.

## Do not

- Commit secrets. Use `.env.example` for the variable list.
- Use vendor-specific Postgres features.
- Skip or disable checks to get green.

## Auth

- `AUTH_MODE=required` (default) needs `SESSION_SECRET`; `none` is local only and the API refuses to start unless `HOST` is local. Cookie: `diagrams_session` (HttpOnly, signed, looked up against `users` on every request).
- `app.use("*", guard)` in `app.ts` protects everything registered after it. Only `/health` and `POST /auth/login` are open: register new routes after the guard and read `c.get("user")`.
- No public signup and no roles: every account comes from the `create-user` command. Create one with `pnpm --filter @diagrams/api create-user <username>` (password via `CREATE_USER_PASSWORD` or prompt). Apply migrations with `pnpm --filter @diagrams/api db:migrate`.


## Library (folders, diagrams, revisions)

- `services/library.ts` holds the rules (cycle check, delete confirm, restore); `store/library.ts` is the `LibraryStore` interface. Postgres is `store/library-pg.ts`, tests use `library-memory.ts`. A new store must pass `libraryStoreContract` (`store/library-contract.ts`); the Postgres run needs `DATABASE_URL` and applies migrations itself.
- Every store method takes `userId`. Add each new route to `isolation.test.ts`.
- Routes live in `handlers/library.ts`: 404 missing or foreign, 409 stale `expectedVersion` or non-empty folder, 422 invalid body or folder cycle (400 for an invalid `style`). History is capped by `MAX_REVISIONS`.
- `GET /search?q=` returns the user's diagrams whose title or source contains `q` (case-insensitive `ILIKE`, wildcards escaped, max `SEARCH_LIMIT`); blank `q` gives `[]`, `q` over 200 chars 422.

## Themes and templates

- A theme is plain text: a PlantUML preamble inserted after `@startuml` (`themes` table: name, `format`, `preamble`, `is_default`; one default per user and format, enforced by a partial unique index). `services/themes.ts` + `store/themes.ts` (`ThemeStore`; Postgres `themes-pg.ts`, tests `themes-memory.ts`, both pass `themes-contract.ts`). Routes `GET/POST /themes`, `GET/PATCH/DELETE /themes/:id` in `handlers/themes.ts` (in `isolation.test.ts`).
- Which theme styles a diagram: its own `themeId`, else the user's default for its format, else none. `POST /render` and the public share image apply this server-side (`ThemeService.preambleFor`), so changing the default restyles every diagram without an override. `POST /render` also takes a raw `preamble` (used by the themes sample); it wins.
- A diagram's theme must be the user's own and of the diagram's format (422 `invalid_theme`). Deleting a theme that diagrams use is refused (409 `theme_in_use`); restoring a revision whose theme was deleted drops the theme.
- Visual style settings are `packages/shared/src/style.ts` (`PLANTUML_STYLE_SETTINGS`, data only; `styleSchema`; fonts limited to the DejaVu ones both renderer images have). `style-plantuml.ts`: `buildPreamble(style, kept)` writes the `skinparam` lines between `' visual style start` / `end`, after the kept text; `parsePreamble` reads them back, adopting plain top-level lines that name a setting's first param (not the accent). In PlantUML a later line wins, so per-type settings are written after the shared ones. Database and queue participants are not covered by the sequence colors (their param names also style component diagrams).
- A diagram also keeps its own `style` (`styleSchema`; `diagrams.style` and `diagram_revisions.style` JSON, `{}` when unset; in local mode in `.diagrams/index.json`). A save with `style` replaces it and raises the version, restore brings it back, and an invalid one is 400 (other invalid bodies are 422). The final preamble is theme text, then the style block (`RenderService.render` appends `req.style`, so the style wins; a preamble with a marked style block, the diagram's or one saved in its theme, goes after the first `@start` line or at the top, `render/preamble.ts`, shared with export, while other theme text needs the source to open with `@start`): `POST /render` takes an optional `style` (the web preview sends the diagram's; a raw `preamble` wins over it) and the public share image passes the stored one. Zip export writes the marked block after `@startuml` (after `!theme`), import turns it back into `style`; a block a style cannot express stays in the source.
- Starter templates (component, sequence, flow, in the `diagram-builder` house style) are in `packages/shared/src/templates.ts`; the library tree's template select creates a diagram from one.
- User templates (`templates` table: name, format, title, source) are stored like themes: `TemplateStore` (`store/templates.ts`; Postgres `templates-pg.ts`, tests `templates-memory.ts`, local mode `templates-fs.ts` with one JSON file per template in `.diagrams/templates/`; all pass `templates-contract.ts`). Schemas are in `packages/shared/src/user-templates.ts`. Names are unique per user, case-insensitive after trimming (unique index on `lower(btrim(name))`); a clash throws `DuplicateTemplateNameError`.
- Template routes `GET/POST /templates`, `GET/PATCH/DELETE /templates/:id` (`handlers/templates.ts`, `services/templates.ts`, in `isolation.test.ts`; only `GET /templates` is in `MCP_ROUTES`, for the `list_templates` tool). `list` returns the built-in `STARTER_TEMPLATES` (`builtin: true`) first, then the user's. A built-in on PATCH/DELETE is 404 (it is not in the store, as with built-in themes); a duplicate name is 409 `duplicate_template_name`.

## Local mode (filesystem store)

- `STORAGE=filesystem` + `DATA_DIR=<folder>` + `AUTH_MODE=none` runs with no database (`config.ts` enforces the combination). `server.ts` `createBackend` picks the stores; share links are not mounted in this mode.
- `store/library-fs.ts` (`createFsLibraryStore(root, ownerId)`) and `store/themes-fs.ts` pass the same contracts. Folders are directories, a diagram is `<folder>/<title>.puml` (duplicate titles get ` (2)`); ids, versions and per-diagram theme id and style live in `.diagrams/index.json`, revisions in `.diagrams/history/<id>/`, themes in `.diagrams/themes/<id>.json`. Files added, removed or edited outside the app are picked up on the next call (an outside edit is a new version). Dot-entries and symlinks are ignored.
- `store/fs-vault.ts` is the only place that builds paths: `assertSafeName` refuses separators, `..`, leading dots and control characters (`InvalidNameError`, 422 `invalid_name` via the service), `insideOf` keeps every path in the data folder. The owner id's data is the folder itself; other ids get `.diagrams/users/<id>/files`.

- Docker (`Dockerfile`, `docker-entrypoint.sh`, `docker-compose.local.yml`): one image with the built web app (`WEB_DIR`, served by `web-endpoint.ts` `withWeb`: `/api/*` is the API with the prefix stripped, `/mcp`, OAuth paths and `/health` go to the API, other GETs get a file or `index.html`), the API in local mode and PlantUML (picoweb on 127.0.0.1:8081, started by the entrypoint). `IN_CONTAINER=true` is the only way local mode may bind a non-local `HOST`; the run command must publish on `127.0.0.1`. `GET /health` reports `mode: "local"` and the web app hides sign-out and settings then; `/mcp` takes requests with no token in this mode (`anonymous` in `withMcp`).

## Live events

- `events.ts` is an in-process, per-user `EventBus`; `createLibraryService(store, events)` publishes `{type: diagram|folder, action, id, version?}` after every successful write (agent or UI alike). `GET /events` (`handlers/events.ts`, behind the guard) streams them as SSE (`ready` on connect, `change` per event, a ping every 25 s). One process only: a multi-instance deploy needs a shared bus. Add new write paths to the service so they emit.
- Web: `live.ts` `useLiveEvents` (mounted in the shell) refreshes the tree queries on each change and on reconnect; open editors listen with `onLiveChange`. An update to the open diagram applies at once, or raises the conflict banner when there are unsaved local edits (nothing is overwritten).
- `watcher.ts` (`watchDataDir`, started by `server.ts` in local mode only) watches `DATA_DIR` recursively (`fs.watch`, dot entries ignored), debounces 150 ms, re-lists the library (which is what syncs the index) and publishes the difference (`watcher-diff.ts`, pure) on the event bus, so outside edits, new and deleted files reach the browser like agent writes. The web editor applies an outside edit, shows the conflict banner when there are unsaved edits (nothing is overwritten), and shows a notice when its diagram was deleted.

## Share links

- `services/shares.ts` + `store/shares.ts` (`ShareStore`; Postgres `shares-pg.ts`, tests `shares-memory.ts`, both pass `shares-contract.ts`). `handlers/shares.ts`: owner routes sit behind the guard; `/public/shares/*` is registered before it and is the only unauthenticated read of diagram data. `resolve(token)` is the single entry: keep it returning one diagram and never the source or folder.
- Add new owner routes to `isolation.test.ts`.
## MCP and tokens

- `packages/mcp` has `DiagramsClient` (the only HTTP code, calls the REST API as the token's user), `createServer` (tools; failures are `isError` results, never thrown) and `createHttpHandler` (stateless streamable HTTP, bearer token checked with `GET /auth/me`). `apps/api/src/mcp-endpoint.ts` mounts it at `/mcp` calling the API in-process; `oauth-endpoint.ts` mounts the OAuth endpoints (`/.well-known/*`, `/register`, `/authorize`, `/token`) in front of the API. Both wrap `createApp` in `server.ts` and `test-app.ts`.
- Tokens are `dg_...` (OAuth ones `dg_oa_`/`dg_or_`), only SHA-256 hashes are stored. `requireAuth` gives a bearer token the `mcp` scope: only the routes in `MCP_ROUTES` (`handlers/require-auth.ts`), 403 elsewhere, 401 when invalid or revoked. A new tool route must be added there.
- `/authorize` shows the password login itself (shares the login rate limiter with `POST /auth/login`), then consent.
- Source checks (`render/validator.ts`) render through the `RenderService` and let source through when the renderer is down. Themes are `THEMES` in `@diagrams/shared`; `server.ts` hands them to the render service as `!theme <id>` preambles. A new diagram format needs: `diagramFormatSchema`, the validator and the tool descriptions.
- `oauth_clients` has no `user_id` (any client may register); every other new table has one.

## Web app shell (apps/web)

- `logo.tsx`: `LogoMark`, `LogoIcon` (white mark on Cobalt) and `Logo` (icon + wordmark), used in the header and public pages; favicon/touch icons are in `public/` and linked from `index.html`.
- `app.tsx` is the shell (272 px sidebar with the library tree; main area with a 60 px header holding the account menu); `library-tree.tsx` is the folder/diagram tree on React Query (22 px indent with guides, child count on collapsed folders; hover or focus shows `+` (new diagram in the folder) and `⋯` (Rename, Delete); deletes go through `ConfirmDialog`, including the non-empty folder case and a stale `folder_not_empty` 409; drag and drop move with a ring on the target, a "Move to …" label and a root drop zone; root-level creation is the New button's job, passed in as `creating`); `tree.ts` holds the pure tree logic; `api.ts` the typed API calls.
- Colours are CSS variables in `index.css` (redesign tokens); dark mode is a `.dark` class on `<html>` (`theme.ts`); dark values are the designed palette (`docs/ui-redesign` "Dark mode", checked by `dark-tokens.test.ts`). Use `accent-fg` (not `accent`) for accent text, icons and rings, `bg-accent` only for fills; `ink-2`, `hover`, `selected`, `scrim` are extra tokens. Rendered diagrams sit on `bg-paper`, which stays light in dark mode (PlantUML output is drawn for light paper). The CodeMirror theme in `source-editor.tsx` reads the CSS variables. Use the `canvas`, `sidebar`, `card`, `ink`, `muted`, `line`, `accent`, `accent-soft`, `folder`, `success`, `danger` Tailwind colours and the radius and shadow tokens. Font is Inter, self-hosted (`@fontsource-variable/inter`); no serif, no heading font. `muted` is `#5f6672` (spec `#6b7280` is under 4.5:1 on canvas).
- `ui/` holds the shared building blocks (import from `./ui`): `Icon` (19 spec icons plus `code`, `reset` and `menu`, decorative by default), `Button`/`IconButton` (needs `label`), `Chip`, `Badge`, `Field` + `inputClass`, `Toggle` (switch), `Slider` (needs `label`), `Segmented`, `Card` (uppercase label bar), `Menu`/`MenuItem`/`MenuCheckItem`/`MenuLabel`/`MenuSeparator`, `Select`/`SelectItem`, `Dialog`, `ConfirmDialog` (use for every delete and revoke, never `window.confirm`), `Tooltip` (needs `TooltipProvider`), `ToastHost` + `useToast()` (mount `ToastHost` once), `Avatar`, `Collapsible`, `Separator`. `BottomSheet` (`bottom-sheet.tsx`, on Radix Dialog): slides up from the bottom with a drag handle (a slider: arrows, Home, End). `snapPoints` are fractions of the visual viewport (up to 1) or pixels (above 1), with `defaultSnap`, or `snap`/`onSnapChange` when controlled; it sits above the on-screen keyboard; `onHeightChange` reports how much of the window's bottom it covers; `title` is only the accessible name. Modal (default) dims the page and closes on Escape, scrim tap or a swipe below the lowest snap; `modal={false}` leaves the page usable, never takes focus, and closes only on Escape outside a text field or by the caller. All are Radix Primitives styled with tokens only; never hand-write keyboard or focus code where Radix covers it.
- `settings-page.tsx` renders `/settings` inside the shell: left menu, cards for access tokens (new token shown once with Copy; revoke asks to confirm), connectors, and Appearance (Light, Dark, System). `theme.ts` keeps one shared preference store (`useTheme`: `preference`, `dark`, `setPreference`, `toggle`); `diagrams_theme` holds `light` or `dark`, nothing stored means System, which follows `prefers-color-scheme` live. The account menu switch toggles light and dark.
- `new-menu.tsx`: `NewMenu` (sidebar New button: New diagram / New folder show an inline name field at the top of the tree, From template lists the templates (`GET /templates`, built-in and own) and creates a root diagram with the template's title and source, Manage templates… goes to `/templates`) with the search icon button beside it, `EmptyState` (shown at `/` and for an unknown diagram; New diagram and From template actions) and `TemplatesSection` (the `/templates` route; lists built-in and own templates, each linking to its page).
- Phones (below 768 px): `use-mobile.ts` `useIsMobile` (same line as Tailwind's `max-md:`) swaps the sidebar for `ui/drawer.tsx` (Radix Dialog; New, search, tree, docks, and the account row, `AccountMenu row`), opened from the header's menu button and closed by any choice made in it. The editor header becomes title over save state, Share and a "More actions" menu (Customize, History, themes); SVG and PNG download are in that menu. Put new header actions there too. Desktop must not change: style phones with `max-md:` (or branch on the hooks), with 44 px tap targets. Folder collapse state lives in the shell so it survives the drawer. The search palette is full-screen there and sized to the visual viewport (`use-visual-viewport.ts`), so it stays above the keyboard; names typed by users need `break-words` so no page scrolls sideways. The theme and template editors stack on a phone: `mobile-header.tsx` (`MobileHeader`: name, save state, Save or Duplicate, a More actions menu with Delete and New diagram from this) goes into the shell header, the sample or preview stays at the top (CSS `order`, the DOM is the desktop's), Details is a collapsed row that opens on a name or title error, and the controls or source scroll in their own card. The theme editor's Style card sets `data-touch` on a phone, like the Customize sheet.
- Phone editor (`useSheetEditor`: below 768 px, or a short touch screen, i.e. a phone held sideways, so rotating keeps the sheet; the shell stays desktop there): the diagram fills the editor in `pan-zoom.tsx` (fitted in both directions; drag and pinch; Fit goes back) with Theme, Customize, History and Fit floating on it (`DiagramTools`), and the source is in `code-sheet.tsx`, a non-modal `BottomSheet` (peek with the first line and Edit, half, full). Half is never under 150 px, so that with the keyboard open on a sideways phone a line of source and the symbol keys stay above it. The editor keeps the snap point, pads itself by the sheet's `onHeightChange`, and at full shows the conflict and deleted notices inside the sheet. Customize puts the code sheet away: it (`CustomizePanel` with `onSheetHeight`) is its own non-modal `BottomSheet` (snaps 0.4 and 0.68, never full) with a fixed header and footer, the floating tools hidden and the diagram kept above it. On a short touch screen (a phone held sideways) a sheet would hide the diagram, so it stays a card beside it. Both have `data-touch` there: style touch-size rows with `in-data-touch:` in `style-panel.tsx` / `style-controls.tsx`, not `max-md:`, which misses a phone held sideways. History (`HistorySheet`) and Share (`ShareDialog`) are modal `BottomSheet`s (`useSheetEditor`, sideways phones too), sharing their content with the desktop card and dialog; the code sheet stays behind them, and History shows the conflict and deleted notices itself (the Customize sheet leaves them on the page). Sheets with a title row use `SheetHeader`; modal ones `SHEET_SNAP_POINTS`, and `SHEET_HEIGHT` is the usual height. Real keyboard behaviour can only be checked on a real phone.
- `source-editor.tsx` on touch screens (`useIsTouch`, `pointer: coarse`): 16 px text so iOS does not zoom on focus, and while focused a row of symbol keys (`[ ]` wraps the selection, `-->`, `:`, `"`, `#`) under the text. The keys cancel `mousedown` so the keyboard stays open. Where the keyboard covers the editor (template page, tablets) it pads itself by the covered height, so the row stays above the keyboard. Auto-capitalise, auto-correct, autocomplete and spellcheck are off everywhere.
- `docks.tsx`: Themes and Templates sections pinned under the tree (collapsed by default, open state in localStorage `diagrams:dock:<themes|templates>`). Themes come from `GET /themes` (`builtin` flag splits the groups); Templates come from `GET /templates` (built-in first, then the user's). Items navigate to `/themes/:id`, `/templates/:id`, `/themes/new`, `/templates/new`.
- `template-page.tsx`: `/templates/:id` edits a template with an explicit Save (name, title, source; "Unsaved changes" state; a 409 shows "A template with this name already exists" on the Name field). Built-ins are read-only with Duplicate (`<name> copy`, then `copy 2`…). "New diagram from this" creates a diagram from what is on screen without saving the template; Delete asks first. `/templates/new` creates "New template" (numbered when taken) and replaces itself with its page. It reports unsaved edits with `useUnsavedGuard` (the shell asks before leaving); "New diagram from this" asks first when there are unsaved edits.
- `search-palette.tsx` is the Ctrl/Cmd+K `cmdk` search over `/search` (debounced); each result shows the title (match highlighted) and its folder path (from the folders query), the footer has key hints and the result count; picking a result selects the diagram. `share-dialog.tsx` is a `Dialog` (links, copy, create, close) with a `ConfirmDialog` before revoking.
- `diagram-editor.tsx` is the live editor (mount with `key={id}`): `source-editor.tsx` (CodeMirror 6, light PlantUML colouring from `--code-*` tokens) in a Source card, the inline SVG from `POST /render` in a Preview card (see Click to style). Its header (title, save state in a polite live region, Theme menu, History, Share) is portalled into the shell header through `EditorShellContext` (`headerSlot`, `local` hides Share, `onEditThemes` goes to `/themes`, a route that does not exist yet). The Theme menu lists Default (shows the user's default theme name or None), built-in themes, then the user's own, for the diagram's format. Typing debounces render (400 ms) and save (800 ms). `draft.ts` keeps unsaved text in localStorage (`diagrams:draft:<id>`) until a save succeeds. A render error keeps the last good preview, but the Preview card's toolbar (`preview-toolbar.tsx`: Fit, SVG, PNG; helpers in `preview-export.ts`) is disabled then, so a stale image is never downloaded. Downloads are named after the diagram's title; the PNG is the SVG rasterised in the browser at 2x on white. A failed save retries every 4 s; a 409 stops saving and shows a banner (reload theirs, or keep mine, which adopts the server version and saves over it). `history-panel.tsx` is a third `Card` listing revisions (a "Current" pill on the open version, Restore on the others; a normal save). Tests replace CodeMirror with `test-source-editor.tsx`.

- Routing is path based with wouter (`app.tsx`): `/d/:id` opens a diagram (an unknown or foreign id shows the empty state), `/settings`, `/` empty state; the open diagram comes from the URL, folder expansion is not in it. `/themes/:id` is `theme-page.tsx` (explicit Save; a Style card with Visual and Code tabs over the one preamble string; live sample with a Component/Sequence/Flow switch (`theme-sample.tsx`, `POST /render` with `preamble`), built-ins read-only with Duplicate, "Used by N" counted in the browser from `GET /diagrams`); `/themes/new` creates a theme and opens it. A page with unsaved edits calls `useUnsavedGuard(dirty)` (`unsaved.tsx`): the shell's `navigate` then asks before leaving. `/templates`, `/templates/new` and `/templates/:id` are routes there too; add new pages the same way. Setting a built-in theme as default is not supported by the API yet (PATCH on a built-in is 404; the page shows the error). The server already returns `index.html` for unknown paths.

## Visual style editor

- `customize-panel.tsx` (the editor's Customize card, header button with a change count; it shares the slot beside the preview with History) edits the diagram's own `style`, which `diagram-editor.tsx` previews and autosaves like source edits. It gives `StylePanel` a `base` (the applied theme's `parsePreamble(...).style`): unset rows then show the value underneath, tagged Theme or Default, and set rows a dot and a reset arrow. While the preview has a render error the pickers are disabled.
- `style-panel.tsx` (`StylePanel`, `SettingRow`: groups, per-type fold-outs) and `style-controls.tsx` (`StyleRow`, `ColorRow` and the font, stepper, slider and switch controls) edit a `Style` and know nothing about themes; reuse them for any other style editor. A picker writes `buildPreamble(style, kept)` from `parsePreamble`, so only the marked block changes, after recognised hand-written lines are adopted into it.
- Customize's "Save as theme…" (`save-theme-dialog.tsx`, `saveAsTheme` in `diagram-editor.tsx`) creates a theme whose text is `buildPreamble(style, currentThemeText)`, the same preamble the server composes, then saves the diagram with that theme and `{}` style. The unique name (ignoring case) is checked in the browser only; the API allows duplicate theme names.

## Click to style

- `inline-diagram.tsx` puts the rendered SVG in the page, always through `sanitize-svg.ts` (DOMPurify: no scripts, handlers, `<style>`, `foreignObject` or outside references; the source may be an agent's). Never insert PlantUML output without it. Components are `g.entity` buttons; `element-popover.tsx` is the popover on the dashed frame.
- "This element" writes an inline color (`#fill;line:x;text:y`) on the element's source line (`element-source.ts`; an element only named on a link gets a declaration after that link). "All components" edits the diagram's `style` (`componentFill/Border/Text`; corners are `cornerRadius`, which rounds every shape, as PlantUML has no inline corners).
- The line comes from the SVG's `data-source-line` (`RenderService` takes the preamble lines off it) and must name the element, else the popover says "Edit this one in the source". PlantUML versions differ: names are in `data-qualified-name` or `data-entity`, and activity diagrams name nothing. Only components and interfaces are supported; a click on anything else opens Customize.

## Zip import and export

- `GET /export.zip` and `POST /import` (multipart field `file`) live in `handlers/transfer.ts`; the rules are in `services/transfer.ts` (fflate). Export writes `<folders>/<title>.puml` (extension from `FORMAT_EXTENSIONS` in shared), with `!theme <id>` after `@startuml` when the diagram has a theme; import strips it back into `themeId`.
- Import reads the format from the extension, ignores unknown ones, skips a diagram whose folder and title already exist (so a second import adds nothing), and refuses the whole zip for traversal names (422) or over `MAX_ZIP_BYTES`, `MAX_UNPACKED_BYTES`, `MAX_ENTRIES` or `MAX_SOURCE_LENGTH` per file (413). Limits are checked on the zip directory before inflating. Per-user caps (`LimitError`) still apply: 422 `limit_exceeded`, with what was created before it kept. Bearer tokens are not allowed on these routes (not in `MCP_ROUTES`).
- UI: `account-menu.tsx` (avatar menu: dark mode, settings, import, export, sign out). Import reports through a toast (`ToastHost` wraps the shell); in local mode only dark mode, import and export show.

- `landing-page.tsx` is the public page at `/` for a logged-out visitor (Sign in shows the login; Request access is a mailto to the address set in that file). Images are demo-only SVGs in `public/landing`. `login-page.tsx` and `shared-page.tsx` share the `logo.tsx` mark and the card/field tokens; the shared page shows only the title and image, with "Not found" (404) and "Could not load the diagram" (network/other) in the same layout.

## Deploy

- Fly, two apps: `fly.toml` (`diagrams-api`: API + web, the one `Dockerfile` switched to hosted mode by env, release command runs migrations) and `fly.plantuml.toml` (`diagrams-plantuml`: private, deployed with `--no-public-ips`; never give it a public service). `docker-entrypoint.sh` skips the bundled PlantUML when `START_PLANTUML=false`. Runbook: `docs/deploy.md`; first deploy is `scripts/deploy-wizard.sh` (human-driven; never run it from an agent). Fly's daily backups are the only copy of the data.
