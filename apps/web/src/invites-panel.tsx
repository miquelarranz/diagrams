import type { Invite } from "@diagrams/shared";
import { useCallback, useEffect, useState } from "react";
import { createInvite, listInvites, revokeInvite } from "./api";

/** Owner-only: create single-use invite links and revoke pending ones. */
export function InvitesPanel() {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      listInvites()
        .then(setInvites)
        .catch((e: Error) => setError(e.message)),
    [],
  );
  useEffect(() => {
    refresh();
  }, [refresh]);

  async function create() {
    setError(null);
    try {
      const created = await createInvite();
      setLink(`${window.location.origin}/invite/${created.token}`);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function revoke(id: string) {
    setError(null);
    try {
      await revokeInvite(id);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">Invites</h2>
      <button type="button" className="mt-2 underline" onClick={create}>
        Create invite link
      </button>
      {link && (
        <p className="mt-2 text-sm">
          Share this link once, it is not shown again: <code className="break-all">{link}</code>
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      )}
      <ul className="mt-2 text-sm">
        {invites.map((i) => (
          <li key={i.id} className="flex gap-3">
            <span>
              {i.status}, expires {new Date(i.expiresAt).toLocaleString()}
            </span>
            {i.status === "pending" && (
              <button type="button" className="underline" onClick={() => revoke(i.id)}>
                Revoke
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
