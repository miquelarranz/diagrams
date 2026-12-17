import type { AccessToken, OAuthGrant } from "@diagrams/shared";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { createToken, listGrants, listTokens, revokeGrant, revokeToken } from "./api";

/** Access tokens and connectors for the MCP server (`<this site>/mcp`). */
export function SettingsPage({ onBack }: { onBack: () => void }) {
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, g] = await Promise.all([listTokens(), listGrants()]);
      setTokens(t);
      setGrants(g);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setSecret((await createToken(name)).token);
      setName("");
    });
  };

  return (
    <main className="mx-auto max-w-2xl p-8">
      <button type="button" className="underline" onClick={onBack}>
        Back
      </button>
      <h1 className="mt-2 text-2xl font-semibold">Settings</h1>
      {error && (
        <p role="alert" className="mt-2 text-red-700">
          {error}
        </p>
      )}

      <h2 className="mt-6 text-lg font-medium">Access tokens</h2>
      <p className="text-sm text-neutral-600">
        Use a token as <code>Authorization: Bearer ...</code> against{" "}
        <code>{`${location.origin}/mcp`}</code>. A token can only use the MCP tools.
      </p>
      <form onSubmit={create} className="mt-3 flex gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          Token name
          <input
            className="rounded border px-2 py-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={100}
          />
        </label>
        <button type="submit" className="self-end rounded border px-3 py-1">
          Create token
        </button>
      </form>
      {secret && (
        <p className="mt-3 rounded border p-2 text-sm">
          Copy it now, it is shown once: <code className="break-all">{secret}</code>
        </p>
      )}
      <ul className="mt-3 flex flex-col gap-2">
        {tokens.map((t) => (
          <li key={t.id} className="flex items-center justify-between text-sm">
            <span>
              {t.name}
              {t.revokedAt ? " (revoked)" : ""}
              <span className="text-neutral-500">
                {" "}
                created {t.createdAt.slice(0, 10)}
                {t.lastUsedAt ? `, last used ${t.lastUsedAt.slice(0, 10)}` : ", never used"}
              </span>
            </span>
            {!t.revokedAt && (
              <button
                type="button"
                className="underline"
                aria-label={`Revoke ${t.name}`}
                onClick={() => void run(() => revokeToken(t.id))}
              >
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-lg font-medium">Connectors</h2>
      {grants.length === 0 && <p className="text-sm text-neutral-600">None connected.</p>}
      <ul className="mt-3 flex flex-col gap-2">
        {grants.map((g) => (
          <li key={g.id} className="flex items-center justify-between text-sm">
            <span>
              {g.clientName}
              <span className="text-neutral-500"> since {g.issuedAt.slice(0, 10)}</span>
            </span>
            <button
              type="button"
              className="underline"
              aria-label={`Disconnect ${g.clientName}`}
              onClick={() => void run(() => revokeGrant(g.id))}
            >
              Disconnect
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
