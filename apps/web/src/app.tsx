import type { Template } from "@diagrams/shared";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Route, Switch, useLocation, useRoute } from "wouter";
import { AccountMenu } from "./account-menu";
import { createDiagram, fetchIsLocal, fetchMe, logout } from "./api";
import { DiagramEditor, EditorShellContext } from "./diagram-editor";
import { Docks } from "./docks";
import { rememberFormat } from "./format";
import { LandingPage } from "./landing-page";
import { LibraryTree } from "./library-tree";
import { useLiveEvents } from "./live";
import { LoginPage } from "./login-page";
import { Logo } from "./logo";
import { type Creating, EmptyState, NewMenu, TemplatesSection } from "./new-menu";
import { NewSheet } from "./new-sheet";
import { SearchPalette } from "./search-palette";
import { SettingsPage } from "./settings-page";
import { SharedPage } from "./shared-page";
import { NewTemplate, TemplatePage } from "./template-page";
import { useTheme } from "./theme";
import { NewThemePage, ThemePage } from "./theme-page";
import { ConfirmDialog, Drawer, Icon, IconButton, ToastHost } from "./ui";
import { UnsavedContext } from "./unsaved";
import { useIsMobile } from "./use-mobile";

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
  // Below 768 px the sidebar lives in a drawer.
  const mobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Here, not in the tree: the drawer unmounts it on every close.
  const collapsed = useState<Set<string>>(() => new Set());
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    setCreating(null);
  }, []);
  useEffect(() => {
    if (!mobile) setDrawerOpen(false);
  }, [mobile]);
  /** Leaving from the drawer (or anywhere) closes it. */
  const goTo = (path: string) => {
    closeDrawer();
    navigate(path);
  };
  const [templateError, setTemplateError] = useState<string | null>(null);
  const fromTemplate = async (t: Template) => {
    setTemplateError(null);
    try {
      const d = await createDiagram(t.title, null, t.format, t.source);
      rememberFormat(t.format);
      await qc.invalidateQueries({ queryKey: ["diagrams"] });
      closeDrawer();
      setSelectedId(d.id);
    } catch (e) {
      setTemplateError(e instanceof Error ? e.message : "Could not create the diagram.");
      // The message is in the sidebar, which on a phone is in the drawer.
      if (mobile) setDrawerOpen(true);
    }
  };
  const [newSheetOpen, setNewSheetOpen] = useState(false);
  const openNewSheet = () => {
    closeDrawer();
    // After the drawer has gone: its focus trap would pull focus out of the sheet.
    setTimeout(() => setNewSheetOpen(true), 0);
  };
  useEffect(() => {
    if (!mobile) setNewSheetOpen(false);
  }, [mobile]);
  /** From the sheet: the name is typed in the tree, which on a phone is in the drawer. */
  const toName = useRef<Creating | null>(null);
  const nameInDrawer = (what: Creating) => {
    toName.current = what;
    setNewSheetOpen(false);
  };
  // Only once the sheet has handed focus back: done later, that would blur the field away.
  const onNewSheetClosed = () => {
    const what = toName.current;
    if (!what) return;
    toName.current = null;
    setCreating(what);
    setDrawerOpen(true);
  };
  const emptyState = (
    <EmptyState
      onNewDiagram={(format) => setCreating({ what: "diagram", format })}
      onTemplate={fromTemplate}
      onOpenSheet={mobile ? openNewSheet : undefined}
    />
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
        closeDrawer();
        // After the drawer has gone: its focus trap would pull focus out of the search field.
        setTimeout(() => setSearchOpen((o) => !o), 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeDrawer]);
  const account = (row: boolean) => (
    <AccountMenu
      row={row}
      username={username}
      local={local}
      dark={dark}
      onToggleDark={toggle}
      onSettings={() => {
        closeDrawer();
        onSettings();
      }}
      onSignOut={onSignOut}
    />
  );
  const logo = (
    <h1 className="px-[14px] pb-2.5 pt-3.5">
      <Logo />
    </h1>
  );
  const library = (
    <>
      <NewMenu
        onCreate={setCreating}
        onOpenSheet={mobile ? openNewSheet : undefined}
        onTemplate={fromTemplate}
        onManageTemplates={() => goTo("/templates")}
        onSearch={() => {
          closeDrawer();
          // After the drawer has gone: its focus trap would pull focus out of the search field.
          setTimeout(() => setSearchOpen(true), 0);
        }}
      />
      {templateError && (
        <p role="alert" className="px-3 pb-1 text-sm text-danger">
          {templateError}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto max-md:min-h-40">
        <LibraryTree
          selectedId={selectedId}
          onSelect={(id) => {
            // `null` follows a delete: stay in the drawer then.
            if (id) closeDrawer();
            setSelectedId(id);
          }}
          creating={creating}
          onCreatingDone={() => setCreating(null)}
          collapsedState={collapsed}
        />
      </div>
      <Docks onNavigate={goTo} />
    </>
  );
  return (
    <div className="flex h-screen bg-canvas max-md:h-dvh">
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
      {mobile && (
        <NewSheet
          open={newSheetOpen}
          onOpenChange={setNewSheetOpen}
          onClosed={onNewSheetClosed}
          onDiagram={(format) => nameInDrawer({ what: "diagram", format })}
          onFolder={() => nameInDrawer({ what: "folder" })}
          onTemplate={(t) => {
            setNewSheetOpen(false);
            void fromTemplate(t);
          }}
          onManageTemplates={() => {
            setNewSheetOpen(false);
            goTo("/templates");
          }}
        />
      )}
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} onSelect={setSelectedId} />
      {!mobile && (
        <nav
          aria-label="Library"
          className="flex w-[272px] shrink-0 flex-col border-r border-line bg-sidebar"
        >
          {logo}
          {library}
        </nav>
      )}
      {mobile && (
        <Drawer
          open={drawerOpen}
          onOpenChange={(o) => (o ? setDrawerOpen(true) : closeDrawer())}
          title="Library"
          returnFocus={menuButton}
        >
          <nav aria-label="Library" className="flex min-h-full flex-1 flex-col">
            <div className="flex items-center justify-between pr-1.5">
              {logo}
              <IconButton label="Close menu" className="size-11" onClick={closeDrawer}>
                <Icon name="x" />
              </IconButton>
            </div>
            {library}
            <div className="shrink-0 border-t border-line">{account(true)}</div>
          </nav>
        </Drawer>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[60px] shrink-0 items-center gap-3 px-6 max-md:gap-1.5 max-md:pl-1.5 max-md:pr-2.5">
          {mobile && (
            <IconButton
              ref={menuButton}
              label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              className="size-11 shrink-0"
              onClick={() => setDrawerOpen(true)}
            >
              <Icon name="menu" size={20} />
            </IconButton>
          )}
          <div ref={setHeaderSlot} className="flex min-w-0 flex-1 items-center" />
          {!mobile && account(false)}
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-auto px-6 pb-6 max-md:px-3 max-md:pb-3">
          <UnsavedContext.Provider value={setDirty}>
            <EditorShellContext.Provider value={editorShell}>
              <Switch>
                <Route path="/settings">
                  <SettingsPage />
                </Route>
                <Route path="/themes/new">
                  <NewThemePage />
                </Route>
                <Route path="/themes/:id">
                  {(p) => <ThemePage id={decodeURIComponent(p.id)} />}
                </Route>
                <Route path="/d/:id">
                  {(p) => <DiagramEditor key={p.id} id={p.id} fallback={emptyState} />}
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
            </EditorShellContext.Provider>
          </UnsavedContext.Provider>
        </main>
      </div>
    </div>
  );
}
