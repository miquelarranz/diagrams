# Local mode and hosted

## Run with Docker

One image holds the web app, the API in local mode and a PlantUML renderer. No database, no account, no login: your diagrams are plain `.puml` and `.mmd` files in a folder you choose.

```sh
mkdir -p ~/diagrams
docker build -t diagrams-local .
docker run --rm -v ~/diagrams:/data -p 127.0.0.1:8080:8080 --user "$(id -u):$(id -g)" diagrams-local
```

Open <http://localhost:8080>. Or with compose: `docker compose -f docker-compose.local.yml up --build` (the folder is `./diagrams`).

**Localhost only.** Local mode has no sign-in, so anyone who can reach the port can read and change your diagrams. Keep the `127.0.0.1:` in `-p 127.0.0.1:8080:8080` (without it Docker publishes on every network interface). The image sets `IN_CONTAINER=true` so the app binds `0.0.0.0` inside the container; outside Docker the app still refuses `AUTH_MODE=none` on a non-local `HOST`. The UI hides accounts, sign-out and settings, and share links are not available in this mode.

## The folder

```text
~/diagrams/
  architecture/           a folder in the app is a directory
    overview.puml         a diagram is <folder>/<title>.puml (.mmd for Mermaid)
  login-flow.puml
  .diagrams/              the app's own data: index, revisions, themes
```

Edit the files with any editor, git or an agent: the app notices changes while it runs and updates the open browser. History is yours to keep in git (the app also keeps the last revisions under `.diagrams/`; ignore or commit that folder as you like).

## Local vs hosted

The hosted install (Postgres, `AUTH_MODE=required`) has what the local one does not:

| | Local (Docker, folder) | Hosted |
| --- | --- | --- |
| Storage | `.puml` and `.mmd` files in a folder | Postgres |
| Accounts, sign-in | none (single user, localhost only) | yes, accounts made by command |
| Share links | no | yes, read-only public links |
| MCP auth | none | personal access tokens, claude.ai OAuth connector |

Hosted installs show a landing page to logged-out visitors at `/` (screenshots in `apps/web/public/landing`, demo data only). "Request access" is a `mailto:` link (address set in `apps/web/src/landing-page.tsx`). Local mode skips the page.
