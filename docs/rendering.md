# Rendering

A diagram is written in **PlantUML** (the default) or **Mermaid**. The format is chosen when the diagram is created and cannot change. Themes, Customize, click to style, export and share links work for both (what differs: [Themes](themes.md), [Zip import and export](import-export.md), [Share links](share-links.md)).

## Where a diagram is drawn

| | PlantUML | Mermaid |
| --- | --- | --- |
| Editor preview, theme and template samples | server (`POST /render` to a PlantUML server) | browser |
| SVG and PNG download | the server's SVG; the browser makes the PNG | browser (also **Copy image**) |
| Share link page | server draws the image | the visitor's browser |
| Source check for MCP | server (renders it) | server (Mermaid's parser, draws nothing) |

PlantUML is a Java program, so it runs as a server next to the API. Mermaid is a JavaScript library that draws in a browser page, where it can measure text, so the web app draws it itself: there is no second renderer to run and the preview needs no request. The server never draws Mermaid, which is why `POST /render` refuses it and a share link to a Mermaid diagram sends its source to the visitor ([Share links](share-links.md)).

The browser runs Mermaid in strict mode, with limits on source size and diagram size, and sanitises its output. A content security policy stops a source loading pictures or fonts from other sites.

## The render API

`POST /render` (authenticated) takes `{ source, themeId?, style?, preamble?, format?, output? }` (`format` defaults to `plantuml`, `output` to `svg`; `png` is also supported) and returns the image. The preamble is the theme text (`themeId`, else the user's default theme) followed by the lines for `style` (the diagram's own style, so it wins); a given `preamble` replaces both. Marked style lines (from `style` or saved in a theme) also apply to a source that does not open with `@startuml`; other theme text does not. An invalid `style` is 400. Errors: 422 invalid source (`{ error, line? }`), unknown format, `unsupported_format` for `mermaid` (drawn in the browser) or remote `!include`; 413 source over `RENDER_MAX_SOURCE_BYTES`; 504 after `RENDER_TIMEOUT_MS`; 502 PlantUML server unavailable. Results are cached in an in-memory LRU (`RENDER_CACHE_SIZE`) keyed by preamble, source and output. The PlantUML server runs with `PLANTUML_SECURITY_PROFILE=SANDBOX` (no file or URL access). Renderers implement the `Renderer` interface in `apps/api/src/render/renderer.ts`.

`/render` sits behind the sign-in guard (401 without a session).



## Preamble order

For PlantUML the server builds the preamble from, in this order:

1. The theme text: `themeId`, else the user's default theme for the format, else nothing.
2. The marked style block for `style` (`' visual style start` ... `' visual style end`, see [Visual styles](themes.md#visual-styles)).

It goes into the source after the first `@start...` line, or at the top of a source without one, so the source's own lines come last and win. Theme text without a marked block is only added to a source that opens with `@start...`.

`style` is an object with the settings that are set, for example `{ "background": "#FFFFFF", "cornerRadius": 8 }` (keys and ranges: `packages/shared/src/style.ts`). The web editor sends the diagram's own style so that unsaved changes are previewed. A raw `preamble` replaces the theme and `style` (the theme page's sample uses it). Share link images use the same order with the stored style.

## Per-user limits

`/render` is rate limited per signed-in user (`RENDER_RATE_PER_MINUTE`, default 30, 0 disables; in memory, fixed one-minute window, `rateLimitByUser` in `apps/api/src/rate-limit.ts`). Past it: 429 `rate_limited` with a `Retry-After` header. One user's traffic never counts against another. Caps live in `apps/api/src/limits.ts` (`LIMIT_MAX_DIAGRAMS`, `RENDER_MAX_SOURCE_BYTES`, `LIMIT_MAX_REVISIONS_PER_DIAGRAM`, `LIMIT_MAX_ACTIVE_SHARE_LINKS`). Caps are enforced in the services (`createLibraryService(store, limits)`, `createShareService({ ..., limits })`), which throw `LimitError`; the library and share handlers answer 422 `{ error: "limit_exceeded", message, limit, max }`, where `limit` names the cap: `maxDiagrams` (on create), `maxSourceBytes` (on create and save), `maxRevisionsPerDiagram` (on save and restore) and `maxActiveShareLinks` (on share create, counted across the user's diagrams). Caps are per user, so one user hitting a cap never affects another.
