# Share links

Read-only links to one diagram, PlantUML or Mermaid, openable without signing in. The picture uses the diagram's theme and style. The token is 256 random bits, URL-safe.

| Route | Notes |
| --- | --- |
| `POST/GET /diagrams/:id/shares`, `DELETE /diagrams/:id/shares/:token` | Session needed. Another user's diagram: 404 |
| `GET /public/shares/:token` | Open. PlantUML: `{ format, title }`. Mermaid: also `source`, `theme` (the text of the theme that applies) and `style` |
| `GET /public/shares/:token/image` | Open. PlantUML only (Mermaid: 422 `unsupported_format`). The current render as an SVG with `Content-Security-Policy: sandbox` and `no-store`; the PlantUML source is never returned |

Unknown, revoked or malformed tokens and deleted diagrams all give 404. The web page `/s/:token` shows the image through `<img>` (never inline SVG). **A link to a Mermaid diagram gives its source to whoever has the link**, since their browser draws it: the page draws it in Mermaid's strict mode, sanitises it and shows it as a `data:` image, so nothing in the source runs or can be clicked. Saving the image (right-click or long press) works for both formats. `ShareDialog` (`apps/web/src/share-dialog.tsx`) creates, copies and revokes links; it takes a `diagramId` and the diagram's `format` (shown in the dialog) and opens from **Share** in the editor's header.
