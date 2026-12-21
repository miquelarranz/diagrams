import { LogoIcon } from "./logo";

const ACCESS_EMAIL = "hello@miquelarranz.com";

export const REQUEST_ACCESS_HREF = `mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent("Request access to Diagrams")}`;

const SHOTS = [
  { src: "/landing/component.svg", alt: "A component diagram of a demo shop" },
  { src: "/landing/sequence.svg", alt: "A sequence diagram of a demo checkout" },
  { src: "/landing/flow.svg", alt: "A flow diagram of a demo order process" },
];

const CAPABILITIES = [
  "Component, sequence and flow diagrams written as PlantUML, with a live preview",
  "Folders, search, revision history and themes",
  "Read-only share links and zip import and export",
  "Works with Claude over MCP",
];

export function LandingPage({ onSignIn }: { onSignIn: () => void }) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-8 sm:py-16">
      <h1 className="flex items-center gap-4 text-3xl font-semibold sm:text-5xl">
        <LogoIcon size={48} />
        Diagrams
      </h1>
      <p className="mt-4 text-lg text-muted">
        Write diagrams as text and see them drawn as you type, then organise, share and edit them
        with Claude.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={onSignIn} className="rounded bg-accent px-4 py-2 text-white">
          Sign in
        </button>
        <a href={REQUEST_ACCESS_HREF} className="rounded border px-4 py-2">
          Request access
        </a>
      </div>
      <ul className="mt-10 grid gap-4 sm:grid-cols-3">
        {SHOTS.map((s) => (
          <li key={s.src}>
            <img
              src={s.src}
              alt={s.alt}
              className="w-full rounded border bg-paper"
              loading="lazy"
            />
          </li>
        ))}
      </ul>
      <ul className="mt-10 list-disc space-y-2 pl-5">
        {CAPABILITIES.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
    </main>
  );
}
