# Themes and templates

A theme is a plain-text PlantUML preamble (skinparams) with a format, a name and a default flag. A diagram is styled by its own theme, else your default theme, else nothing; rendering is theme plus source, so changing the default restyles every diagram without an override.

| Route | Notes |
| --- | --- |
| `GET /themes` | Built-in themes (`plain`, `blueprint`, `sketchy-outline`; `builtin: true`), then yours |
| `POST /themes`, `GET/PATCH/DELETE /themes/:id` | Session needed. Another user's theme: 404. Deleting a theme a diagram uses: 409 `theme_in_use` |
| `POST /render` with `themeId` or `preamble` | Own theme, else the default; `preamble` tries raw text |

A theme can only be set on diagrams of its own format (422 otherwise).

In the web app, the editor's theme menu picks a diagram's theme. The sidebar's **Themes** section lists built-in and own themes and has **New theme**; each opens `/themes/:id` (`/themes/new` creates one). Built-in themes are read-only there and can be duplicated.

In a diagram's Customize panel, **Save as theme…** turns the diagram's changes into a new theme (the current theme's text plus the changes), sets the diagram to it and clears the changes, so it looks the same. The name must be new (ignoring case; the web app checks this, the API does not).

## Templates

A template is a starter diagram: a name, a format, the title a new diagram gets, and its source. Built-in starters (`component`, `sequence`, `flow`; `builtin: true`) are always listed first and cannot be changed. To customise one, create your own template with the same content.

In the web app, **New → From template** in the sidebar creates a diagram from a template. The sidebar's **Templates** section and `/templates` list them; `/templates/:id` edits one (built-ins are read-only, with **Duplicate**) and `/templates/new` creates one.

| Route | Notes |
| --- | --- |
| `GET /templates` | The three built-ins, then yours |
| `POST /templates` | Body `name`, `title`, `source`, optional `format` (default `plantuml`). 201 |
| `GET /templates/:id` | A built-in or your own |
| `PATCH /templates/:id` | Any of `name`, `format`, `title`, `source` |
| `DELETE /templates/:id` | 204 |

Needs a session (401 without). Another user's template, and any `PATCH`/`DELETE` on a built-in (same as for built-in themes), is 404. An invalid body is 422 naming the field. A name you already use (ignoring case and surrounding spaces), on create or rename, is 409 `duplicate_template_name`. In local mode templates are JSON files in `.diagrams/templates/`. Bearer (MCP) tokens cannot call these routes.
