import type { DiagramFormat } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { listRevisions } from "./api";
import { FormatTag, useShowFormats } from "./format";
import { Badge, BottomSheet, Card, SHEET_SNAP_POINTS, SheetHeader } from "./ui";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const row = "flex h-[52px] items-center gap-2.5 border-t border-line px-4 first:border-t-0";

type HistoryProps = {
  diagramId: string;
  format: DiagramFormat;
  currentVersion: number;
  onRestore: (version: number) => void;
};

/** The desktop card beside the preview. */
export function HistoryPanel(props: HistoryProps) {
  const showFormats = useShowFormats();
  return (
    <Card
      label="History"
      actions={showFormats && <FormatTag format={props.format} />}
      className="w-72 shrink-0 overflow-auto"
    >
      <HistoryList {...props} />
    </Card>
  );
}

/** The phone's modal sheet: the same list, with 44 px tap targets. */
export function HistorySheet({
  onClose,
  saveState,
  notices,
  ...props
}: HistoryProps & {
  onClose: () => void;
  saveState: ReactNode;
  /** The page's own are under the scrim, so a conflict is shown here. */
  notices: ReactNode;
}) {
  const showFormats = useShowFormats();
  return (
    <BottomSheet
      open
      title="History"
      snapPoints={SHEET_SNAP_POINTS}
      onOpenChange={(open) => !open && onClose()}
    >
      <SheetHeader
        title="History"
        subtitle={
          <div className="flex items-center gap-2">
            {showFormats && <FormatTag format={props.format} />}
            {saveState}
          </div>
        }
        onClose={onClose}
      />
      <div className="shrink-0 px-3">{notices}</div>
      <div className="min-h-0 flex-1 overflow-y-auto [&_li_button]:min-h-11 [&_li_button]:px-2">
        <HistoryList {...props} />
      </div>
    </BottomSheet>
  );
}

/** Past versions of a diagram, newest first. Restoring is a normal save, done by the parent. */
function HistoryList({ diagramId, currentVersion, onRestore }: HistoryProps) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["revisions", diagramId, currentVersion],
    queryFn: () => listRevisions(diagramId),
  });
  const current = data?.find((r) => r.version === currentVersion);
  const earlier = data?.filter((r) => r.version !== currentVersion) ?? [];
  return (
    <>
      <div className={row}>
        <div className="leading-snug">
          <div className="text-[13.5px] font-semibold">v{currentVersion}</div>
          {current && <div className="text-xs text-muted">{when(current.createdAt)}</div>}
        </div>
        <Badge tone="accent" className="ml-auto">
          Current
        </Badge>
      </div>
      {isPending && <p className="px-4 py-3 text-sm text-muted">Loading…</p>}
      {isError && (
        <p role="alert" className="px-4 py-3 text-sm">
          Could not load the history.
        </p>
      )}
      {data && earlier.length === 0 && (
        <p className="border-t border-line px-4 py-3 text-sm text-muted">
          No earlier versions yet.
        </p>
      )}
      <ul>
        {earlier.map((r) => (
          <li key={r.version} className={row}>
            <div className="leading-snug">
              <div className="text-[13.5px] font-semibold">v{r.version}</div>
              <div className="text-xs text-muted">{when(r.createdAt)}</div>
            </div>
            <button
              type="button"
              className="ml-auto rounded-row text-[13px] font-semibold text-accent-fg hover:underline focus-visible:outline-2 focus-visible:outline-accent"
              aria-label={`Restore version ${r.version}`}
              onClick={() => onRestore(r.version)}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
