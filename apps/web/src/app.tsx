import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Route, Switch, useLocation, useRoute } from "wouter";
import { AccountMenu } from "./account-menu";
import { fetchIsLocal, fetchMe, logout } from "./api";
import { DiagramEditor, EmptyState } from "./diagram-editor";
import { LandingPage } from "./landing-page";
import { LibraryTree } from "./library-tree";
import { useLiveEvents } from "./live";
import { LoginPage } from "./login-page";
import { Logo } from "./logo";
import { SearchPalette } from "./search-palette";
import { SettingsPage } from "./settings-page";
import { SharedPage } from "./shared-page";
import { useTheme } from "./theme";
import { ToastHost } from "./ui";

type Session = { status: "loading" } | { status: "out" } | { status: "in"; username: string };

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
  const [location, navigate] = useLocation();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  useTheme();

  useEffect(() => {
    void fetchIsLocal().then(setLocal);
    fetchMe()
      .then((u) => setSession(u ? { status: "in", username: u.username } : { status: "out" }))
      .catch(() => setSession({ status: "out" }));
  }, []);

  if (session.status === "loading") return null;
  if (session.status === "out" && !showLogin && window.location.pathname === "/") {
    return <LandingPage onSignIn={() => setShowLogin(true)} />;
  }
  if (session.status === "out") {
    return <LoginPage onSignedIn={(username) => setSession({ status: "in", username })} />;
  }
  if (location === "/settings") return <SettingsPage onBack={() => navigate("/")} />;
  return (
    <QueryClientProvider client={client}>
      <ToastHost>
        <Shell
          username={session.username}
          local={local}
          onSettings={() => navigate("/settings")}
          onSignOut={() => {
            client.clear();
            return logout().then(() => {
              navigate("/");
              setSession({ status: "out" });
            });
          }}
        />
      </ToastHost>
    </QueryClientProvider>
  );
}

function Shell({
  username,
  local,
  onSettings,
  onSignOut,
}: {
  username: string;
  /** Local mode: no accounts, tokens or sign-out. */
  local: boolean;
  onSettings: () => void;
  onSignOut: () => void;
}) {
  const { dark, toggle } = useTheme();
  useLiveEvents(useQueryClient());
  const [, navigate] = useLocation();
  const [, params] = useRoute("/d/:id");
  const selectedId = params?.id ?? null;
  const setSelectedId = (id: string | null) => navigate(id ? `/d/${encodeURIComponent(id)}` : "/");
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
    <div className="flex h-screen bg-canvas">
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} onSelect={setSelectedId} />
      <nav
        aria-label="Library"
        className="flex w-[272px] shrink-0 flex-col border-r border-line bg-sidebar"
      >
        <h1 className="px-[14px] pb-2.5 pt-3.5">
          <Logo />
        </h1>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <LibraryTree selectedId={selectedId} onSelect={setSelectedId} />
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center justify-end gap-3 px-6">
          <button
            type="button"
            className="flex items-center gap-2 text-sm text-muted hover:text-accent-fg"
            onClick={() => setSearchOpen(true)}
          >
            Search <kbd className="text-xs">Ctrl+K</kbd>
          </button>
          <AccountMenu
            username={username}
            local={local}
            dark={dark}
            onToggleDark={toggle}
            onSettings={onSettings}
            onSignOut={onSignOut}
          />
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-auto px-6 pb-6">
          <Switch>
            <Route path="/d/:id">{(p) => <DiagramEditor key={p.id} id={p.id} />}</Route>
            <Route>
              <EmptyState />
            </Route>
          </Switch>
        </main>
      </div>
    </div>
  );
}
