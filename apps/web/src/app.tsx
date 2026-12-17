import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchMe, logout } from "./api";
import { LibraryTree } from "./library-tree";
import { LoginPage } from "./login-page";
import { SearchPalette } from "./search-palette";
import { useTheme } from "./theme";

type Session = { status: "loading" } | { status: "out" } | { status: "in"; username: string };

export function App() {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  useTheme();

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
    <QueryClientProvider client={client}>
      <Shell
        username={session.username}
        onSignOut={() => {
          client.clear();
          return logout().then(() => setSession({ status: "out" }));
        }}
      />
    </QueryClientProvider>
  );
}

function Shell({ username, onSignOut }: { username: string; onSignOut: () => void }) {
  const { dark, toggle } = useTheme();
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
          <span>Signed in as {username}</span>
          <button type="button" className="hover:text-accent" aria-pressed={dark} onClick={toggle}>
            {dark ? "Light mode" : "Dark mode"}
          </button>
          <button type="button" className="hover:text-accent" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Library" className="w-72 shrink-0 border-r border-rule">
          <LibraryTree selectedId={selectedId} onSelect={setSelectedId} />
        </nav>
        <main className="flex-1 p-6">
          {selectedId ? (
            <p className="text-muted">The editor opens here.</p>
          ) : (
            <p className="text-muted">Select a diagram, or create one from the library.</p>
          )}
        </main>
      </div>
    </div>
  );
}
