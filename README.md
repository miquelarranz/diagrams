# Diagrams

Diagram builder. See `CLAUDE.md` for conventions.

## Local development

```sh
cp .env.example .env
pnpm install
pnpm dev   # Postgres :5432, PlantUML :8080, API :3000, web :5173
```

The API answers `GET /health`; the web app proxies `/api/*` to it.

## Sign-in

Users are created by a command, there is no signup: `pnpm --filter @diagrams/api db:migrate`, then `pnpm --filter @diagrams/api create-user <username>`. Set `SESSION_SECRET` in `.env`. For a local run without sign-in set `AUTH_MODE=none` (the API then only binds to localhost). The owner invites others from the app ("Create invite link"): links are single-use and expire after `INVITE_TTL_DAYS` (default 7); invited people get the `member` role and see only their own data. Failed logins are limited to 5 per source per 15 minutes; behind a proxy it must set `x-real-ip`.


## Folders and diagrams API

All routes need a session. Folders form a tree; diagrams have a `format` (only `plantuml` for now, the default).

| Route | Notes |
| --- | --- |
| `GET/POST /folders`, `PATCH /folders/:id`, `POST /folders/:id/move` | Move into itself or a descendant: 422 |
| `DELETE /folders/:id` | 409 `folder_not_empty` unless `?confirm=true` (then everything inside goes) |
| `GET/POST /diagrams`, `GET/PUT/DELETE /diagrams/:id`, `POST /diagrams/:id/move` | List takes `?folderId=<id>` or `?folderId=root`. `PUT` needs `expectedVersion`; a stale one is a 409 and changes nothing |
| `GET /diagrams/:id/revisions[/:version]`, `POST .../:version/restore` | One revision per save, newest 50 kept. Restore is a new save and needs `expectedVersion` |

Bodies that fail validation (including an unknown `format`) get 422. Another user's ids get 404.
