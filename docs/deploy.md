# Deploy


Diagrams is not deployed by the template: there is no deploy job, no `fly.toml` and no hosting config.

## How it is run

The supported way to run it is the local Docker image ([Local mode](local-mode.md)): `docker build -t diagrams-local .` then `docker run` with a data folder, published on `127.0.0.1` only. A hosted run needs Postgres, PlantUML and the variables in `.env.example`.

## Setup

Copy `.env.example` to `.env`. With `AUTH_MODE=required` set `SESSION_SECRET`; create the owner with `pnpm --filter @diagrams/api create-user <username>` and apply migrations with `pnpm --filter @diagrams/api db:migrate`. Keep secrets out of the repo.

## Checks and rollback

`GET /health` answers when the API is up (`mode: "local"` in local mode). To go back, run the previous image or commit; migrations only move forward.

