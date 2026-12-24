# Diagrams

Diagram builder: React web app and Hono API for PlantUML and Mermaid diagrams. PlantUML is drawn by a PlantUML server, Mermaid in your browser ([Rendering](docs/rendering.md#where-a-diagram-is-drawn)). Licence: MIT (`LICENSE`). Your diagrams are plain `.puml` and `.mmd` files in a folder you choose, edited with a live preview, or hosted with accounts and share links.

![The editor in light mode: library sidebar, source and rendered preview](docs/screenshots/editor.png)

## Features

- Two formats, PlantUML and Mermaid; themes, Customize, click to style, export and share links work for both.
- Live editor with an SVG preview, per-diagram history and conflict-safe saves.
- A Customize panel to restyle one diagram with pickers, on top of its theme, and save the result as a new theme.
- Library of folders and diagrams, search (Ctrl/Cmd+K), starter templates and themes.
- Zip import and export, and read-only share links (hosted install).
- MCP server for Claude Code and claude.ai: list, read, create, update and move diagrams.
- Local mode: no database, no login, files on disk that you can also edit with git or an agent.
- Hosted mode: Postgres, sign-in with accounts made by command, personal access tokens and OAuth.

## Quick start

Needs Docker. One image holds the web app, the API in local mode and PlantUML. No database, no account.

```sh
mkdir -p ~/diagrams
docker build -t diagrams-local .
docker run --rm -v ~/diagrams:/data -p 127.0.0.1:8080:8080 --user "$(id -u):$(id -g)" diagrams-local
```

Open <http://localhost:8080>. Keep the `127.0.0.1:` in the port mapping: local mode has no sign-in. Details, the folder layout and compose: [Local mode](docs/local-mode.md). To run from source see [Local development](docs/local-development.md).

## Documentation

See the [docs index](docs/README.md). Main pages:

- [Local mode and hosted](docs/local-mode.md), [Local development](docs/local-development.md), [Layout](docs/layout.md), [Architecture](docs/architecture.md)
- [Sign-in](docs/sign-in.md), [Folders and diagrams API](docs/api.md), [Rendering](docs/rendering.md)
- [Themes and templates](docs/themes.md), [Zip import and export](docs/import-export.md), [Share links](docs/share-links.md)
- [MCP server](docs/mcp.md), [Deploy](docs/deploy.md), [Verify a change](docs/verify.md)

## Decisions

Technical choices are recorded in [`docs/decisions`](docs/decisions): [start from project-template](docs/decisions/0001-start-from-project-template.md).

## Template

Generated and kept up to date with [project-template](https://github.com/miquelarranz/project-template). Update tooling files with `copier update`; `README.md`, `CLAUDE.md` and `docs/` are yours and never overwritten.
