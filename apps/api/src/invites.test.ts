import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { createAuthService, hashPassword } from "./services/auth";
import { createInviteService } from "./services/invites";
import { createLibraryService } from "./services/library";
import { createMemoryInviteStore } from "./store/invites";
import { createMemoryLibraryStore } from "./store/library-memory";
import { createMemoryUserStore } from "./store/users";

async function setup() {
  let time = Date.now();
  const users = createMemoryUserStore();
  const owner = await users.create({
    username: "owner",
    passwordHash: await hashPassword("owner password"),
    role: "owner",
  });
  const owner2 = await users.create({
    username: "owner2",
    passwordHash: await hashPassword("owner password"),
    role: "owner",
  });
  const auth = createAuthService({ users, sessionSecret: "s".repeat(32), sessionTtlSeconds: 3600 });
  const invites = createInviteService({
    invites: createMemoryInviteStore(),
    users,
    ttlMs: 60_000,
    now: () => time,
  });
  const app = createApp({
    auth,
    invites,
    library: createLibraryService(createMemoryLibraryStore()),
  });
  const cookieFor = (u: typeof owner) =>
    `diagrams_session=${auth.createSession({ id: u.id, username: u.username, role: u.role })}`;
  const call = (path: string, init: RequestInit & { cookie?: string } = {}) =>
    app.request(path, {
      ...init,
      headers: {
        "content-type": "application/json",
        ...(init.cookie ? { cookie: init.cookie } : {}),
      },
    });
  const createInvite = async (cookie = cookieFor(owner)) =>
    (await (await call("/invites", { method: "POST", cookie })).json()) as {
      id: string;
      token: string;
    };
  const accept = (token: string, username = "bob", password = "bob's password") =>
    call(`/auth/invites/${token}/accept`, {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  return {
    app,
    call,
    users,
    auth,
    owner,
    owner2,
    cookieFor,
    createInvite,
    accept,
    advance: (ms: number) => {
      time += ms;
    },
  };
}

describe("invites", () => {
  it("lets one person sign up once and sign in as a member", async () => {
    const { call, createInvite, accept, users } = await setup();
    const { token } = await createInvite();
    const res = await accept(token);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ username: "bob", role: "member" });
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect((await call("/auth/me", { cookie })).status).toBe(200);
    expect((await users.findByUsername("bob"))?.passwordHash).not.toContain("bob's password");
    expect((await accept(token, "eve")).status).toBe(404);
    expect(await users.findByUsername("eve")).toBeNull();
  });

  it("refuses an expired invite", async () => {
    const { createInvite, accept, advance, call } = await setup();
    const { token } = await createInvite();
    advance(61_000);
    expect((await accept(token)).status).toBe(404);
    expect((await call(`/auth/invites/${token}`)).status).toBe(404);
  });

  it("refuses a revoked invite", async () => {
    const { call, createInvite, accept, cookieFor, owner } = await setup();
    const { id, token } = await createInvite();
    const res = await call(`/invites/${id}`, { method: "DELETE", cookie: cookieFor(owner) });
    expect(res.status).toBe(204);
    expect((await accept(token)).status).toBe(404);
  });

  it("refuses an unknown token and a malformed body", async () => {
    const { accept, createInvite, call } = await setup();
    expect((await accept("nope")).status).toBe(404);
    const { token } = await createInvite();
    const bad = await call(`/auth/invites/${token}/accept`, {
      method: "POST",
      body: JSON.stringify({ username: "bob", password: "short" }),
    });
    expect(bad.status).toBe(400);
    expect((await accept(token)).status).toBe(201);
  });

  it("keeps the invite usable after a taken username", async () => {
    const { accept, createInvite } = await setup();
    const { token } = await createInvite();
    expect((await accept(token, "owner")).status).toBe(409);
    expect((await accept(token, "bob")).status).toBe(201);
  });

  it("reports a pending invite as valid", async () => {
    const { call, createInvite } = await setup();
    const { token } = await createInvite();
    expect((await call(`/auth/invites/${token}`)).status).toBe(200);
  });

  it("is owner-only: members and anonymous callers are refused", async () => {
    const { call, createInvite, accept } = await setup();
    const { id, token } = await createInvite();
    const member = await accept(token);
    const cookie = (member.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect((await call("/invites", { method: "POST", cookie })).status).toBe(403);
    expect((await call("/invites", { cookie })).status).toBe(403);
    expect((await call(`/invites/${id}`, { method: "DELETE", cookie })).status).toBe(403);
    expect((await call("/invites", { method: "POST" })).status).toBe(401);
    expect((await call("/invites")).status).toBe(401);
  });

  it("scopes invites to the owner who made them", async () => {
    const { call, createInvite, cookieFor, owner, owner2, accept } = await setup();
    const { id, token } = await createInvite(cookieFor(owner));
    const list = await call("/invites", { cookie: cookieFor(owner2) });
    expect(await list.json()).toEqual([]);
    const del = await call(`/invites/${id}`, { method: "DELETE", cookie: cookieFor(owner2) });
    expect(del.status).toBe(404);
    expect((await accept(token)).status).toBe(201);
  });

  it("lists statuses and never exposes tokens", async () => {
    const { call, createInvite, cookieFor, owner, accept } = await setup();
    const a = await createInvite();
    await createInvite();
    await accept(a.token);
    const list = (await (await call("/invites", { cookie: cookieFor(owner) })).json()) as {
      status: string;
    }[];
    expect(list.map((i) => i.status).sort()).toEqual(["pending", "used"]);
    expect(JSON.stringify(list)).not.toContain(a.token);
  });

  it("cannot revoke a used invite", async () => {
    const { call, createInvite, accept, cookieFor, owner } = await setup();
    const { id, token } = await createInvite();
    await accept(token);
    const res = await call(`/invites/${id}`, { method: "DELETE", cookie: cookieFor(owner) });
    expect(res.status).toBe(404);
  });

  it("never shows an owner's diagrams to an invited member", async () => {
    const { call, createInvite, accept, cookieFor, owner } = await setup();
    const created = await call("/diagrams", {
      method: "POST",
      cookie: cookieFor(owner),
      body: JSON.stringify({ title: "secret", source: "@startuml\n@enduml" }),
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    const { token } = await createInvite();
    const member = await accept(token);
    const cookie = (member.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    expect(await (await call("/diagrams", { cookie })).json()).toEqual([]);
    expect((await call(`/diagrams/${id}`, { cookie })).status).toBe(404);
  });
});
