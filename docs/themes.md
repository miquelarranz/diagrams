# Themes and templates

Themes, the Customize panel, click to style and templates work for both formats, PlantUML and Mermaid. A theme, a template and a diagram each have one format.

A theme is a plain-text preamble (PlantUML skinparams, or a Mermaid `init` directive) with a format, a name and a default flag. A diagram is styled by its own theme, else your default theme, else nothing; rendering is theme plus source, so changing the default restyles every diagram without an override.

| Route | Notes |
| --- | --- |
| `GET /themes` | Built-in themes (`plain`, `blueprint`, `sketchy-outline` and their `mermaid-` versions; `builtin: true`), then yours |
| `POST /themes`, `GET/PATCH/DELETE /themes/:id` | Session needed. Another user's theme: 404. Deleting a theme a diagram uses: 409 `theme_in_use` |
| `POST /render` with `themeId` or `preamble` | Own theme, else the default; `preamble` tries raw text |

A theme can only be set on diagrams of its own format (422 otherwise), and each format has its own default.

In the web app, the editor's theme menu picks a diagram's theme. The sidebar's **Themes** section lists built-in and own themes and has **New theme**; each opens `/themes/:id` (`/themes/new` creates a PlantUML one, `/themes/new?format=mermaid` a Mermaid one; the format cannot change afterwards). Built-in themes are read-only there and can be duplicated.

