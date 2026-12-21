# Deploy

Hosted on Fly.io at `https://diagrams.miquelarranz.com`, region `ams`. The local single-user Docker run is separate: see [Local mode](local-mode.md). Both use the one root `Dockerfile`; `fly.toml` switches it to hosted mode (`STORAGE=postgres`, `AUTH_MODE=required`, `START_PLANTUML=false`).

| Piece | Fly app | Config | Public? |
| --- | --- | --- | --- |
| API and web app | `diagrams-api` | `fly.toml` | yes |
| PlantUML server | `diagrams-plantuml` | `fly.plantuml.toml` | **no**: private network only |
| Postgres | database and role on the existing Managed Postgres cluster | | no |

The API reaches PlantUML at `http://diagrams-plantuml.internal:8080` (`PLANTUML_URL` in `fly.toml`). `fly.plantuml.toml` has no health check: Fly's HTTP check could not reach the server (connection refused) and failed the deploy, so the API's `/health` and its use of PlantUML cover it.

## First deploy

Run `scripts/deploy-wizard.sh`: it walks through every step below, asks before each action and can be re-run. By hand:

1. **PlantUML first, with no public IPs:** `fly apps create diagrams-plantuml`, then `fly deploy -c fly.plantuml.toml --no-public-ips`. `fly ips list -a diagrams-plantuml` must be empty. Never allocate an IP for it or add a `[http_service]` to its config.
2. `fly apps create diagrams-api`.
3. On the existing cluster, create database `diagrams` and a role that owns only it.
4. Secrets: `DATABASE_URL` and `SESSION_SECRET` (at least 32 characters, `openssl rand -hex 32`), set with `fly secrets import -a diagrams-api`. There is no admin password hash: the account is created by command (step 7). `PORT`, `HOST`, `AUTH_MODE`, `COOKIE_SECURE` and `PLANTUML_URL` are plain values in `fly.toml`. `AUTH_MODE=none` is refused on a public `HOST`. A missing variable stops the API at startup with `Invalid configuration: <NAME>: ...` (see `fly logs`) and the deploy keeps the old version.
5. `fly deploy`. The release command (`drizzle-kit migrate`) runs in a temporary Machine first; the new Machine must then pass `GET /health`.
6. Domain: `fly certs add diagrams.miquelarranz.com -a diagrams-api`, add the DNS records it prints (only those), then `fly certs check` until issued. Check `https://diagrams.miquelarranz.com/health` and that `http://` redirects.
7. Create the first account: `fly ssh console -a diagrams-api -C "sh -c 'cd /app/apps/api && node_modules/.bin/tsx src/create-user.ts <username>'"` (password from `CREATE_USER_PASSWORD` or prompt). There is no public signup.
8. CI: `fly tokens create deploy -a diagrams-api`, saved as the GitHub secret `FLY_API_TOKEN`. Every merge to `main` then deploys both apps (PlantUML, then the API) from the `deploy` job in `ci.yml`. An app-scoped token cannot deploy `diagrams-plantuml`: if that step is refused, use an org token (`fly tokens create org`).

## Backups

Fly's daily backups of the Postgres cluster are the only copy of the data; there is no offsite backup. Restore with `fly mpg backup list` into a new cluster and repoint `DATABASE_URL`. Revisit before the data matters more.

## Checks

- `GET /health` answers 200 (`mode` is absent when hosted).
- PlantUML is private: `curl -m 5 https://diagrams-plantuml.fly.dev` fails and `fly ips list -a diagrams-plantuml` is empty.

## Rollback

A failing migration aborts the deploy and a version that fails `/health` is not promoted, so the old one keeps running. To go back: `fly releases --image -a diagrams-api`, then `fly deploy --image <last good image>`. Migrations only move forward; fix with a new one.
