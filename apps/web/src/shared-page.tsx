import { useEffect, useState } from "react";
import { fetchSharedDiagram, sharedImageUrl } from "./api";
import { Logo } from "./logo";

type State =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error" }
  | { status: "ok"; title: string };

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
      <main className="mx-auto max-w-2xl p-8">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="mt-2 text-ink-2">This link does not exist or was revoked.</p>
      </main>
    );
  }
  if (state.status === "error") {
    return (
      <main className="mx-auto max-w-2xl p-8">
        <p role="alert">Could not load the diagram.</p>
      </main>
    );
  }
  return (
    <main className="p-8">
      <div className="mb-4">
        <Logo size={24} />
      </div>
      <h1 className="mb-4 text-xl font-semibold">{state.title}</h1>
      <img src={sharedImageUrl(token)} alt={state.title} className="max-w-full bg-paper" />
    </main>
  );
}
