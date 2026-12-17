import { createApp } from "./app";
import { createAuthService } from "./services/auth";
import { createLibraryService } from "./services/library";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryUserStore } from "./store/users";

/** An app on in-memory stores with a signed-in client per user name. */
export async function libraryTestApp(usernames: string[] = ["ada", "bob"]) {
  const users = createMemoryUserStore();
  const auth = createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 });
  const app = createApp({ auth, library: createLibraryService(createMemoryLibraryStore()) });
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
    clients[name] = client(`diagrams_session=${auth.createSession({ id: u.id, username: name })}`);
  }
  return { app, as: (name: string) => clients[name] as ReturnType<typeof client> };
}
