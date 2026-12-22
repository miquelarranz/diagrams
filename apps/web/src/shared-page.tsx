import { useEffect, useState } from "react";
import { fetchSharedDiagram, sharedImageUrl } from "./api";
import { Logo } from "./logo";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ok"; title: string };

function Shell({ children, badge }: { children: React.ReactNode; badge?: boolean }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="flex h-16 items-center px-4 sm:px-10">
        <Logo />
        {badge && (
          <span className="ml-auto rounded-pill border border-line bg-card px-[11px] py-[5px] text-[12.5px] font-semibold text-muted">
            Shared · read-only
          </span>
        )}
      </header>
      <main className="mx-auto max-w-[1000px] px-4 pt-3 sm:px-10">{children}</main>
    </div>
  );
}

/** Public, read-only view at /s/:token. The diagram is an <img>, never inlined markup. */
export function SharedPage({ token }: { token: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    fetchSharedDiagram(token)
      .then((d) => setState(d ? { status: "ok", title: d.title } : { status: "missing" }))
      .catch(() => setState({ status: "error" }));
  }, [token]);

  if (state.status === "loading") return null;
  if (state.status === "missing") {
    return (
      <Shell>
        <h1 className="text-2xl font-bold tracking-[-0.02em]">Not found</h1>
        <p className="mt-2 text-muted">This link does not exist or was revoked.</p>
      </Shell>
    );
  }
  if (state.status === "error") {
    return (
      <Shell>
        <h1 className="text-2xl font-bold tracking-[-0.02em]">Could not load the diagram</h1>
        <p role="alert" className="mt-2 text-muted">
          Check your connection and reload the page.
        </p>
      </Shell>
    );
  }
  return (
    <Shell badge>
      <h1 className="mb-[18px] break-words text-2xl font-bold tracking-[-0.02em]">{state.title}</h1>
      <div className="flex min-h-[320px] items-center justify-center rounded-card border border-line bg-paper p-4 shadow-card sm:min-h-[560px]">
        <img src={sharedImageUrl(token)} alt={state.title} className="h-auto max-w-full" />
      </div>
    </Shell>
  );
}
