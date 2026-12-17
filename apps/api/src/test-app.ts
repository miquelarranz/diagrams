import { createApp } from "./app";
import { createAuthService } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryUserStore } from "./store/users";

/** An app on in-memory stores with a signed-in client per user name. */
export async function libraryTestApp(usernames: string[] = ["ada", "bob"]) {
  const users = createMemoryUserStore();
  const auth = createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 });
  const invites = createInviteService({
    invites: createMemoryInviteStore(),
    users,
    ttlMs: 60_000,
  });
  const app = createApp({
    auth,
    invites,
    library: createLibraryService(createMemoryLibraryStore()),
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
