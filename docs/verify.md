# Verify a change

How to run the app and see a change working. Only commands that exist in this repo; no seed or demo script exists, so you create data yourself (below).

## Checks first

From the repo root (Node 26, pnpm 9):

```sh
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

One workspace: `pnpm --filter @diagrams/api test` (or `@diagrams/web`). API integration tests and the Postgres store contract need `DATABASE_URL` (see `.env.example`); without it those suites are skipped or fail, so start Postgres first (`docker compose up -d --wait postgres`).

## Option A: local mode, no database (quickest)

Folder storage, no login. Good for UI and editor changes. Needs only a PlantUML server for rendering.

```sh
cp .env.example .env
docker compose up -d --wait plantuml          # PlantUML on :8080
mkdir -p /tmp/diagrams-data
STORAGE=filesystem DATA_DIR=/tmp/diagrams-data AUTH_MODE=none PORT=3000 \
  pnpm --filter @diagrams/api dev             # API on :3000
pnpm --filter @diagrams/web dev               # web on :5173
```

Open <http://localhost:5173>. Vite proxies `/api/*`, `/mcp` and the OAuth paths to the API on :3000. Check `curl http://localhost:3000/health` (reports `mode: "local"`).

## Option B: full stack (Postgres, sign-in)

Needed for accounts, share links and tokens.

```sh
cp .env.example .env     # set SESSION_SECRET (32+ chars, e.g. openssl rand -base64 48)
pnpm install
pnpm --filter @diagrams/api db:migrate         # needs Postgres up
pnpm --filter @diagrams/api create-user alice  # password via CREATE_USER_PASSWORD or prompt
pnpm dev                                       # Postgres :5432, PlantUML :8080, API :3000, web :5173
```

Open <http://localhost:5173> and sign in as `alice`. Or set `AUTH_MODE=none` in `.env` to skip sign-in (the API then needs a local `HOST`). Ports used: 5432, 8080, 3000, 5173.

## Option C: the Docker image (what users run)

```sh
mkdir -p ~/diagrams
docker build -t diagrams-local .
docker run --rm -v ~/diagrams:/data -p 127.0.0.1:8080:8080 --user "$(id -u):$(id -g)" diagrams-local
```

Open <http://localhost:8080>. Port 8080 clashes with the dev PlantUML container, so stop `pnpm dev` first (or map another host port, e.g. `-p 127.0.0.1:8090:8080`). Compose alternative: `docker compose -f docker-compose.local.yml up --build`.

## Test data

There is no seed command. Create data through the app:

- In the sidebar, use **New → From template** (component, sequence, flow) to get a rendering diagram at once.
- Or write a file: `printf '@startuml\nAlice -> Bob: hi\n@enduml\n' > /tmp/diagrams-data/hello.puml`. In local mode the app picks it up while running.
- Or import a zip of `.puml` files with **Import diagrams…** in the account menu (the gear in local mode, your avatar when hosted).
- MCP: `claude mcp add --transport http diagrams http://localhost:3000/mcp` (dev) or `:8080/mcp` (Docker); `npx @modelcontextprotocol/inspector` also works.

## What to look at

- Editor: type in the left pane; the preview refreshes after about 400 ms, saves after 800 ms. A render error keeps the last good preview.
- Live updates: edit a `.puml` file on disk (local mode); the open editor updates, or shows the conflict banner if you have unsaved edits.
- Search: Ctrl/Cmd+K. The theme menu, History and Share are in the editor's header (share links only in hosted mode). Pages: `/d/:id`, `/themes/:id`, `/templates/:id`, `/settings`.
- API directly: `curl http://localhost:3000/health`; with `AUTH_MODE=none`, `curl http://localhost:3000/diagrams`.

## Browser and screenshots

Drive the web app at <http://localhost:5173> (dev) or <http://localhost:8080> (Docker) with the Chrome DevTools tools or Claude in Chrome: navigate, take a snapshot, then a screenshot of the editor with a diagram open and the preview rendered. Check the browser console for errors and the network tab for failed `/api` calls. Look at light and dark mode (**Dark mode** in the account menu). No Playwright or screenshot script is set up in the repo.

## Clean up

Stop only what you started: Ctrl+C the `pnpm` processes, `docker compose down` for the compose services (add `-v` to drop the Postgres volume), and remove temp data folders.
