import type { AccessToken, OAuthGrant } from "@diagrams/shared";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { createToken, listGrants, listTokens, revokeGrant, revokeToken } from "./api";
import { useTheme } from "./theme";
import { Button, ConfirmDialog, Field, Icon, inputClass, Segmented } from "./ui";

const SECTIONS = [
  { id: "tokens", label: "Access tokens" },
  { id: "connectors", label: "Connectors" },
  { id: "appearance", label: "Appearance" },
] as const;

function SectionCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-4 overflow-hidden rounded-card border border-line bg-card p-5 shadow-card"
    >
      <h2 id={`${id}-title`} className="text-[15px] font-semibold text-ink">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({
  title,
  detail,
  dim,
  action,
}: {
  title: string;
  detail: string;
  dim?: boolean;
  action?: ReactNode;
}) {
  return (
    <li
      className={`flex min-h-12 items-center gap-3 border-t border-line py-2 ${dim ? "opacity-55" : ""}`}
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-button bg-canvas text-muted">
        <Icon name="gear" size={15} />
      </span>
      <div className="min-w-0 leading-snug">
        <div className="truncate text-[13.5px] font-semibold text-ink">{title}</div>
        <div className="text-xs text-muted">{detail}</div>
      </div>
      {action && <div className="ml-auto">{action}</div>}
    </li>
  );
}

type Pending = { kind: "token"; item: AccessToken } | { kind: "grant"; item: OAuthGrant };

/** Access tokens, connectors and appearance, inside the app shell. */
export function SettingsPage() {
  const { preference, setPreference } = useTheme();
  const [tokens, setTokens] = useState<AccessToken[]>([]);
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, g] = await Promise.all([listTokens(), listGrants()]);
      setTokens(t);
      setGrants(g);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      setSecret((await createToken(name)).token);
      setCopied(false);
      setName("");
    });
  };

  const copy = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setError("Could not copy. Select the token and copy it by hand.");
    }
  };

  const confirm = () => {
    const p = pending;
    setPending(null);
    if (!p) return;
    void run(() => (p.kind === "token" ? revokeToken(p.item.id) : revokeGrant(p.item.id)));
  };

  return (
    <div className="flex gap-7 pt-1 max-md:flex-col max-md:gap-3">
      <nav
        aria-label="Settings"
        className="flex w-[180px] shrink-0 flex-col gap-0.5 pt-1 max-md:w-full max-md:flex-row max-md:flex-wrap"
      >
        {SECTIONS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="flex h-[34px] items-center rounded-button px-3 text-[13.5px] font-medium text-ink-2 hover:bg-hover max-md:h-11"
          >
            {s.label}
          </a>
        ))}
      </nav>
      <div className="flex max-w-[760px] flex-1 flex-col gap-4 max-md:min-w-0">
        <h1 className="sr-only">Settings</h1>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <SectionCard id="tokens" title="Access tokens">
          <p className="mt-1 text-[13px] leading-normal text-muted max-md:break-words">
            Use a token as{" "}
            <code className="rounded bg-canvas px-1.5 py-px">Authorization: Bearer ...</code>{" "}
            against{" "}
            <code className="rounded bg-canvas px-1.5 py-px">{`${location.origin}/mcp`}</code>. A
            token can only use the MCP tools.
          </p>
          <form onSubmit={create} className="mt-3.5 flex items-end gap-2.5 max-md:flex-wrap">
            <div className="w-[300px] max-md:w-full">
              <Field label="Token name">
                {(id) => (
                  <input
                    id={id}
                    className={`${inputClass} max-md:min-h-11 max-md:text-base`}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={100}
                  />
                )}
              </Field>
            </div>
            <Button type="submit" variant="primary" className="max-md:min-h-11">
              Create token
            </Button>
          </form>
          {secret && (
            <div className="mt-3 flex items-center gap-2.5 max-md:flex-wrap rounded-button border border-accent bg-accent-soft px-3 py-2.5 text-[13px]">
              <span className="text-accent-fg">
                <Icon name="check" size={15} />
              </span>
              <span>Copy it now, it is shown once:</span>
              <code className="break-all text-ink max-md:min-w-0">{secret}</code>
              <Button className="ml-auto max-md:min-h-11" onClick={() => void copy()}>
                {copied ? "Copied" : "Copy"}
              </Button>
            </div>
          )}
          <ul className="mt-2.5">
            {tokens.map((t) => (
              <Row
                key={t.id}
                title={t.name}
                dim={!!t.revokedAt}
                detail={
                  `created ${t.createdAt.slice(0, 10)}` +
                  (t.revokedAt
                    ? ", revoked"
                    : t.lastUsedAt
                      ? `, last used ${t.lastUsedAt.slice(0, 10)}`
                      : ", never used")
                }
                action={
                  !t.revokedAt && (
                    <Button
                      className="max-md:min-h-11"
                      aria-label={`Revoke ${t.name}`}
                      onClick={() => setPending({ kind: "token", item: t })}
                    >
                      Revoke
                    </Button>
                  )
                }
              />
            ))}
          </ul>
        </SectionCard>

        <SectionCard id="connectors" title="Connectors">
          <p className="mt-1 text-[13px] text-muted">
            Apps connected to your library through OAuth.
          </p>
          {grants.length === 0 && <p className="mt-3 text-[13px] text-ink-2">None connected.</p>}
          <ul className="mt-2.5">
            {grants.map((g) => (
              <Row
                key={g.id}
                title={g.clientName}
                detail={`connected since ${g.issuedAt.slice(0, 10)}`}
                action={
                  <Button
                    className="max-md:min-h-11"
                    aria-label={`Disconnect ${g.clientName}`}
                    onClick={() => setPending({ kind: "grant", item: g })}
                  >
                    Disconnect
                  </Button>
                }
              />
            ))}
          </ul>
        </SectionCard>

        <SectionCard id="appearance" title="Appearance">
          <p className="mt-1 text-[13px] text-muted">
            Applies to this browser. System follows your operating system.
          </p>
          <div className="mt-3.5">
            <Segmented
              label="Appearance"
              itemClassName="max-md:min-h-11 max-md:px-4"
              value={preference}
              onValueChange={(v) => setPreference(v as "light" | "dark" | "system")}
              options={[
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
                { value: "system", label: "System" },
              ]}
            />
          </div>
        </SectionCard>
      </div>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={pending?.kind === "grant" ? "Disconnect connector?" : "Revoke token?"}
        description={
          pending?.kind === "grant"
            ? `${pending.item.clientName} will lose access to your library.`
            : `${pending?.item.name ?? "This token"} will stop working. This cannot be undone.`
        }
        confirmLabel={pending?.kind === "grant" ? "Disconnect" : "Revoke"}
        onConfirm={confirm}
      />
    </div>
  );
}
