# Rendering

`POST /render` (authenticated) takes `{ source, themeId?, style?, preamble?, format?, output? }` (`format` defaults to `plantuml`, `output` to `svg`; `png` is also supported) and returns the image. The preamble is the theme text (`themeId`, else the user's default theme) followed by the lines for `style` (the diagram's own style, so it wins); a given `preamble` replaces both. Marked style lines (from `style` or saved in a theme) also apply to a source that does not open with `@startuml`; other theme text does not. An invalid `style` is 400. Errors: 422 invalid source (`{ error, line? }`), unknown format or remote `!include`; 413 source over `RENDER_MAX_SOURCE_BYTES`; 504 after `RENDER_TIMEOUT_MS`; 502 PlantUML server unavailable. Results are cached in an in-memory LRU (`RENDER_CACHE_SIZE`) keyed by preamble, source and output. The PlantUML server runs with `PLANTUML_SECURITY_PROFILE=SANDBOX` (no file or URL access). Renderers implement the `Renderer` interface in `apps/api/src/render/renderer.ts`.

`/render` sits behind the sign-in guard (401 without a session).



## Per-user limits

`/render` is rate limited per signed-in user (`RENDER_RATE_PER_MINUTE`, default 30, 0 disables; in memory, fixed one-minute window, `rateLimitByUser` in `apps/api/src/rate-limit.ts`). Past it: 429 `rate_limited` with a `Retry-After` header. One user's traffic never counts against another. Caps live in `apps/api/src/limits.ts` (`LIMIT_MAX_DIAGRAMS`, `RENDER_MAX_SOURCE_BYTES`, `LIMIT_MAX_REVISIONS_PER_DIAGRAM`, `LIMIT_MAX_ACTIVE_SHARE_LINKS`). Caps are enforced in the services (`createLibraryService(store, limits)`, `createShareService({ ..., limits })`), which throw `LimitError`; the library and share handlers answer 422 `{ error: "limit_exceeded", message, limit, max }`, where `limit` names the cap: `maxDiagrams` (on create), `maxSourceBytes` (on create and save), `maxRevisionsPerDiagram` (on save and restore) and `maxActiveShareLinks` (on share create, counted across the user's diagrams). Caps are per user, so one user hitting a cap never affects another.
