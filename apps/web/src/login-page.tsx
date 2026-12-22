import { type FormEvent, useState } from "react";
import { login } from "./api";
import { REQUEST_ACCESS_HREF } from "./landing-page";
import { LogoIcon } from "./logo";
import { Button, Field, inputClass } from "./ui";

const REQUEST_ACCESS = "Request access";

export function LoginPage({ onSignedIn }: { onSignedIn: (username: string) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const user = await login(username, password);
      onSignedIn(user.username);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-8 text-ink">
      <div className="w-full max-w-[380px] rounded-dialog border border-line bg-card px-7 py-[30px] shadow-card">
        <div className="mb-[18px]">
          <LogoIcon size={40} />
        </div>
        <h1 className="text-[22px] font-bold tracking-[-0.02em]">Sign in</h1>
        <p className="mb-5 mt-1 text-[13.5px] text-muted">to your diagrams</p>
        <form onSubmit={submit} className="flex flex-col gap-3.5">
          <Field label="Username">
            {(id) => (
              <input
                id={id}
                className={`${inputClass} max-md:min-h-11 max-md:text-base`}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            )}
          </Field>
          <Field label="Password">
            {(id) => (
              <input
                id={id}
                className={`${inputClass} max-md:min-h-11 max-md:text-base`}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            )}
          </Field>
          {error && (
            <p role="alert" className="text-[13px] text-danger">
              {error}
            </p>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={busy}
            className="mt-1.5 h-10 max-md:h-11"
          >
            Sign in
          </Button>
        </form>
        <p className="mt-3.5 text-center text-[13px] text-muted">
          No account?{" "}
          <a
            href={REQUEST_ACCESS_HREF}
            className="font-semibold text-accent-fg max-md:inline-block max-md:py-3"
          >
            {REQUEST_ACCESS}
          </a>
        </p>
      </div>
    </main>
  );
}
