import type { DiagramFormat, ShareLink } from "@diagrams/shared";
import { useEffect, useState } from "react";
import { createShareLink, listShareLinks, revokeShareLink, shareUrl } from "./api";
import { LANGUAGES } from "./source-languages";
import {
  Badge,
  BottomSheet,
  Button,
  ConfirmDialog,
  Dialog,
  Icon,
  SHEET_SNAP_POINTS,
  SheetHeader,
} from "./ui";
import { useSheetEditor } from "./use-mobile";

const DESCRIPTION = "Anyone with a link can view this diagram, read-only.";

/**
 * A diagram's read-only links: create, copy and revoke (with confirmation). A dialog, or on a
 * phone a bottom sheet.
 */
export function ShareDialog({
  diagramId,
  format,
  onClose,
}: {
  diagramId: string;
  format: DiagramFormat;
  onClose: () => void;
}) {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const phone = useSheetEditor();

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

  const content = (
    <>
      <Badge className="mb-3">{LANGUAGES[format].label}</Badge>
      {error && (
        <p role="alert" className="mb-2 text-sm text-danger">
          {error}
        </p>
      )}
      <ul className="mb-4 flex flex-col gap-2.5">
        {(links ?? []).map((l) => (
          <li key={l.token} className={`flex items-center gap-2 ${phone ? "flex-wrap" : ""}`}>
            <input
              readOnly
              aria-label="Link"
              value={shareUrl(l.token)}
              className={`min-w-0 flex-1 rounded-field border border-line bg-canvas px-3 font-mono text-ink-2 ${
                // 16 px: iOS zooms the whole page when a smaller field takes focus.
                phone ? "h-11 basis-full text-base" : "h-9 text-[12.5px]"
              }`}
            />
            <Button className={phone ? "min-h-11 flex-1" : ""} onClick={() => copy(l.token)}>
              {copied === l.token ? "Copied" : "Copy link"}
            </Button>
            <button
              type="button"
              className={`text-[13px] font-semibold text-danger focus-visible:outline-2 focus-visible:outline-accent ${
                phone ? "min-h-11 px-4" : "px-1"
              }`}
              onClick={() => setRevoking(l.token)}
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center">
        <Button variant="primary" className={phone ? "min-h-11 flex-1" : ""} onClick={create}>
          <Icon name="plus" />
          Create link
        </Button>
        {!phone && (
          <Button className="ml-auto" onClick={onClose}>
            Close
          </Button>
        )}
      </div>
    </>
  );

  return (
    <>
      {phone ? (
        <BottomSheet
          open
          title="Share"
          snapPoints={SHEET_SNAP_POINTS}
          onOpenChange={(o) => !o && onClose()}
        >
          <SheetHeader title="Share" subtitle={DESCRIPTION} onClose={onClose} />
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{content}</div>
        </BottomSheet>
      ) : (
        <Dialog open onOpenChange={(o) => !o && onClose()} title="Share" description={DESCRIPTION}>
          {content}
        </Dialog>
      )}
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
