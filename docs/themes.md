# Themes and templates

A theme is a plain-text PlantUML preamble (skinparams) with a format, a name and a default flag. A diagram is styled by its own theme, else your default theme, else nothing; rendering is theme plus source, so changing the default restyles every diagram without an override.

| Route | Notes |
| --- | --- |
| `GET /themes` | Built-in themes (`plain`, `blueprint`, `sketchy-outline`; `builtin: true`), then yours |
| `POST /themes`, `GET/PATCH/DELETE /themes/:id` | Session needed. Another user's theme: 404. Deleting a theme a diagram uses: 409 `theme_in_use` |
| `POST /render` with `themeId` or `preamble` | Own theme, else the default; `preamble` tries raw text |

A theme can only be set on diagrams of its own format (422 otherwise). "New from template" in the library offers component, sequence and flow starters in the house style.
