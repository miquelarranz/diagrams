import type {
  AccessToken,
  CreatedAccessToken,
  CreatedInvite,
  CreateThemeInput,
  Diagram,
  DiagramSummary,
  Folder,
  ImportResult,
  Invite,
  OAuthGrant,
  Revision,
  RevisionSummary,
  SharedDiagram,
  ShareLink,
  Theme,
  UpdateThemeInput,
  User,
} from "@diagrams/shared";

/** The signed-in user, or null on 401. In AUTH_MODE=none the API always answers with the local user. */
export async function fetchMe(): Promise<User | null> {
  const res = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`could not load the session (${res.status})`);
  return (await res.json()) as User;
}

/** True when the server runs in local mode (one user, no accounts or share links). */
export async function fetchIsLocal(): Promise<boolean> {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return false;
    return ((await res.json()) as { mode?: string }).mode === "local";
  } catch {
    return false;
  }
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

export async function listShareLinks(diagramId: string): Promise<ShareLink[]> {
  const res = await fetch(`/api/diagrams/${diagramId}/shares`);
  if (!res.ok) throw new Error(`could not load share links (${res.status})`);
  return (await res.json()) as ShareLink[];
}

export async function createShareLink(diagramId: string): Promise<ShareLink> {
  const res = await fetch(`/api/diagrams/${diagramId}/shares`, { method: "POST" });
  if (!res.ok) throw new Error(`could not create a share link (${res.status})`);
  return (await res.json()) as ShareLink;
}

export async function revokeShareLink(diagramId: string, token: string): Promise<void> {
  const res = await fetch(`/api/diagrams/${diagramId}/shares/${encodeURIComponent(token)}`, {
    method: "DELETE",
  });
  if (!res.ok && res.status !== 404) throw new Error(`could not revoke the link (${res.status})`);
}

/** The public page's data, or null when the token is unknown or revoked. */
export async function fetchSharedDiagram(token: string): Promise<SharedDiagram | null> {
  const res = await fetch(`/api/public/shares/${encodeURIComponent(token)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`could not load the diagram (${res.status})`);
  return (await res.json()) as SharedDiagram;
}

export const sharedImageUrl = (token: string) =>
  `/api/public/shares/${encodeURIComponent(token)}/image`;

export const shareUrl = (token: string) => `${window.location.origin}/s/${token}`;
async function json<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw new Error(`${what} failed (${res.status})`);
  return (await res.json()) as T;
}

export const listTokens = async () =>
  json<AccessToken[]>(await fetch("/api/tokens"), "loading tokens");

export const createToken = async (name: string) =>
  json<CreatedAccessToken>(
    await fetch("/api/tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    }),
    "creating the token",
  );

export async function revokeToken(id: string): Promise<void> {
  const res = await fetch(`/api/tokens/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`revoking the token failed (${res.status})`);
}

export const listGrants = async () =>
  json<OAuthGrant[]>(await fetch("/api/oauth/grants"), "loading connectors");

export async function revokeGrant(id: string): Promise<void> {
  const res = await fetch(`/api/oauth/grants/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`disconnecting failed (${res.status})`);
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
export const createDiagram = (title: string, folderId: string | null, source?: string) =>
  call<Diagram>("POST", "/diagrams", {
    title,
    folderId,
    ...(source === undefined ? {} : { source }),
  });

export const listThemes = () => call<Theme[]>("GET", "/themes");
export const createTheme = (input: CreateThemeInput) => call<Theme>("POST", "/themes", input);
export const updateTheme = (id: string, input: UpdateThemeInput) =>
  call<Theme>("PATCH", `/themes/${id}`, input);
export const deleteTheme = (id: string) => call<void>("DELETE", `/themes/${id}`);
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

/** Uploads a zip of diagram files; the API creates the folders and diagrams in it. */
export async function importZip(file: File): Promise<ImportResult> {
  const form = new FormData();
  form.set("file", file);
  const res = await fetch("/api/import", {
    method: "POST",
    credentials: "same-origin",
    body: form,
  });
  if (!res.ok) {
    const b = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new ApiError(b?.message ?? `import failed (${res.status})`, res.status, b?.error);
  }
  return (await res.json()) as ImportResult;
}

export const getDiagram = (id: string) => call<Diagram>("GET", `/diagrams/${id}`);
/** A save. A stale `expectedVersion` rejects with an `ApiError` of status 409. */
export const saveDiagram = (
  id: string,
  expectedVersion: number,
  source: string,
  /** Only sent when given: a string sets the diagram's own theme, null clears it. */
  themeId?: string | null,
) =>
  call<Diagram>("PUT", `/diagrams/${id}`, {
    expectedVersion,
    source,
    ...(themeId === undefined ? {} : { themeId }),
  });
export const listRevisions = (id: string) =>
  call<RevisionSummary[]>("GET", `/diagrams/${id}/revisions`);
export const getRevision = (id: string, version: number) =>
  call<Revision>("GET", `/diagrams/${id}/revisions/${version}`);
export const restoreRevision = (id: string, version: number, expectedVersion: number) =>
  call<Diagram>("POST", `/diagrams/${id}/revisions/${version}/restore`, { expectedVersion });

/** Renders PlantUML to SVG. Rejects with an `ApiError` carrying the renderer's message on invalid source. */
export async function renderSvg(
  source: string,
  signal?: AbortSignal,
  /** `themeId` is the diagram's own theme; without it the default theme applies. `preamble` tries raw text. */
  style: { themeId?: string | null; preamble?: string } = {},
): Promise<Blob> {
  const res = await fetch("/api/render", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      source,
      output: "svg",
      ...(style.themeId ? { themeId: style.themeId } : {}),
      ...(style.preamble === undefined ? {} : { preamble: style.preamble }),
    }),
    signal,
  });
  if (!res.ok) {
    const b = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    throw new ApiError(b?.message ?? b?.error ?? `render failed (${res.status})`, res.status);
  }
  return res.blob();
}
