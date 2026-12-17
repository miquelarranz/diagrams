import type { ShareLink } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { createShareLink, listShareLinks, revokeShareLink, shareUrl } from "./api";

/** Dialog for a diagram's read-only links: create, copy and revoke. */
export function ShareDialog({ diagramId, onClose }: { diagramId: string; onClose: () => void }) {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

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
    <div role="dialog" aria-label="Share diagram" className="max-w-lg rounded border p-4">
      <h2 className="text-lg font-semibold">Share</h2>
      <p className="text-sm text-neutral-600">
        Anyone with a link can view this diagram, read-only.
      </p>
      {error && <p role="alert">{error}</p>}
      <ul className="my-3 space-y-2">
        {(links ?? []).map((l) => (
          <li key={l.token} className="flex items-center gap-2">
            <input
              readOnly
              aria-label="Link"
              value={shareUrl(l.token)}
              className="flex-1 border px-2"
            />
            <button type="button" onClick={() => copy(l.token)}>
              {copied === l.token ? "Copied" : "Copy link"}
            </button>
            <button type="button" onClick={() => revoke(l.token)}>
              Revoke
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={create}>
        Create link
      </button>{" "}
      <button type="button" onClick={onClose}>
        Close
      </button>
    </div>
  );
}
