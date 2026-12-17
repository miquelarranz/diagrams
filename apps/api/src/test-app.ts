import { createApp } from "./app";
import { createEventBus } from "./events";
import { RenderService } from "./render/render-service";
import type { Renderer } from "./render/renderer";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createShareService } from "./services/shares";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryShareStore } from "./store/shares-memory";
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
  const events = createEventBus();
  const app = createApp({
    auth,
    invites,
    library: createLibraryService(libraryStore, events),
    events,
    shares: createShareService({ shares: createMemoryShareStore(), library: libraryStore }),
    render: {
      service: new RenderService(
        { plantuml: { render } },
        { maxSourceBytes: 10_000, timeoutMs: 1000, cacheSize: 0 },
      ),
      maxBodyBytes: 100_000,
    },
  });
  const cookies: Record<string, string> = {};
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
    cookies[name] =
      `diagrams_session=${auth.createSession({ id: u.id, username: name, role: "member" })}`;
    clients[name] = client(cookies[name] as string);
  }
  return {
    app,
    events,
    cookie: (name: string) => cookies[name] as string,
    as: (name: string) => clients[name] as ReturnType<typeof client>,
  };
}
