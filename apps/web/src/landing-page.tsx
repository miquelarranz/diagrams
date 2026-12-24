import { Logo } from "./logo";
import { Button, Icon, type IconName } from "./ui";

const ACCESS_EMAIL = "hello@miquelarranz.com";

export const REQUEST_ACCESS_HREF = `mailto:${ACCESS_EMAIL}?subject=${encodeURIComponent("Request access to Diagrams")}`;

const SHOTS = [
  {
    label: "Component",
    src: "/landing/component.svg",
    alt: "A component diagram of a demo shop",
  },
  {
    label: "Sequence",
    src: "/landing/sequence.svg",
    alt: "A sequence diagram of a demo checkout",
  },
  { label: "Flow", src: "/landing/flow.svg", alt: "A flow diagram of a demo order process" },
];

const CAPABILITIES: { icon: IconName; text: string }[] = [
  {
    icon: "diagram",
    text: "Component, sequence and flow diagrams written as PlantUML or Mermaid, with a live preview",
  },
  { icon: "folder", text: "Folders, search, revision history and themes" },
  { icon: "drop", text: "Read-only share links and zip import and export" },
  { icon: "gear", text: "Works with Claude over MCP" },
];

const linkButton =
  "inline-flex h-[34px] items-center justify-center gap-1.5 rounded-button px-3.5 text-[13px] font-semibold max-md:h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const secondaryLink = `${linkButton} border border-line bg-card text-ink hover:bg-canvas`;

export function LandingPage({ onSignIn }: { onSignIn: () => void }) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="flex h-16 items-center px-4 sm:px-10">
        <Logo />
        <nav className="ml-auto flex items-center gap-2.5">
          <a href={REQUEST_ACCESS_HREF} className={secondaryLink}>
            Request access
          </a>
          <Button
            variant="primary"
            className="h-[34px] font-semibold max-md:h-11"
            onClick={onSignIn}
          >
            Sign in
          </Button>
        </nav>
      </header>
      <main className="mx-auto max-w-[1100px] px-4 pb-16 pt-8 sm:px-10 sm:pt-11">
        <h1 className="max-w-[760px] text-4xl font-bold leading-[1.05] tracking-[-0.03em] sm:text-[52px]">
          Write diagrams as text.{" "}
          <span className="text-accent-fg">See them drawn as you type.</span>
        </h1>
        <p className="mt-4 max-w-[640px] text-lg leading-normal text-muted">
          Organise, share and edit them with Claude.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button
            variant="primary"
            className="h-[34px] font-semibold max-md:h-11"
            onClick={onSignIn}
          >
            Sign in
          </Button>
          <a href={REQUEST_ACCESS_HREF} className={secondaryLink}>
            Request access
          </a>
        </div>
        <ul className="mt-11 grid gap-4 md:grid-cols-3">
          {SHOTS.map((s) => (
            <li key={s.src}>
              <div className="rounded-card border border-line bg-card p-3.5 shadow-card">
                <div className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-muted">
                  {s.label}
                </div>
                <div className="rounded-row bg-paper p-2">
                  <img src={s.src} alt={s.alt} className="h-auto w-full" loading="lazy" />
                </div>
              </div>
            </li>
          ))}
        </ul>
        <ul className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {CAPABILITIES.map((c) => (
            <li key={c.text} className="flex gap-2.5 text-[13.5px] leading-snug text-ink">
              <span className="flex size-7 flex-none items-center justify-center rounded-button bg-accent-soft text-accent-fg">
                <Icon name={c.icon} />
              </span>
              {c.text}
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
