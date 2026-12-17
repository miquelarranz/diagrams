import { useEffect, useState } from "react";
import { fetchMe, logout } from "./api";
import { LoginPage } from "./login-page";

type Session = { status: "loading" } | { status: "out" } | { status: "in"; username: string };

export function App() {
  const [session, setSession] = useState<Session>({ status: "loading" });

  useEffect(() => {
    fetchMe()
      .then((u) => setSession(u ? { status: "in", username: u.username } : { status: "out" }))
      .catch(() => setSession({ status: "out" }));
  }, []);

  if (session.status === "loading") return null;
  if (session.status === "out") {
    return <LoginPage onSignedIn={(username) => setSession({ status: "in", username })} />;
  }
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">Diagrams</h1>
      <p className="mt-2 text-neutral-600">Signed in as {session.username}.</p>
      <button
        type="button"
        className="mt-4 underline"
        onClick={() => logout().then(() => setSession({ status: "out" }))}
      >
        Sign out
      </button>
    </main>
  );
}
