import type { ShareLink } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { createShareLink, listShareLinks, revokeShareLink, shareUrl } from "./api";
import { Button, ConfirmDialog, Dialog, Icon } from "./ui";

/** Dialog for a diagram's read-only links: create, copy and revoke (with confirmation). */
export function ShareDialog({ diagramId, onClose }: { diagramId: string; onClose: () => void }) {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    listShareLinks(diagramId)
      .then(setLinks)
      .catch((e: Error) => setError(e.message));
  }, [diagramId]);

  const act = (fn: () => Promise<void>) => {
    setError(null);
    fn().catch((e: Error) => setError(e.message));
  };

  const create = () =>
    act(async () => {
      const link = await createShareLink(diagramId);
      setLinks((l) => [link, ...(l ?? [])]);
    });
  const revoke = (token: string) =>
    act(async () => {
      await revokeShareLink(diagramId, token);
      setLinks((l) => (l ?? []).filter((x) => x.token !== token));
    });
  const copy = (token: string) =>
    act(async () => {
      await navigator.clipboard.writeText(shareUrl(token));
      setCopied(token);
    });

  return (
    <>
      <Dialog
        open
        onOpenChange={(o) => !o && onClose()}
        title="Share"
        description="Anyone with a link can view this diagram, read-only."
      >
        {error && (
          <p role="alert" className="mb-2 text-sm text-danger">
            {error}
          </p>
        )}
        <ul className="mb-4 flex flex-col gap-2.5">
          {(links ?? []).map((l) => (
            <li key={l.token} className="flex items-center gap-2">
              <input
                readOnly
                aria-label="Link"
                value={shareUrl(l.token)}
                className="h-9 min-w-0 flex-1 rounded-field border border-line bg-canvas px-3 font-mono text-[12.5px] text-ink-2"
              />
              <Button onClick={() => copy(l.token)}>
                {copied === l.token ? "Copied" : "Copy link"}
              </Button>
              <button
                type="button"
                className="px-1 text-[13px] font-semibold text-danger focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => setRevoking(l.token)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center">
          <Button variant="primary" onClick={create}>
            <Icon name="plus" />
            Create link
          </Button>
          <Button className="ml-auto" onClick={onClose}>
            Close
          </Button>
        </div>
      </Dialog>
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => !o && setRevoking(null)}
        title="Revoke this link?"
        description="Anyone using it will lose access to the diagram."
        confirmLabel="Revoke link"
        onConfirm={() => {
          if (revoking) revoke(revoking);
          setRevoking(null);
        }}
      />
    </>
  );
}
