import type { Role } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { fetchMe, logout } from "./api";
import { InvitePage } from "./invite-page";
import { InvitesPanel } from "./invites-panel";
import { LoginPage } from "./login-page";
import { SettingsPage } from "./settings-page";
import { SharedPage } from "./shared-page";

type Session =
  { status: "loading" } | { status: "out" } | { status: "in"; username: string; role: Role };

/** `/s/:token` is public: it never asks for a session. */
function sharedToken(): string | null {
  return /^\/s\/([^/]+)\/?$/.exec(window.location.pathname)?.[1] ?? null;
}

export function App() {
  const token = sharedToken();
  return token ? <SharedPage token={decodeURIComponent(token)} /> : <SignedInApp />;
}

function SignedInApp() {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [page, setPage] = useState<"home" | "settings">("home");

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
  if (page === "settings") return <SettingsPage onBack={() => setPage("home")} />;
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-semibold">Diagrams</h1>
      <p className="mt-2 text-neutral-600">Signed in as {session.username}.</p>
      <button type="button" className="mt-4 mr-4 underline" onClick={() => setPage("settings")}>
        Settings
      </button>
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
