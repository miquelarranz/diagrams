# UI redesign

The approved redesign of the web app (`apps/web`), plus the small backend changes it needs. This page is the spec: every section ends with acceptance criteria and names the design file that defines it. Break it into tickets from here.

- **Live canvas** (private to the owner, page "Final design"): https://claude.ai/artifact/Xqmq4zdcYnXryjmqLmS2cU
- **`designs/*.html`**: one self-contained HTML file per screen. Open them in a browser. All sizes, colors, spacing and icon paths are inline styles, so they are the source of truth for exact values.
- **`screens/*.png`**: the same screens rendered at 1280x820, for a quick look.

When a design and this page disagree, this page wins (see [Where the design differs from the app](#where-the-design-differs-from-the-app)).

## Screens

| # | Screen | Design | Notes |
| --- | --- | --- | --- |
| 01 | Editor, folder hover | [designs/01-editor.html](designs/01-editor.html), [png](screens/01-editor.png) | The default shell. Hover shows `+` and `⋯` on a folder |
| 02 | New menu | [02](designs/02-new-menu.html), [png](screens/02-new-menu.png) | New diagram, New folder, From template, Manage templates |
| 03 | Drag to move, Templates expanded | [03](designs/03-move-and-docks.html), [png](screens/03-move-and-docks.png) | Drop target outline, ghost row, dock grows upward |
| 04 | Theme selector | [04](designs/04-theme-selector.html), [png](screens/04-theme-selector.png) | Which theme styles this diagram |
| 05 | Account menu | [05](designs/05-account-menu.html), [png](screens/05-account-menu.png) | Dark mode, Settings, Import, Export, Sign out |
| 06 | History | [06](designs/06-history.html), [png](screens/06-history.png) | Third card beside Source and Preview |
| 07 | Share dialog | [07](designs/07-share-dialog.html), [png](screens/07-share-dialog.png) | |
| 08 | Search palette | [08](designs/08-search.html), [png](screens/08-search.png) | Ctrl/Cmd+K |
| 09 | Empty state | [09](designs/09-empty-state.html), [png](screens/09-empty-state.png) | No diagram open |
| 10 | Theme editor | [10](designs/10-theme-editor.html), [png](screens/10-theme-editor.png) | Details strip, preamble, live sample |
| 11 | Template editor | [11](designs/11-template-editor.html), [png](screens/11-template-editor.png) | |
| 12 | Settings | [12](designs/12-settings.html), [png](screens/12-settings.png) | Tokens, connectors, appearance. No invites |
| 13 | Landing | [13](designs/13-landing.html), [png](screens/13-landing.png) | Signed out, path `/` |
| 14 | Sign in | [14](designs/14-sign-in.html), [png](screens/14-sign-in.png) | |
| 15 | Shared diagram | [15](designs/15-shared-diagram.html), [png](screens/15-shared-diagram.png) | Public `/s/:token` |
| 16 | Brand and tokens | [16](designs/16-brand-and-tokens.html), [png](screens/16-brand-and-tokens.png) | Logo, colors, type, shape |

Dark mode designs (see [Dark mode](#dark-mode)), in `designs/dark/` and `screens/dark/` with the same file names:

| # | Screen | Design |
| --- | --- | --- |
| 01 | Editor, folder hover | [designs/dark/01-editor.html](designs/dark/01-editor.html), [png](screens/dark/01-editor.png) |
| 02 | New menu | [02](designs/dark/02-new-menu.html), [png](screens/dark/02-new-menu.png) |
| 05 | Account menu (Dark mode switch on) | [05](designs/dark/05-account-menu.html), [png](screens/dark/05-account-menu.png) |
| 07 | Share dialog (the dialog pattern) | [07](designs/dark/07-share-dialog.html), [png](screens/dark/07-share-dialog.png) |
| 10 | Theme editor | [10](designs/dark/10-theme-editor.html), [png](screens/dark/10-theme-editor.png) |
| 12 | Settings (Appearance on Dark) | [12](designs/dark/12-settings.html), [png](screens/dark/12-settings.png) |
| 13 | Landing | [13](designs/dark/13-landing.html), [png](screens/dark/13-landing.png) |
| 14 | Sign in | [14](designs/dark/14-sign-in.html), [png](screens/dark/14-sign-in.png) |
| 17 | Dark tokens and preview decision | [17](designs/dark/17-dark-tokens.html), [png](screens/dark/17-dark-tokens.png) |

## Decisions already made

- Style: light, warm canvas, white cards, **Cobalt** accent `#2563eb`, **Inter**, outline **branch** logo.
- Layout: one sidebar (folder tree as the main navigation, **Themes** and **Templates** docked at the bottom), one header (title and save state on the left, actions and account menu on the right). No Library heading, no breadcrumb.
- Themes and Templates are navigation in the sidebar; selecting one opens its editor page in the main area. The theme selector in a diagram's header is separate: it sets that diagram's own theme.
- **Invites are removed** from the product (UI and API). Accounts come from the `create-user` CLI only.
- **Routing is added.** Path based URLs: `/d/:id` (diagram), `/themes/:id`, `/templates/:id`, `/settings`, and `/` for the empty state. Use [wouter](https://github.com/molefrog/wouter) (tiny, hooks based, no data router needed). The existing fallback in `web-endpoint.ts` (other GETs get `index.html`) already serves these paths; `/s/:token`, and the signed-out landing and sign-in, keep working as they do now.
- **Radix Primitives for every component that has one**, styled only with our tokens. We do not use Radix Themes (its own styled look would fight the custom design). One rule: if Radix has a primitive for it, use it; hand-rolled keyboard or focus code is a review failure.

  | UI | Primitive |
  | --- | --- |
  | New menu, account menu, `⋯` menus, diagram and folder actions | `react-dropdown-menu` |
  | Header theme selector, Format select | `react-select` |
  | Share dialog, search palette shell | `react-dialog` (`cmdk` for the search list) |
  | Delete and revoke confirmations (replace `window.confirm`) | `react-alert-dialog` |
  | "Default for new diagrams", Dark mode switch | `react-switch` |
  | Light / Dark / System | `react-toggle-group` |
  | Hover hints ("New diagram in Product") | `react-tooltip` |
  | Import result and errors, copy confirmations | `react-toast` |
  | Themes and Templates docks, Details strip | `react-collapsible` |
  | Form labels | `react-label` |
  | Dividers | `react-separator` |
  | Avatar with initials fallback | `react-avatar` |
  | Sidebar tree scrolling | native scroll (no primitive needed) |

- Dark mode stays (account menu switch, Settings > Appearance). Its palette is designed: see [Dark mode](#dark-mode).

## Where the design differs from the app

The mockups use sample data. Where reality differs, follow this list.

- **Built-in themes are `Plain`, `Blueprint`, `Sketchy outline`** (PlantUML `!theme` lines, `builtin: true`). They cannot be edited or deleted. The theme editor mockup shows a *custom* theme ("Brand blue"). For a built-in, show the same page read-only (preamble not editable, no Delete, no default switch change of the preamble) with a **Duplicate** button that creates an editable copy. "Default for new diagrams" can still be toggled on a built-in (the app already supports a default per user and format).
- **Header theme selector label.** "Default" in the button means "the user's default theme" and the list shows its name on the right ("Brand blue" in the mock); with no default set it reads "None". Options: Default, then the built-in themes, then the user's own. Only themes of the diagram's format are listed. This is the existing `themeId` behavior: its own theme, else the default for its format, else none.
- **Search results** show title and folder path (computed on the client from the folders list). The mock does not show source snippets because `GET /search` returns `DiagramSummary` only. Matches inside source still return the diagram.
- **Share dialog.** The mock has a close "x" and a Close button; the existing dialog's behavior (list, create, copy, revoke) is unchanged. The public page knows only the diagram **title** (by design), so it must not show owner or dates.
- **Save states.** Mock 01 shows only "Saved". Keep all existing states and style them in the same slot: `Saving…`, `Unsaved changes`, `Save failed, retrying…`, `Conflict` (with the existing "Reload theirs / Keep mine" banner) and the "deleted outside the app" banner. Restyle those banners as inline notices above the cards.
- **Local mode** (`GET /health` says `mode: "local"`): hide Settings, Sign out and the user name in the account menu (leaving Dark mode, Import, Export), and keep hiding Share (share links are not mounted there). The avatar shows a neutral initial.
- **Avatar initials** come from the username (first two letters, uppercase).
- **Share icon** is a link-out arrow, different from the logo on purpose (the logo mark looks like the usual "share" glyph).
- **Preview toolbar** (Fit, SVG, PNG) is new. SVG is the blob the app already fetches; PNG is rasterized in the browser. Fit is the default scaling.
- **Folder counts** in the tree are the number of direct children, shown only on collapsed folders.
- **Mermaid** is not supported yet (`diagramFormatSchema` has only `plantuml`). The Format select is a select with one option, so it is ready; do not add Mermaid.
- **Landing images** are the existing `/landing/*.svg` assets, not the placeholder preview used in the mock. Landing copy changed: headline "Write diagrams as text. See them drawn as you type." and sub line "Organise, share and edit them with Claude."; capabilities list unchanged.
- **Sign in** gets a "Request access" link (the existing `mailto:` from the landing page) in place of the removed invite flow.

## Design tokens

Define as CSS variables in `apps/web/src/index.css` and map them in `@theme inline` (Tailwind v4), replacing the current `--bg --fg --muted --rule --accent` set and the Newsreader heading font. Dark values are in [Dark mode](#dark-mode).

| Token | Light | Use |
| --- | --- | --- |
| `accent` | `#2563eb` | Buttons, selection icon, links, focus ring |
| `accent-soft` | `#e8efff` | Drop target, badges, callouts, current-item pill |
| `ink` | `#1f2328` | Text |
| `muted` | `#6b7280` | Secondary text, icons (check contrast on `canvas` and `sidebar`) |
| `sidebar` | `#f6f5f2` | Sidebar background |
| `canvas` | `#efede8` | Behind the cards |
| `card` | `#ffffff` | Cards, menus, dialogs, selected row |
| `line` | `#e6e4df` | Borders and dividers (`#f0eee9` inside cards) |
| `folder` | `#d9a441` | Folder icons |
| `success` | `#15803d` | "Saved" |
| `danger` | `#b42318` | Delete, revoke |

- **Font**: Inter (variable), self-hosted with `@fontsource-variable/inter` (do not load from Google Fonts). Remove `@fontsource-variable/newsreader`. Code: system monospace 13px / 22px line height.
- **Type scale**: page title 18 / 650, body 13.5 / 450, small 12 to 12.5, section label 11.5 / 650 uppercase with 6% letter spacing, landing hero 52 / 700.
- **Radius**: rows 7, buttons and fields 8 to 9, cards 14, menus 12, dialogs 16, pills 99.
- **Shadow**: card `0 1px 2px rgba(20,20,30,.04)`; menu `0 12px 32px rgba(20,20,30,.15)`; dialog `0 24px 64px rgba(20,22,30,.28)` over a `rgba(20,22,30,.30)` scrim.
- **Sizes**: sidebar 272 wide; tree row 30 high, indent 22 per level, chevron column 16; header 60 high; cards gap 16, page padding 24; dock header row 36.
- **Selected tree row**: white background, 1px `line` ring, faint shadow, ink text weight 600, accent icon. Hover row: `#ebe8e1`. Drop target: `#eceaff` with a 1.5px accent ring.

Icons are 16px stroke icons (stroke 1.5, round caps and joins, `currentColor`); the exact paths are in [Appendix: icons](#appendix-icons).

## Dark mode

Same structure (sidebar, canvas, cards) and the same Cobalt accent; the warm light neutrals become cool near-blacks. Designs: `designs/dark/*.html` (see the Screens section); the token sheet is [17](designs/dark/17-dark-tokens.html). Dark is the `.dark` class on `<html>` (`theme.ts`); define the dark values under `.dark` in `index.css`.

### Dark token values

| Token | Light | Dark | Reasoning |
| --- | --- | --- | --- |
| `accent` | `#2563eb` | `#2563eb` | Fills only (buttons, switch on, logo tile). White text on it is 5.2:1 in both modes |
| `accent-fg` (new) | `#2563eb` | `#7ca6ff` | Accent used as text, link, icon, selected-row icon, focus ring and drop-target ring. Cobalt itself is only 3.3:1 on a dark card, so text and icons need a lighter blue. In light mode it equals `accent` |
| `accent-soft` | `#e8efff` | `#1a2744` | Drop target, badges, callouts, current-item pill. Text on it is `accent-fg` (6.2:1) |
| `ink` | `#1f2328` | `#e8eaed` | Text. Off-white, not pure white, to avoid glare |
| `ink-2` (new) | `#3f4650` | `#c3c8d0` | Secondary body text. The designs already use `#3f4650` widely; it was missing from the table |
| `muted` | `#6b7280` | `#9ba2ad` | Secondary text and icons |
| `sidebar` | `#f6f5f2` | `#17181b` | |
| `canvas` | `#efede8` | `#121316` | Darkest layer, behind the cards |
| `card` | `#ffffff` | `#1c1d21` | Cards, menus, dialogs. Lighter than `canvas`: in dark, higher means more elevated |
| `line` | `#e6e4df` (`#f0eee9` in cards) | `#2c2e33` (`#26282c` in cards) | Borders and dividers; indent guides `#34373d` (light `#e0ddd6`) |
| `folder` | `#d9a441` | `#e3b45c` | Slightly lighter so the icon stays warm and clear |
| `success` | `#15803d` | `#4cc77d` | "Saved" |
| `danger` | `#b42318` | `#ff7b6e` | Delete and revoke text, as a coral so it does not vibrate on dark |

Derived values (no token needed, set them as variables if handy):

| Use | Light | Dark |
| --- | --- | --- |
| Row hover | `#ebe8e1` | `#24262b` |
| Selected tree row | white, ring `line`, faint shadow | `#2a2d33`, 1px ring `#3a3d44` (the ring on `card` would be too faint on the sidebar) |
| Segmented control track / active | `#ece9e3` / white | `#0f1013` / `#34373d` |
| Drop target | `#eceaff` + 1.5px accent ring | `#1b2250` + 1.5px `accent-fg` ring |
| Scrim | `rgba(20,22,30,.30)` | `rgba(0,0,0,.55)` |
| Shadows (card / menu / dialog) | `.04` / `.15` / `.28` | black at `.30` / `.50` / `.60` (shadows are weak on dark, so the surface step and `line` carry the edge) |
| Tooltip | `#1f2328`, white text | `#3a3d44`, white text (10.9:1) |
| Code: keyword / arrow and name / comment | `#0e7490` / `#4f46e5` / `#9ca3af` | `#5fcde6` / `#a9acff` / `#8e95a1` |
| Line numbers | `#c4c1ba` | `#6c7380` (3.5:1, decorative, not read as text) |
| Avatar background / initials | `#d9d6ff` / `#3730a3` | `#2f3370` / `#c7c9ff` |
| Inline highlight (search match) | `#cfe0ff`, ink text | `#2b4a8f`, ink text |
| Callout border | `#c9d8fb` | `#2d4a85` |

### Contrast (WCAG, text and icon colors on their backgrounds)

All 4.5:1 or better, except line numbers (decorative) and the intentionally dimmed revoked token row.

| Color | Ratios |
| --- | --- |
| `ink` `#e8eaed` | canvas 15.4, sidebar 14.7, card 14.0, selected row 11.5, hover 12.6 |
| `ink-2` `#c3c8d0` | canvas 11.1, sidebar 10.6, card 10.0, selected row 8.2 |
| `muted` `#9ba2ad` | canvas 7.2, sidebar 6.9, card 6.5, selected row 5.4, hover 5.9 |
| `accent-fg` `#7ca6ff` | canvas 7.7, sidebar 7.4, card 7.0, selected row 5.8, accent-soft 6.2, drop target 6.3 |
| `folder` `#e3b45c` | sidebar 9.3, card 8.8, selected row 7.2, hover 7.9 |
| `success` `#4cc77d` | canvas 8.6, card 7.8 |
| `danger` `#ff7b6e` | canvas 7.4, sidebar 7.0, card 6.7, selected row 5.5 |
| code keyword / arrow / comment | on card: 9.1 / 8.0 / 5.6 |
| white on `accent` | 5.2 |

### Diagram preview background: decision

**The rendered diagram keeps a light background in dark mode.** PlantUML output is drawn for light paper: themes, skinparams and explicit colors (a `#E8F1FB` fill with dark text, `BackgroundColor #F4F8FF`) would break or become illegible if inverted with a CSS filter, and the user's own themes would look different in the app than in the SVG and PNG they download. So the card chrome (header, toolbar, borders) is dark and the preview area is a soft paper `#f7f6f3` with a `#e2dfd8` dot grid, so it reads as a sheet on the dark canvas rather than a glaring white hole. Applies to: editor preview, theme editor Live sample, template editor preview, landing images, the shared diagram page. SVG and PNG downloads are unchanged. A dark PlantUML theme is a possible later feature, not part of this work.

### Implementation notes (ticket "Apply the dark mode palette")

- Add `accent-fg` and `ink-2` to the token set and map them in `@theme inline`. Replace every `text-accent` / accent border or ring with `accent-fg`; keep `bg-accent` for fills.
- Light mode `accent-fg` equals `accent`, so nothing changes there.
- Mark the preview surface with one class (for example `bg-paper`) whose value does not change in dark.
- Check Radix-based components (menu, dialog, select, switch) only use tokens, so they follow `.dark`.
- `source-editor.tsx` (CodeMirror) needs a dark theme with the code colors above.
- `muted` in light is 4.1:1 on `canvas` and 4.4:1 on `sidebar` (the spec already says to check it); out of scope here.

## Work breakdown

Grouped so each group can be one epic. "Depends on" lists real ordering constraints. Every ticket also needs tests, and docs where noted (project rule: tests first, README and `CLAUDE.md` updated).

### A. Foundation

**A1. Tokens, font, base styles.** Replace the palette and font in `index.css`; add Inter, drop Newsreader; set body background `canvas`. Light mode only is required; keep the `.dark` class mechanism working (dark values are in [Dark mode](#dark-mode); the full application is its own ticket).
- Done when: the app uses only the tokens above, no serif font loads, and existing pages still render.

**A2. Icon component.** One `Icon` component with the paths from the appendix, `size` and `strokeWidth` props, `aria-hidden` by default.
- Done when: all icons used by the designs exist and replace the text glyphs (`▾ ▸ ✎ ✕ +d +f +t`).

**A3. UI primitives.** Button (default, primary, danger), Chip, Field (label + input), Toggle, Segmented control, Card (with the uppercase label bar), Menu (dropdown with items, dividers, section labels, check state), Dialog + scrim, Badge/pill. Built on the Radix primitives in the Decisions table (menu, select, dialog, alert dialog, switch, toggle group, tooltip, toast, collapsible, label, separator, avatar); styling only. Includes a confirmation dialog component used by every delete and revoke action instead of `window.confirm`.
- Depends on: A1, A2.
- Done when: each has a test for keyboard use (menu opens, arrows move, Esc closes, focus returns) and is used by at least one screen.

**A4. Brand assets.** Logo component (outline branch mark, from [16](designs/16-brand-and-tokens.html)), favicon (SVG plus 16, 32, 180 PNG), app icon 512, `index.html` title and `theme-color`.
- Done when: tab icon and sidebar logo show the mark.

### B. Shell

**B1. Routing.** Add wouter and the routes listed under Decisions. Views: diagram, theme, template, settings, empty. Selecting a sidebar item changes the view; reload restores it; unknown ids show the empty state.
- Done when: the URL reflects the view, back/forward and reload work, deep links to a diagram, theme or template open it, and a missing id shows the empty state. Selecting a sidebar item pushes a history entry; the open folder state is not part of the URL.

**B2. App layout.** Sidebar plus main with the header slot. Replaces `Shell` in `app.tsx`; moves `ThemesPanel` and `InvitesPanel` out of the main area. Design: [01](designs/01-editor.html).
- Depends on: A1 to A3, B1.

**B3. Header and account menu.** Header: title and save state left; theme selector, History, Share, divider, avatar right. Account menu: username, Dark mode switch, Settings, Import diagrams…, Export all…, Sign out. Replaces `TransferButtons` in the header, the "Signed in as" text, the dark mode button and the Settings and Sign out buttons. Import shows its result (created, skipped, ignored counts) and errors as a toast or inline notice, because the old inline status is gone. Local mode per the differences list. Design: [05](designs/05-account-menu.html).
- Depends on: A3, B2.

**B4. Sidebar tree.** Restyle `library-tree.tsx`: chevron column, folder and diagram icons, indent guides, direct-child count on collapsed folders, selected state, hover actions on folders (`+` creates a diagram in that folder with the inline name field; `⋯` menu with Rename and Delete), `⋯` on diagrams (Rename, Delete). Keep: inline rename, collapse state, delete confirmations (now the Radix alert dialog instead of `window.confirm`, so `library-tree.test.tsx` changes accordingly), drag and drop (add the ghost row, drop-target ring and "Move to X" label, and the root drop zone). Remove the `+d +f +t` controls and the "Library" heading. Designs: [01](designs/01-editor.html), [03](designs/03-move-and-docks.html).
- Done when: all existing `library-tree` behaviors still pass their tests, and the new hover and menu behaviors are tested.

**B5. New menu and sidebar search button.** "New" button: New diagram and New folder at the root, then "From template" listing built-in and the user's templates, then "Manage templates…" (opens the templates section). The search button opens the palette. Design: [02](designs/02-new-menu.html).
- Depends on: A3, B4. The user's templates need C-group backend (until then, built-ins only).

**B6. Docked Themes and Templates sections.** Pinned to the sidebar bottom, collapsed by default, open state remembered; expanding grows upward and shrinks the tree. Rows: built-in group and "Yours" group, "default" marker on the default theme, "New theme" and "New template" links, count on the collapsed header. Design: [03](designs/03-move-and-docks.html), [10](designs/10-theme-editor.html).
- Depends on: B2.

### C. Editor

**C1. Editor page.** Source and Preview as two cards on the canvas; header with theme selector (design [04](designs/04-theme-selector.html)), History toggle and Share. Keep autosave, drafts, conflict handling, live updates. The editing component (`source-editor.tsx`) gets a light theme matching the code colors in the designs (comment gray `#9ca3af`, keywords teal `#0e7490`, accent blue for arrows and names).
- Done when: `diagram-editor.test.tsx` behaviors still pass.

**C2. Preview toolbar.** Fit, SVG download, PNG download (rasterize the rendered SVG in the browser at 2x; file name is the diagram title). Dot-grid background.
- Done when: downloads work and are tested with a stubbed canvas.

**C3. History, Share, Search, Empty state restyle.** History as a third card with "Current" pill and Restore ([06](designs/06-history.html)); Share dialog ([07](designs/07-share-dialog.html)); Search palette showing title and folder path with the matched text highlighted ([08](designs/08-search.html)); empty state with "New diagram" and "From template" ([09](designs/09-empty-state.html)).
- Depends on: A3, B2.

### D. Themes

**D1. Theme editor page.** Replaces `themes-panel.tsx`. Header: name, "Theme" badge, save state, Delete. Details strip (Name, Format, "Default for new diagrams", "Used by N diagrams", collapsible) above two cards: Preamble editor and Live sample (reuses the existing debounced `renderSvg` with `preamble`). Built-in themes: read-only plus Duplicate. Autosave like diagrams, or an explicit Save; pick one and keep it consistent with templates. "Used by N diagrams" needs a count: either a small API field or computed from `GET /diagrams` `themeId` on the client (preferred, no API change). Design: [10](designs/10-theme-editor.html).
- Depends on: B1, B6, A3.
- Done when: create, rename, edit preamble, toggle default, duplicate, delete (409 `theme_in_use` shown as a clear message) all work through the page.

**D2. Theme selector in the editor header.** As in [04](designs/04-theme-selector.html); "Edit themes…" opens the Themes section.

### E. Templates (new backend plus UI)

**E1. Shared schema.** In `packages/shared`: `Template` (`id`, `name`, `format`, `title`, `source`, `builtin`, timestamps), create and update schemas (name 1 to 100 chars, source max `MAX_SOURCE_LENGTH`, title 1 to 100). `StarterTemplate.id` stops being the union `"component" | "sequence" | "flow"` and becomes a string; keep the three starters as built-ins with the same ids.

**E2. Store and migration.** `templates` table (`id`, `user_id`, `name`, `format`, `title`, `source`, timestamps; unique `(user_id, name)` or allow duplicates, decide in the ticket), Drizzle migration, `TemplateStore` interface with Postgres, memory and filesystem implementations (`DATA_DIR/.diagrams/templates/<id>.json`, same pattern as themes), all passing one `templates-contract.ts`. Every method takes `userId`.
- Done when: contract tests pass for all three stores, including user scoping.

**E3. Service and routes.** `GET /templates` (built-ins first, then the user's), `POST /templates`, `GET/PATCH/DELETE /templates/:id`; built-ins reject PATCH/DELETE (422 or 409, match themes) and can be duplicated through `POST`. Routes registered after the guard; add each to `isolation.test.ts` (user B gets 404 or an empty list). Update `docs/themes.md` (rename to "Themes and templates", the page already has that title) and `CLAUDE.md`.

**E4. Template editor page.** Header: name, "Template" badge, save state, Delete, "New diagram from this". Details strip: Name, Format, "Title of new diagrams". Cards: Source and Preview (rendered with the user's default theme). Built-ins read-only with Duplicate. Design: [11](designs/11-template-editor.html).
- Depends on: E3, B1, B6.

**E5. Use templates when creating.** The New menu and folder hover `+` can create from any template (built-in or yours); the new diagram gets the template's `title` and `source`.
- Depends on: E3, B5.

**E6 (optional).** MCP: `list_templates`, so agents can start from the user's templates. Out of scope unless wanted.

### F. Settings and appearance

**F1. Settings page.** Left menu (Access tokens, Connectors, Appearance) and cards, inside the app shell. Same behavior as today's `settings-page.tsx`: create a token (shown once, with Copy), list with created and last-used dates, revoke, revoked rows dimmed; connectors list with Disconnect. Design: [12](designs/12-settings.html).

**F2. Appearance.** Light, Dark, System. `theme.ts` today stores `light`/`dark`; extend to a three-way preference (`system` follows `prefers-color-scheme` live). The account menu switch toggles between light and dark.

### G. Remove invites

**G1. API.** Delete `handlers/invites.ts`, `services/invites.ts`, `store/invites.ts`, the invite routes and wiring in `app.ts` and `server.ts` (`/invites`, `/auth/invites/:token`, `/auth/invites/:token/accept`), `invites.test.ts` and invite cases in `app.test.ts`, `test-app.ts`, `mcp.test.ts`, `render/routes.test.ts`; the `INVITE_TTL_DAYS` setting in `config.ts` and `.env.example`; invite types in `packages/shared/src/auth.ts`.
**G2. Database.** New Drizzle migration dropping the `invites` table. Keep `users.role` for now (it is harmless; removing it is a separate cleanup), and do not show the role in the UI.
**G3. Web.** Delete `invites-panel.tsx`, `invite-page.tsx`, the invite functions in `api.ts`, the `/invite/:token` branch in `app.tsx` and their tests.
**G4. Docs.** Update `CLAUDE.md` (Auth section: roles and invites paragraph), `README.md`, `docs/sign-in.md`, `docs/local-mode.md` (table row and the "invites" mentions), `docs/architecture.md`, `docs/verify.md`.
- Done when: `grep -ri invite` finds nothing outside migrations and the changelog, and sign-in still works.

### H. Public pages

**H1. Landing** ([13](designs/13-landing.html)), **H2. Sign in** ([14](designs/14-sign-in.html)), **H3. Shared diagram** ([15](designs/15-shared-diagram.html)). Also style the "Not found" and "Could not load" states of the shared page with the same layout (not mocked: centered message, same header).

### I. Wrap-up

**I1.** Update `docs/screenshots/editor.png` and the README screenshot, and `docs/layout.md` if it describes the old layout; run `pnpm lint`, `typecheck`, `test`, `build`.

## Suggested order

A1 → A2 → A3 → B1 → B2 → (B3, B4, B6 in parallel) → B5 → C1 → (C2, C3, D1, D2, F1, F2, H1 to H3) → G1 to G4 (independent, can go any time) → E1 → E2 → E3 → (E4, E5) → A4 and I1 last.

The backend-only tickets (G1, G2, E1 to E3) do not depend on the UI and can run in parallel with group A.

## Appendix: icons

All 16x16 viewBox, `fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"`. Sizes used: 14 to 16 in rows and menus, 18 to 20 in headers. `chev` points right (collapsed), `chevd` points down (expanded or a dropdown).

| Name | SVG children |
| --- | --- |
| `chev` | `<path d="M6 4l4 4-4 4"/>` |
| `chevd` | `<path d="M4 6l4 4 4-4"/>` |
| `folder` | `<path d="M2 4.5a1 1 0 011-1h3l1.5 1.5H13a1 1 0 011 1V12a1 1 0 01-1 1H3a1 1 0 01-1-1z"/>` |
| `diagram` | `<rect x="2.5" y="3" width="4.5" height="3.5" rx=".8"/><rect x="9" y="9.5" width="4.5" height="3.5" rx=".8"/><path d="M4.75 6.5V11.2H9"/>` |
| `plus` | `<path d="M8 3v10M3 8h10"/>` |
| `search` | `<circle cx="7" cy="7" r="4.3"/><path d="M10.3 10.3L13.5 13.5"/>` |
| `drop` | `<path d="M8 2.2c2.4 2.9 4 4.6 4 6.6a4 4 0 01-8 0c0-2 1.6-3.7 4-6.6z"/>` |
| `tpl` | `<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6.5h11M6.5 6.5v7"/>` |
| `moon` | `<path d="M13 9.5A5.5 5.5 0 016.5 3a5.5 5.5 0 106.5 6.5z"/>` |
| `gear` | `<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>` |
| `up` | `<path d="M8 11V3M4.5 6.5L8 3l3.5 3.5M3 13h10"/>` |
| `down` | `<path d="M8 3v8M4.5 7.5L8 11l3.5-3.5M3 13h10"/>` |
| `out` | `<path d="M6 3H3.5v10H6M10 5.5L12.5 8 10 10.5M12.5 8H6.5"/>` |
| `hist` | `<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3l2 1.5"/>` |
| `dots` | `<circle cx="3.5" cy="8" r=".6"/><circle cx="8" cy="8" r=".6"/><circle cx="12.5" cy="8" r=".6"/>` |
| `share` | `<path d="M9.5 3h3.5v3.5M13 3L7.5 8.5M12 9.5V12a1 1 0 01-1 1H4a1 1 0 01-1-1V5a1 1 0 011-1h2.5"/>` |
| `x` | `<path d="M4 4l8 8M12 4l-8 8"/>` |
| `check` | `<path d="M3.5 8.5l3 3 6-7"/>` |
| `zoom` | `<path d="M3 8h10"/>` |

The logo mark (40x40 viewBox, stroke 2.6): `<circle cx="10" cy="20" r="5"/><circle cx="30" cy="10" r="5"/><circle cx="30" cy="30" r="5"/><path d="M15 18.5l10-6M15 21.5l10 6"/>`. On a Cobalt rounded square (radius 26% of the size) the mark is white at 66% of the size with stroke 2.8.
