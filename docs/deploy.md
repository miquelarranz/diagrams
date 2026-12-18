# Deploy

Hosting is Fly.io, region `ams` (Madrid is deprecated as a Fly region). Two Fly apps plus a database:

| Piece | Fly app | Config | Public? |
| --- | --- | --- | --- |
| API and web app (one image, root `Dockerfile`) | `diagrams-api` | `fly.toml` | yes, `https://diagrams.miquelarranz.com` |
| PlantUML server | `diagrams-plantuml` | `fly.plantuml.toml` | **no**: private network only |
| Postgres | Fly Managed Postgres | | no |

The API reaches PlantUML at `http://diagrams-plantuml.internal:8080` (`PLANTUML_URL` in `fly.toml`).

## Backups: Fly's daily backups are the only copy

There is **no offsite backup pipeline**, by decision for now. The only copy of the data is Fly's own daily backup of the Postgres cluster. If the Fly account or cluster is lost, so is the data. Revisit this before the data matters more (a scheduled dump to a bucket is the obvious next step). To restore, use Fly's restore flow for Managed Postgres (`fly mpg backup list`, then restore into a new cluster) and repoint `DATABASE_URL`.

## First deploy

1. **PlantUML first, with no public IPs:**
   `fly apps create diagrams-plantuml` then `fly deploy -c fly.plantuml.toml --no-public-ips`.
   Check `fly ips list -a diagrams-plantuml` is empty. Never run `fly ips allocate` for this app and never add a `[http_service]` to its config.
2. `fly apps create diagrams-api`.
3. Create the database and attach it so `DATABASE_URL` is set as a secret: `fly mpg create`, then `fly mpg attach` (or set it by hand with `fly secrets set`).
4. Set the secrets (below).
5. `fly deploy` (uses `fly.toml`). The release command (`drizzle-kit migrate`) runs in a temporary Machine; the new Machine must then pass `GET /health`. The first deploy allocates public IPs for the API; see them with `fly ips list`.
6. DNS and certificate (below).
7. Create the first (owner) user: `fly ssh console -a diagrams-api -C "node_modules/.bin/tsx src/create-user.ts <username>"` (password from `CREATE_USER_PASSWORD` or prompt). There is no public signup; the owner invites others.

## Secrets

`SESSION_SECRET` (at least 32 characters) is a **Fly secret**, required because `AUTH_MODE=required`: `fly secrets set SESSION_SECRET="$(openssl rand -base64 48)" -a diagrams-api` (plus `DATABASE_URL` if not attached). `PORT`, `HOST=0.0.0.0`, `AUTH_MODE`, `COOKIE_SECURE` and `PLANTUML_URL` are plain values in `fly.toml`. Never set `AUTH_MODE=none` on Fly: the API refuses to start with it on a non-local `HOST`. A missing or invalid variable makes the API exit at startup with `Invalid configuration: <NAME>: <problem>` (see `fly logs`) and the deploy fails its health check, so the previous version keeps running.

## DNS and certificate

1. `fly certs add diagrams.miquelarranz.com -a diagrams-api`, then add the `CNAME` (or `A`/`AAAA`) record it prints for `diagrams` at the DNS provider of `miquelarranz.com`. Add only that record; the main site is untouched. This is done by hand.
2. `fly certs show diagrams.miquelarranz.com -a diagrams-api` until the certificate is issued.
3. Check `https://diagrams.miquelarranz.com/health` (open) and that the login page loads without a session, and that `http://diagrams.miquelarranz.com` redirects to HTTPS (`force_https = true`).

## Failed deploys and rollback

- A failing migration makes the release command fail: the deploy aborts and the old version keeps running.
- A new version that fails `/health` is not promoted either.
- To go back after a bad release: `fly releases` for the last good version, then `fly deploy --image <that image>` (`fly releases --image` lists images). Migrations are not rolled back; write a new forward migration.

## Checks

- PlantUML is private: `curl -m 5 https://diagrams-plantuml.fly.dev` must fail, and `fly ips list -a diagrams-plantuml` must be empty.
- From the API Machine: `fly ssh console -a diagrams-api -C "node -e \"fetch('http://diagrams-plantuml.internal:8080').then(r=>console.log(r.status))\""` prints `200`.
