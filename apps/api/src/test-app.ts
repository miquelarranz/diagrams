import { createApp } from "./app";
import { RenderService } from "./render/render-service";
import type { Renderer } from "./render/renderer";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createShareService } from "./services/shares";
import { createThemeService } from "./services/themes";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryShareStore } from "./store/shares-memory";
import { createMemoryThemeStore } from "./store/themes-memory";
import { createMemoryUserStore } from "./store/users";

/** An app on in-memory stores with a signed-in client per user name. */
export async function libraryTestApp(
  usernames: string[] = ["ada", "bob"],
  render: Renderer["render"] = async (source) => ({
    body: new TextEncoder().encode(`<svg><!-- ${source} --></svg>`),
    contentType: "image/svg+xml",
  }),
) {
  const users = createMemoryUserStore();
  const auth = createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 });
  const invites = createInviteService({
    invites: createMemoryInviteStore(),
    users,
    ttlMs: 60_000,
  });
  const libraryStore = createMemoryLibraryStore();
  const themeStore = createMemoryThemeStore();
  const themes = createThemeService({ themes: themeStore, library: libraryStore });
  const app = createApp({
    auth,
    invites,
    library: createLibraryService(libraryStore, themeStore),
    themes,
    shares: createShareService({ shares: createMemoryShareStore(), library: libraryStore, themes }),
    render: {
      service: new RenderService(
        { plantuml: { render } },
        { maxSourceBytes: 10_000, timeoutMs: 1000, cacheSize: 0 },
      ),
      maxBodyBytes: 100_000,
    },
  });
  const clients: Record<string, ReturnType<typeof client>> = {};
  const client = (cookie: string) => async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  for (const name of usernames) {
    const u = await users.create({ username: name, passwordHash: "!" });
    clients[name] = client(
      `diagrams_session=${auth.createSession({ id: u.id, username: name, role: "member" })}`,
    );
  }
  return { app, as: (name: string) => clients[name] as ReturnType<typeof client> };
}
