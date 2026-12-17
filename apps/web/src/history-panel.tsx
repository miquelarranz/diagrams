import { useQuery } from "@tanstack/react-query";
import { listRevisions } from "./api";

/** Past versions of a diagram, newest first. Restoring is a normal save, done by the parent. */
export function HistoryPanel({
  diagramId,
  currentVersion,
  onRestore,
}: {
  diagramId: string;
  currentVersion: number;
  onRestore: (version: number) => void;
}) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["revisions", diagramId, currentVersion],
    queryFn: () => listRevisions(diagramId),
  });
  return (
    <section aria-label="History" className="w-60 shrink-0 overflow-auto border-l border-rule p-3">
      <h2 className="font-heading text-lg">History</h2>
      {isPending && <p className="text-sm text-muted">Loading…</p>}
      {isError && (
        <p role="alert" className="text-sm">
          Could not load the history.
        </p>
      )}
      {data?.length === 0 && <p className="text-sm text-muted">No earlier versions yet.</p>}
      <ul className="mt-2 space-y-2">
        {data?.map((r) => (
          <li key={r.version} className="flex items-center justify-between gap-2 text-sm">
            <span>
              v{r.version}
              <span className="block text-xs text-muted">
                {new Date(r.createdAt).toLocaleString()}
              </span>
            </span>
            <button
              type="button"
              className="hover:text-accent"
              aria-label={`Restore version ${r.version}`}
              onClick={() => onRestore(r.version)}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
