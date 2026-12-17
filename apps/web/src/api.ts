import type { Diagram, DiagramSummary, Folder, User } from "@diagrams/shared";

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

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const b = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new ApiError(b?.message ?? `request failed (${res.status})`, res.status, b?.error);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const listFolders = () => call<Folder[]>("GET", "/folders");
export const listDiagrams = () => call<DiagramSummary[]>("GET", "/diagrams");
export const createFolder = (name: string, parentId: string | null) =>
  call<Folder>("POST", "/folders", { name, parentId });
export const renameFolder = (id: string, name: string) =>
  call<Folder>("PATCH", `/folders/${id}`, { name });
export const moveFolder = (id: string, parentId: string | null) =>
  call<Folder>("POST", `/folders/${id}/move`, { parentId });
export const deleteFolder = (id: string, confirm: boolean) =>
  call<void>("DELETE", `/folders/${id}${confirm ? "?confirm=true" : ""}`);
export const createDiagram = (title: string, folderId: string | null) =>
  call<Diagram>("POST", "/diagrams", { title, folderId });
/** Renames through a save: reads the current version first, so a rename never fails on a stale one. */
export async function renameDiagram(id: string, title: string): Promise<Diagram> {
  const current = await call<Diagram>("GET", `/diagrams/${id}`);
  return call<Diagram>("PUT", `/diagrams/${id}`, { expectedVersion: current.version, title });
}
export const moveDiagram = (id: string, folderId: string | null) =>
  call<Diagram>("POST", `/diagrams/${id}/move`, { folderId });
export const deleteDiagram = (id: string) => call<void>("DELETE", `/diagrams/${id}`);
export const searchDiagrams = (q: string) =>
  call<DiagramSummary[]>("GET", `/search?q=${encodeURIComponent(q)}`);
