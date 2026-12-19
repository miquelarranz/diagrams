# Rendering

`POST /render` (authenticated) takes `{ source, themeId?, format?, output? }` (`format` defaults to `plantuml`, `output` to `svg`; `png` is also supported) and returns the image. Errors: 422 invalid source (`{ error, line? }`), unknown format or remote `!include`; 413 source over `RENDER_MAX_SOURCE_BYTES`; 504 after `RENDER_TIMEOUT_MS`; 502 PlantUML server unavailable. Results are cached in an in-memory LRU (`RENDER_CACHE_SIZE`) keyed by preamble, source and output. The PlantUML server runs with `PLANTUML_SECURITY_PROFILE=SANDBOX` (no file or URL access). Renderers implement the `Renderer` interface in `apps/api/src/render/renderer.ts`.

`/render` sits behind the sign-in guard (401 without a session).
