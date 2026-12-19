import type { Role } from "@diagrams/shared";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchIsLocal, fetchMe, logout } from "./api";
import { DiagramEditor } from "./diagram-editor";
import { InvitePage } from "./invite-page";
import { InvitesPanel } from "./invites-panel";
import { LandingPage } from "./landing-page";
import { LibraryTree } from "./library-tree";
import { useLiveEvents } from "./live";
import { LoginPage } from "./login-page";
import { SearchPalette } from "./search-palette";
import { SettingsPage } from "./settings-page";
import { SharedPage } from "./shared-page";
import { useTheme } from "./theme";
import { ThemesPanel } from "./themes-panel";
import { TransferButtons } from "./transfer-buttons";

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
  const [local, setLocal] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [page, setPage] = useState<"home" | "settings">("home");
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  useTheme();

  const inviteToken = /^\/invite\/([^/]+)\/?$/.exec(window.location.pathname)?.[1];

  useEffect(() => {
    void fetchIsLocal().then(setLocal);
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
  if (session.status === "out" && !showLogin && window.location.pathname === "/") {
    return <LandingPage onSignIn={() => setShowLogin(true)} />;
  }
  if (session.status === "out") {
    return (
      <LoginPage onSignedIn={(username, role) => setSession({ status: "in", username, role })} />
    );
  }
  if (page === "settings") return <SettingsPage onBack={() => setPage("home")} />;
  return (
    <QueryClientProvider client={client}>
      <Shell
        username={session.username}
        role={session.role}
        local={local}
        onSettings={() => setPage("settings")}
        onSignOut={() => {
          client.clear();
          return logout().then(() => setSession({ status: "out" }));
        }}
      />
    </QueryClientProvider>
  );
}

function Shell({
  username,
  role,
  local,
  onSettings,
  onSignOut,
}: {
  username: string;
  role: Role;
  /** Local mode: no accounts, tokens or sign-out. */
  local: boolean;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  const { dark, toggle } = useTheme();
  useLiveEvents(useQueryClient());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex h-screen flex-col">
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} onSelect={setSelectedId} />
      <header className="flex items-center justify-between border-b border-rule px-4 py-2">
        <h1 className="font-heading text-xl">Diagrams</h1>
        <div className="flex items-center gap-3 text-sm text-muted">
          <button type="button" className="hover:text-accent" onClick={() => setSearchOpen(true)}>
            Search <kbd className="text-xs">Ctrl+K</kbd>
          </button>
          <TransferButtons />
          {!local && <span>Signed in as {username}</span>}
          <button type="button" className="hover:text-accent" aria-pressed={dark} onClick={toggle}>
            {dark ? "Light mode" : "Dark mode"}
          </button>
          {!local && (
            <>
              <button type="button" className="hover:text-accent" onClick={onSettings}>
                Settings
              </button>
              <button type="button" className="hover:text-accent" onClick={onSignOut}>
                Sign out
              </button>
            </>
          )}
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Library" className="w-72 shrink-0 border-r border-rule">
          <LibraryTree selectedId={selectedId} onSelect={setSelectedId} />
        </nav>
        <main className="min-w-0 flex-1 p-6">
          {selectedId ? (
            <DiagramEditor key={selectedId} id={selectedId} />
          ) : (
            <p className="text-muted">Select a diagram, or create one from the library.</p>
          )}
          <ThemesPanel />
          {role === "owner" && !local && <InvitesPanel />}
        </main>
      </div>
    </div>
  );
}
