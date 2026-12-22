# Share links

Read-only links to one diagram, openable without signing in. The token is 256 random bits, URL-safe.

| Route | Notes |
| --- | --- |
| `POST/GET /diagrams/:id/shares`, `DELETE /diagrams/:id/shares/:token` | Session needed. Another user's diagram: 404 |
| `GET /public/shares/:token` | Open. `{ title }` only |
| `GET /public/shares/:token/image` | Open. The current render as an SVG with `Content-Security-Policy: sandbox` and `no-store`; the source is never returned |

Unknown, revoked or malformed tokens and deleted diagrams all give 404. The web page `/s/:token` shows the image through `<img>` (never inline SVG). `ShareDialog` (`apps/web/src/share-dialog.tsx`) creates, copies and revokes links; it takes a `diagramId` and opens from **Share** in the editor's header.
