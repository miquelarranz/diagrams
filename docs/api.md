# Folders and diagrams API

All routes need a session. Folders form a tree; diagrams have a `format` (`plantuml`, the default, or `mermaid`, which the browser draws).

| Route | Notes |
| --- | --- |
| `GET/POST /folders`, `PATCH /folders/:id`, `POST /folders/:id/move` | Move into itself or a descendant: 422 |
| `DELETE /folders/:id` | 409 `folder_not_empty` unless `?confirm=true` (then everything inside goes) |
| `GET/POST /diagrams`, `GET/PUT/DELETE /diagrams/:id`, `POST /diagrams/:id/move` | List takes `?folderId=<id>` or `?folderId=root`. `PUT` needs `expectedVersion`; a stale one is a 409 and changes nothing. A diagram has its own `style` (`{}` by default), accepted on `POST` and `PUT`; saving it raises the version. It is applied after the theme when rendering, on share links and in the zip export |
| `GET /diagrams/:id/revisions[/:version]`, `POST .../:version/restore` | One revision per save, newest 50 kept. Revisions keep the `style`, and restoring one brings it back. Restore is a new save and needs `expectedVersion` |

Bodies that fail validation (including an unknown `format`) get 422, except an invalid `style` (bad color, unknown key, out of range), which gets 400 and saves nothing. Another user's ids get 404.
