import { type FormEvent, useEffect, useState } from "react";
import { acceptInvite, checkInvite } from "./api";

/** Shown at `/invite/<token>`: sets a username and password for a new member account. */
export function InvitePage({
  token,
  onSignedIn,
}: {
  token: string;
  onSignedIn: (username: string) => void;
}) {
  const [valid, setValid] = useState<boolean | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    checkInvite(token)
      .then(setValid)
      .catch(() => setValid(false));
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await acceptInvite(token, username, password);
      window.history.replaceState(null, "", "/");
      onSignedIn(user.username);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (valid === null) return null;
  if (!valid) {
    return (
      <main className="mx-auto max-w-sm p-8">
        <h1 className="text-2xl font-semibold">Invite not valid</h1>
        <p role="alert" className="mt-2 text-neutral-600">
          This invite is expired, used or revoked. Ask the owner for a new one.
        </p>
      </main>
    );
  }
  return (
    <main className="mx-auto max-w-sm p-8">
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Username
          <input
            className="rounded border px-2 py-1"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Password
          <input
            className="rounded border px-2 py-1"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-neutral-900 px-3 py-1.5 text-white disabled:opacity-50"
        >
          Create account
        </button>
      </form>
    </main>
  );
}
