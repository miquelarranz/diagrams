import type { Role } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { fetchMe, logout } from "./api";
import { InvitePage } from "./invite-page";
import { InvitesPanel } from "./invites-panel";
import { LoginPage } from "./login-page";

type Session =
  { status: "loading" } | { status: "out" } | { status: "in"; username: string; role: Role };

export function App() {
  const [session, setSession] = useState<Session>({ status: "loading" });

  const inviteToken = /^\/invite\/([^/]+)\/?$/.exec(window.location.pathname)?.[1];

  useEffect(() => {
    fetchMe()
      .then((u) =>
        setSession(u ? { status: "in", username: u.username, role: u.role } : { status: "out" }),
      )
      .catch(() => setSession({ status: "out" }));
  }, []);

  if (session.status === "loading") return null;
  if (session.status === "out" && inviteToken) {
    return (
      <InvitePage
        token={inviteToken}
        onSignedIn={(username) => setSession({ status: "in", username, role: "member" })}
      />
    );
  }
  if (session.status === "out") {
    return (
      <LoginPage onSignedIn={(username, role) => setSession({ status: "in", username, role })} />
    );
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
      {session.role === "owner" && <InvitesPanel />}
    </main>
  );
}
