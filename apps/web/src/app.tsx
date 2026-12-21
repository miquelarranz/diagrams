import type { Template } from "@diagrams/shared";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Route, Switch, useLocation, useRoute } from "wouter";
import { AccountMenu } from "./account-menu";
import { createDiagram, fetchIsLocal, fetchMe, logout } from "./api";
import { DiagramEditor, EditorShellContext } from "./diagram-editor";
import { Docks } from "./docks";
import { LandingPage } from "./landing-page";
import { LibraryTree } from "./library-tree";
import { useLiveEvents } from "./live";
import { LoginPage } from "./login-page";
import { Logo } from "./logo";
import { type Creating, EmptyState, NewMenu, TemplatesSection } from "./new-menu";
import { SearchPalette } from "./search-palette";
import { SettingsPage } from "./settings-page";
import { SharedPage } from "./shared-page";
import { NewTemplate, TemplatePage } from "./template-page";
import { useTheme } from "./theme";
import { NewThemePage, ThemePage } from "./theme-page";
import { ConfirmDialog, ToastHost } from "./ui";
import { UnsavedContext } from "./unsaved";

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
  const [, navigate] = useLocation();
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
  const qc = useQueryClient();
  useLiveEvents(qc);
  const [location, rawNavigate] = useLocation();
  const [, params] = useRoute("/d/:id");
  const selectedId = params?.id ?? null;
  // Pages with unsaved edits report through UnsavedContext; leaving them asks first.
  const dirty = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const setDirty = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  const here = useRef(location);
  here.current = location;
  const navigate = useCallback(
    (path: string) => {
      if (dirty.current && path !== here.current) setPending(path);
      else rawNavigate(path);
    },
    [rawNavigate],
  );
  const setSelectedId = (id: string | null) => navigate(id ? `/d/${encodeURIComponent(id)}` : "/");
  const [searchOpen, setSearchOpen] = useState(false);
  const [creating, setCreating] = useState<Creating | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const fromTemplate = async (t: Template) => {
    setTemplateError(null);
    try {
      const d = await createDiagram(t.title, null, t.source);
      await qc.invalidateQueries({ queryKey: ["diagrams"] });
      setSelectedId(d.id);
    } catch (e) {
      setTemplateError(e instanceof Error ? e.message : "Could not create the diagram.");
    }
  };
  const emptyState = (
    <EmptyState onNewDiagram={() => setCreating("diagram")} onTemplate={fromTemplate} />
  );
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const editorShell = useMemo(
    () => ({ headerSlot, local, onEditThemes: () => navigate("/themes") }),
    [headerSlot, local, navigate],
  );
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
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title="Discard unsaved changes?"
        description="You have edits that are not saved. Leaving this page will lose them."
        confirmLabel="Discard changes"
        onConfirm={() => {
          dirty.current = false;
          if (pending) rawNavigate(pending);
          setPending(null);
        }}
      />
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} onSelect={setSelectedId} />
      <nav
        aria-label="Library"
        className="flex w-[272px] shrink-0 flex-col border-r border-line bg-sidebar"
      >
        <h1 className="px-[14px] pb-2.5 pt-3.5">
          <Logo />
        </h1>
        <NewMenu
          onCreate={setCreating}
          onTemplate={fromTemplate}
          onManageTemplates={() => navigate("/templates")}
          onSearch={() => setSearchOpen(true)}
        />
        {templateError && (
          <p role="alert" className="px-3 pb-1 text-sm text-danger">
            {templateError}
          </p>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <LibraryTree
            selectedId={selectedId}
            onSelect={setSelectedId}
            creating={creating}
            onCreatingDone={() => setCreating(null)}
          />
        </div>
        <Docks onNavigate={navigate} />
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center gap-3 px-6">
          <div ref={setHeaderSlot} className="flex min-w-0 flex-1 items-center" />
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
          <UnsavedContext.Provider value={setDirty}>
            <Switch>
              <Route path="/settings">
                <SettingsPage />
              </Route>
              <Route path="/themes/new">
                <NewThemePage />
              </Route>
              <Route path="/themes/:id">{(p) => <ThemePage id={decodeURIComponent(p.id)} />}</Route>
              <Route path="/d/:id">
                {(p) => (
                  <EditorShellContext.Provider value={editorShell}>
                    <DiagramEditor key={p.id} id={p.id} fallback={emptyState} />
                  </EditorShellContext.Provider>
                )}
              </Route>
              <Route path="/templates/new">
                <NewTemplate />
              </Route>
              <Route path="/templates/:id">
                {(p) => <TemplatePage id={decodeURIComponent(p.id)} />}
              </Route>
              <Route path="/templates">
                <TemplatesSection />
              </Route>
              <Route>{emptyState}</Route>
            </Switch>
          </UnsavedContext.Provider>
        </main>
      </div>
    </div>
  );
}
