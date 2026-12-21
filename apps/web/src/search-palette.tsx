import type { Folder } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { listFolders, searchDiagrams } from "./api";
import { Icon } from "./ui";

const DEBOUNCE_MS = 200;

/** "Parent / Child" for a folder id; empty for the root. */
function folderPath(folders: Folder[], id: string | null): string {
  const names: string[] = [];
  for (let cur = id, n = 0; cur && n < 50; n++) {
    const f = folders.find((x) => x.id === cur);
    if (!f) break;
    names.unshift(f.name);
    cur = f.parentId;
  }
  return names.join(" / ");
}

function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  const end = at + query.length;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-accent-soft text-ink">{text.slice(at, end)}</mark>
      {text.slice(end)}
    </>
  );
}

/** Ctrl/Cmd+K search over the user's diagrams (title or source). */
export function SearchPalette({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (diagramId: string) => void;
}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    if (!open) setInput("");
  }, [open]);

  const results = useQuery({
    queryKey: ["search", query],
    queryFn: () => searchDiagrams(query),
    enabled: open && query !== "",
  });

  const folders = useQuery({ queryKey: ["folders"], queryFn: listFolders, enabled: open });

  if (!open) return null;
  const searching = query !== "" && results.isFetching;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: backdrop click; Escape is handled by the command input
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim pt-24"
      onClick={() => onOpenChange(false)}
    >
      <Command
        shouldFilter={false}
        label="Search diagrams"
        className="w-full max-w-lg rounded border border-line bg-card text-ink shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onOpenChange(false);
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-[18px]">
          <span className="text-muted">
            <Icon name="search" />
          </span>
          <Command.Input
            autoFocus
            value={input}
            onValueChange={setInput}
            placeholder="Search diagrams by title or source…"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted"
          />
          <kbd className="rounded-row border border-line px-1.5 py-px text-[11.5px] text-muted">
            Esc
          </kbd>
        </div>
        <Command.List className="max-h-80 overflow-auto p-2">
          {results.isError && (
            <p role="alert" className="px-2 py-3 text-sm text-muted">
              Search failed.
            </p>
          )}
          {query !== "" && !searching && !results.isError && results.data?.length === 0 && (
            <Command.Empty className="px-2 py-3 text-sm text-muted">
              No diagrams found.
            </Command.Empty>
          )}
          {query === "" && <p className="px-2 py-3 text-sm text-muted">Type to search.</p>}
          {results.data?.map((d) => (
            <Command.Item
              key={d.id}
              value={d.id}
              onSelect={() => {
                onSelect(d.id);
                onOpenChange(false);
              }}
              className="flex cursor-pointer gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-selected"
            >
              <Icon name="diagram" className="mt-0.5 text-muted" />
              <span className="font-semibold">
                <Highlight text={d.title} query={query} />
                <span className="ml-2 text-[12.5px] font-normal text-muted">
                  {folderPath(folders.data ?? [], d.folderId)}
                </span>
              </span>
            </Command.Item>
          ))}
        </Command.List>
        <div className="flex gap-4 border-t border-line px-[18px] py-2.5 text-xs text-muted">
          <span>↑↓ to move</span>
          <span>Enter to open</span>
          {query !== "" && results.data && (
            <span className="ml-auto">
              {results.data.length} {results.data.length === 1 ? "result" : "results"}
            </span>
          )}
        </div>
      </Command>
    </div>
  );
}
