import type { CreatedInvite, Invite, User } from "@diagrams/shared";

/** The signed-in user, or null on 401. In AUTH_MODE=none the API always answers with the local user. */
export async function fetchMe(): Promise<User | null> {
  const res = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`could not load the session (${res.status})`);
  return (await res.json()) as User;
}

export async function login(username: string, password: string): Promise<User> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (res.ok) return (await res.json()) as User;
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  throw new Error(body?.message ?? "sign-in failed");
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" });
}

async function failure(res: Response, fallback: string): Promise<Error> {
  const body = (await res.json().catch(() => null)) as { message?: string } | null;
  return new Error(body?.message ?? fallback);
}

/** Whether an invite token can still be accepted. */
export async function checkInvite(token: string): Promise<boolean> {
  const res = await fetch(`/api/auth/invites/${encodeURIComponent(token)}`);
  return res.ok;
}

export async function acceptInvite(
  token: string,
  username: string,
  password: string,
): Promise<User> {
  const res = await fetch(`/api/auth/invites/${encodeURIComponent(token)}/accept`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (res.ok) return (await res.json()) as User;
  throw await failure(res, "could not create the account");
}

export async function listInvites(): Promise<Invite[]> {
  const res = await fetch("/api/invites");
  if (!res.ok) throw await failure(res, "could not load invites");
  return (await res.json()) as Invite[];
}

export async function createInvite(): Promise<CreatedInvite> {
  const res = await fetch("/api/invites", { method: "POST" });
  if (!res.ok) throw await failure(res, "could not create the invite");
  return (await res.json()) as CreatedInvite;
}

export async function revokeInvite(id: string): Promise<void> {
  const res = await fetch(`/api/invites/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw await failure(res, "could not revoke the invite");
}
