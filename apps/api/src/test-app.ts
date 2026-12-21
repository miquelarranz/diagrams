import { createApp } from "./app";
import { createEventBus } from "./events";
import type { Limits } from "./limits";
import { withMcp } from "./mcp-endpoint";
import { withOAuth } from "./oauth-endpoint";
import { createRateLimiter } from "./rate-limit";
import { RenderService } from "./render/render-service";
import type { Renderer } from "./render/renderer";
import { createRenderValidator } from "./render/validator";
import { createAuthService, hashPassword } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createOAuthService } from "./services/oauth";
import { createShareService } from "./services/shares";
import { createTemplateService } from "./services/templates";
import { createThemeService } from "./services/themes";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { MemoryOAuthStore } from "./store/oauth-store-memory";
import { createMemoryShareStore } from "./store/shares-memory";
import { createMemoryTemplateStore } from "./store/templates-memory";
import { createMemoryThemeStore } from "./store/themes-memory";
import { createMemoryTokenStore } from "./store/token-store-memory";
import { createMemoryUserStore } from "./store/users";

export const TEST_BASE_URL = "http://diagrams.test";

/**
 * An app on in-memory stores with a signed-in client per user name. `app` is the full server:
 * `/mcp` and the OAuth endpoints in front of the API. `render` stands in for the PlantUML server.
 */
export async function libraryTestApp(
  usernames: string[] = ["ada", "bob"],
  render: Renderer["render"] = async (source) => ({
    body: new TextEncoder().encode(`<svg><!-- ${source} --></svg>`),
    contentType: "image/svg+xml",
  }),
  /** `password`: gives every user this password (otherwise they cannot sign in with one). */
  options: { password?: string; limits?: Limits } = {},
) {
  const users = createMemoryUserStore();
  const oauthStore = new MemoryOAuthStore();
  const auth = createAuthService({
    users,
    tokens: createMemoryTokenStore(),
    oauth: oauthStore,
    sessionSecret: "s".repeat(32),
    sessionTtlSeconds: 3600,
  });
  const invites = createInviteService({
    invites: createMemoryInviteStore(),
    users,
    ttlMs: 60_000,
  });
  const oauth = createOAuthService(oauthStore, auth, { resource: `${TEST_BASE_URL}/mcp` });
  const loginLimiter = createRateLimiter(5, 15 * 60_000);
  const libraryStore = createMemoryLibraryStore();
  const renderService = new RenderService(
    { plantuml: { render } },
    { maxSourceBytes: 10_000, timeoutMs: 1000, cacheSize: 0 },
  );
  const events = createEventBus();
  const themeStore = createMemoryThemeStore();
  const themes = createThemeService({ themes: themeStore, library: libraryStore });
  const api = createApp({
    auth,
    oauth,
    invites,
    loginLimiter,
    library: createLibraryService(libraryStore, options.limits, themeStore, events),
    events,
    themes,
    templates: createTemplateService({ templates: createMemoryTemplateStore() }),
    shares: createShareService({
      shares: createMemoryShareStore(),
      library: libraryStore,
      limits: options.limits,
      themes,
    }),
    render: { service: renderService, maxBodyBytes: 100_000 },
  });
  const app = withMcp(
    withOAuth(api, auth, oauth, { baseUrl: TEST_BASE_URL, secureCookies: false, loginLimiter }),
    { publicUrl: TEST_BASE_URL, validate: createRenderValidator(renderService) },
  );
  const client =
    (headers: Record<string, string>) => async (method: string, path: string, body?: unknown) => {
      const res = await app.request(path, {
        method,
        headers: {
          ...headers,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    };
  const clients: Record<string, ReturnType<typeof client>> = {};
  const ids: Record<string, string> = {};
  const cookies: Record<string, string> = {};
  const passwordHash = options.password ? await hashPassword(options.password) : "!";
  for (const name of usernames) {
    const u = await users.create({ username: name, passwordHash });
    ids[name] = u.id;
    cookies[name] =
      `diagrams_session=${auth.createSession({ id: u.id, username: name, role: "member" })}`;
    clients[name] = client({ cookie: cookies[name] });
  }
  return {
    app,
    events,
    auth,
    oauth,
    oauthStore,
    as: (name: string) => clients[name] as ReturnType<typeof client>,
    /** A client that sends `Authorization: Bearer <token>` instead of a session cookie. */
    withToken: (token: string) => client({ authorization: `Bearer ${token}` }),
    cookie: (name: string) => cookies[name] as string,
    userId: (name: string) => ids[name] as string,
  };
}