In a diagram's Customize panel, **Save as theme…** turns the diagram's changes into a new theme (the current theme's text plus the changes), sets the diagram to it and clears the changes, so it looks the same. The name must be new (ignoring case; the web app checks this, the API does not).

## Mermaid themes

A Mermaid theme is one or more `%%{init: {...}}%%` directives (JSON, usually `theme` and `themeVariables`) and `%%` comments; anything else is an error. The browser applies it, and the diagram's own directives and front matter beat it. A source that names a Mermaid `theme` keeps none of the app theme's colors. `themeVariables.background` is also painted behind the drawing. Settings that would loosen the renderer (`securityLevel`, `maxEdges`, `htmlLabels`, …) and values with `url(` are ignored. `themeCSS` adds up over directives. The theme page has the same Visual and Code tabs as for PlantUML, and an invalid theme cannot be saved there.

## Visual styles

The pickers write ordinary PlantUML, so themes written by hand keep working. There are two layers:

1. **Theme text**: the diagram's theme, else your default theme. Edited on the theme page, in the **Visual** tab (pickers) or the **Code** tab (text). Both edit the same text.
2. **The diagram's own style**: edited in the editor's **Customize** panel. It applies to that diagram only, is saved with it (not in its source) and sits on top of the theme.

### Which value wins

From weakest to strongest:

1. PlantUML's defaults.
2. The theme text.
3. The diagram's own style (so it beats the theme).
4. Lines in the diagram's source, such as its own `skinparam` or `!theme`.
5. Colors on one element in the source (`[API] #DCE8FF`).

PlantUML lets a later line win, and the app writes the layers in that order (see [Rendering](rendering.md#preamble-order)). Inside the style block, the settings for one diagram type come after the shared ones, so they win too.

### The marked block

The pickers keep their lines between two marker comments:

```plantuml
' visual style start
skinparam backgroundColor #FFFFFF
skinparam roundCorner 8
' visual style end
```

**Do not edit between the markers: the form rewrites those lines.** When you change a picker on the theme page, the form reads the block and the plain `skinparam` lines outside it that it recognises, then writes them all as one new block at the end of the text. A value you edited by hand may be normalised, moved or overridden by the new block. A line in the block that the form cannot express is moved above it.

Left as they are (as lines; the block is written after them):

- `skinparam` lines the pickers have no setting for, and values they cannot hold (color names such as `red`).
- `!theme`, `!include` and other directives, comments, `<style>` blocks, `skinparam ... { }` blocks, and anything inside a conditional, procedure, note, title or legend.

Opening a theme, or editing it in the Code tab, rewrites nothing. Recognised lines move into the block only when you use a picker. The footer of the Visual tab counts the lines the pickers do not show.

### Mermaid styles

The same two layers and settings apply to Mermaid. The pickers write one `init` directive between `%% visual style start` and `%% visual style end`, after the theme text:

- Colors, font and size are `themeVariables` (the accent gives its color to borders and a light tint of it to fills).
- Corners, line weight, shadows and the per-type colors are `themeCSS`, one rule per line, each ending in a comment such as `/*cornerRadius=8*/`. The pickers read that comment, not the rule.
- Anything else found in the block moves to a directive above it. Text outside the markers is left as it is (unlike PlantUML, nothing outside is moved into the block).

Customize has **Flowcharts** and **Sequence diagrams** groups. The component colors (no control of their own) also style flowchart nodes, under the flowchart ones.

The source still wins: a variable it sets in its own directive or front matter keeps the style's variable and color rules out, its `theme` drops the app's styling altogether, and its `style` / `classDef` lines beat the pickers' colors (except on hand-drawn flowchart boxes, where the node colors of the pickers win over `style` lines). A source's own `themeCSS` applies after the style's, so on equal terms its rules win; a rule less specific than the style's does not, and `!important` is needed to beat one. Corners do not change hand-drawn flowchart boxes (the Sketchy outline theme), setting only the accent leaves flowchart edge labels, when there is no theme, on a background Mermaid derives from it, and the DejaVu fonts fall back to a similar one on a machine without them.

### Styling one element

Click an element in the preview to style it. What can be clicked depends on the format; a click on anything else opens Customize.

#### PlantUML

Components and interfaces:

- **This element** colors are written into the diagram **source**, on the element's line (`[API] #DCE8FF;line:2563EB;text:1E3A8A`). They are part of the diagram, so they are in its history and exports, they beat both layers, and **Reset all** in Customize does not remove them. An element that is only mentioned in a link gets a declaration line added.
- **All components** changes go to the diagram's own style, as in Customize. **All corners** rounds every shape, not only components.

#### Mermaid

| Click | This element | All of them |
| --- | --- | --- |
| Flowchart node | Fill, border, text and corners, written to the source as a `style` line | **All nodes**: a `classDef default` line in the source |
| Flowchart edge | Line color, written as a `linkStyle` line | |
| Sequence participant | Not possible: Mermaid has no colors for one participant | **All participants**: the diagram's own style |

Mermaid refuses a `linkStyle` number past the last edge, so after deleting edges you may have to remove such a line by hand.

## Templates

A template is a starter diagram: a name, a format, the title a new diagram gets, and its source. Built-in starters (component, sequence and flow, in PlantUML as `component`, `sequence`, `flow` and in Mermaid as `mermaid-component`, `mermaid-sequence`, `mermaid-flow`; `builtin: true`) are always listed first and cannot be changed. The format of a template is fixed once it is created. To customise one, create your own template with the same content.

In the web app, **New → From template** in the sidebar creates a diagram from a template. The sidebar's **Templates** section and `/templates` list them; `/templates/:id` edits one (built-ins are read-only, with **Duplicate**) and `/templates/new` (`?format=mermaid`) creates one.

One of your own templates per format can be the default (**Default for new … diagrams** on its page). A new blank diagram of that format (`POST /diagrams` with no `source`; `"source": ""` asks for an empty one) starts from the default's source. Built-ins cannot be the default.

| Route | Notes |
| --- | --- |
| `GET /templates` | The built-ins, then yours |
| `POST /templates` | Body `name`, `title`, `source`, optional `format` (default `plantuml`) and `isDefault`. 201 |
| `GET /templates/:id` | A built-in or your own |
| `PATCH /templates/:id` | Any of `name`, `title`, `source`, `isDefault` (a `format` is ignored) |
| `DELETE /templates/:id` | 204 |

Needs a session (401 without). Another user's template, and any `PATCH`/`DELETE` on a built-in (same as for built-in themes), is 404. An invalid body is 422 naming the field. A name you already use (ignoring case and surrounding spaces), on create or rename, is 409 `duplicate_template_name`. In local mode templates are JSON files in `.diagrams/templates/`. Bearer (MCP) tokens cannot call these routes.
