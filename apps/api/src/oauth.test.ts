import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { libraryTestApp, TEST_BASE_URL } from "./test-app";

const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "k".repeat(64);
const PASSWORD = "correct horse";

const setup = () => libraryTestApp(["ada"], undefined, { password: PASSWORD });
type T = Awaited<ReturnType<typeof setup>>;

async function register(t: T) {
  const res = await t.app.request("/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ redirect_uris: [REDIRECT], client_name: "Claude" }),
  });
  return ((await res.json()) as { client_id: string }).client_id;
}
const query = (clientId: string) =>
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT,
    response_type: "code",
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    state: "xyz",
  });
const form = (fields: Record<string, string>, headers: Record<string, string> = {}) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
  body: new URLSearchParams(fields).toString(),
});
const hiddenFields = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/name="(\w+)" value="([^"]*)"/g)]
      .map((m) => [m[1], m[2]])
      .filter((e) => e[0] !== "step"),
  );
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

/** Signs in on the /authorize page and approves; returns the redirect URL. */
async function approve(t: T, clientId: string, decision = "approve") {
  const html = await (await t.app.request(`/authorize?${query(clientId)}`)).text();
  const login = await t.app.request(
    "/authorize",
    form({ ...hiddenFields(html), step: "login", username: "ada", password: PASSWORD }),
  );
  const cookie = cookieOf(login);
  const consent = hiddenFields(await login.text());
  const done = await t.app.request("/authorize", form({ ...consent, decision }, { cookie }));
  return new URL(done.headers.get("location") as string);
}

const exchange = (t: T, clientId: string, code: string) =>
  t.app.request(
    "/token",
    form({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: REDIRECT,
      code_verifier: VERIFIER,
    }),
  );

describe("OAuth for MCP connectors", () => {
  it("serves discovery documents", async () => {
    const t = await setup();
    expect(
      await (await t.app.request("/.well-known/oauth-protected-resource")).json(),
    ).toMatchObject({
      resource: `${TEST_BASE_URL}/mcp`,
      authorization_servers: [TEST_BASE_URL],
    });
    expect(
      await (await t.app.request("/.well-known/oauth-authorization-server")).json(),
    ).toMatchObject({
      code_challenge_methods_supported: ["S256"],
    });
  });

  it("shows the password login, then consent, and issues tokens that open /mcp as that user", async () => {
    const t = await setup();
    const clientId = await register(t);
    const page = await t.app.request(`/authorize?${query(clientId)}`);
    expect(await page.clone().text()).toContain('name="password"');
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");

    const redirect = await approve(t, clientId);
    expect(redirect.origin + redirect.pathname).toBe(REDIRECT);
    expect(redirect.searchParams.get("state")).toBe("xyz");
    const res = await exchange(t, clientId, redirect.searchParams.get("code") as string);
    expect(res.status).toBe(200);
    const tokens = (await res.json()) as { access_token: string; refresh_token: string };
    expect(tokens.access_token).toMatch(/^dg_oa_/);

    const mine = await t.withToken(tokens.access_token)("POST", "/diagrams", {
      title: "via oauth",
    });
    expect(mine.status).toBe(201);
    expect((await t.as("ada")("GET", "/diagrams")).body[0].title).toBe("via oauth");
    // Same limits as any token: no token management with a connector token.
    expect((await t.withToken(tokens.access_token)("GET", "/tokens")).status).toBe(403);

    // Refresh rotates; the old refresh token is spent.
    const refreshed = await t.app.request(
      "/token",
      form({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: tokens.refresh_token,
      }),
    );
    expect(refreshed.status).toBe(200);
    const again = await t.app.request(
      "/token",
      form({
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: tokens.refresh_token,
      }),
    );
    expect(again.status).toBe(400);
  });

  it("a wrong password is 401 with no session; failures are rate limited", async () => {
    const t = await setup();
    const clientId = await register(t);
    const html = await (await t.app.request(`/authorize?${query(clientId)}`)).text();
    const attempt = () =>
      t.app.request(
        "/authorize",
        form({ ...hiddenFields(html), step: "login", username: "ada", password: "nope" }),
      );
    for (let i = 0; i < 5; i++) {
      const res = await attempt();
      expect(res.status).toBe(401);
      expect(res.headers.get("set-cookie")).toBeNull();
    }
    expect((await attempt()).status).toBe(429);
  });

  it("deny redirects with access_denied and no code", async () => {
    const t = await setup();
    const url = await approve(t, await register(t), "deny");
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("code")).toBeNull();
  });

  it("refuses consent without a session or from another origin, and unknown clients", async () => {
    const t = await setup();
    const clientId = await register(t);
    const fields = {
      ...hiddenFields(await (await t.app.request(`/authorize?${query(clientId)}`)).text()),
    };
    expect(
      (await t.app.request("/authorize", form({ ...fields, decision: "approve" }))).status,
    ).toBe(403);
    const cross = await t.app.request(
      "/authorize",
      form(
        { ...fields, step: "login", username: "ada", password: PASSWORD },
        { origin: "https://evil.example" },
      ),
    );
    expect(cross.status).toBe(403);
    const unknown = await t.app.request(
      `/authorize?${query("00000000-0000-4000-8000-000000000000")}`,
    );
    expect(unknown.status).toBe(400);
  });

  it("a code works once, and a replay revokes what it produced", async () => {
    const t = await setup();
    const clientId = await register(t);
    const code = (await approve(t, clientId)).searchParams.get("code") as string;
    const first = (await (await exchange(t, clientId, code)).json()) as { access_token: string };
    expect((await t.withToken(first.access_token)("GET", "/diagrams")).status).toBe(200);
    expect((await exchange(t, clientId, code)).status).toBe(400);
    expect((await t.withToken(first.access_token)("GET", "/diagrams")).status).toBe(401);
  });

  it("refuses a wrong PKCE verifier", async () => {
    const t = await setup();
    const clientId = await register(t);
    const code = (await approve(t, clientId)).searchParams.get("code") as string;
    const res = await t.app.request(
      "/token",
      form({
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        redirect_uri: REDIRECT,
        code_verifier: "z".repeat(64),
      }),
    );
    expect(res.status).toBe(400);
  });

  it("lists grants and disconnecting one kills its tokens", async () => {
    const t = await setup();
    const clientId = await register(t);
    const code = (await approve(t, clientId)).searchParams.get("code") as string;
    const { access_token } = (await (await exchange(t, clientId, code)).json()) as {
      access_token: string;
    };
    const grants = (await t.as("ada")("GET", "/oauth/grants")).body;
    expect(grants).toHaveLength(1);
    expect(grants[0].clientName).toBe("Claude");
    expect((await t.as("ada")("DELETE", `/oauth/grants/${grants[0].id}`)).status).toBe(204);
    expect((await t.withToken(access_token)("GET", "/diagrams")).status).toBe(401);
  });
});
