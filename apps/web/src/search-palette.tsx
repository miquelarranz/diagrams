import type { Folder } from "@diagrams/shared";
import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { listFolders, searchDiagrams } from "./api";
import { FormatTag, useShowFormats } from "./format";
import { Icon, IconButton } from "./ui";
import { useIsMobile } from "./use-mobile";
import { useVisualViewport } from "./use-visual-viewport";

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

  const showFormats = useShowFormats();

  // On a phone the palette fills what the keyboard leaves of the screen.
  const mobile = useIsMobile();
  const visible = useVisualViewport(open && mobile);

  if (!open) return null;
  const searching = query !== "" && results.isFetching;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: backdrop click; Escape is handled by the command input
    <div
      data-testid="search-overlay"
      className="fixed inset-0 z-50 flex items-start justify-center bg-scrim pt-24 max-md:pt-0"
      style={visible ? { top: visible.top, height: visible.height, bottom: "auto" } : undefined}
      onClick={() => onOpenChange(false)}
    >
      <Command
        shouldFilter={false}
        label="Search diagrams"
        className="w-full max-w-lg rounded border border-line bg-card text-ink shadow-lg max-md:flex max-md:h-full max-md:max-w-none max-md:flex-col max-md:rounded-none max-md:border-0"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onOpenChange(false);
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-line px-[18px] max-md:pr-1.5 max-md:pl-4">
          <span className="text-muted">
            <Icon name="search" />
          </span>
          <Command.Input
            autoFocus
            value={input}
            onValueChange={setInput}
            placeholder="Search diagrams by title or source…"
            className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-muted max-md:min-w-0 max-md:text-base"
          />
          {mobile ? (
            <IconButton
              label="Close search"
              className="size-11 shrink-0"
              onClick={() => onOpenChange(false)}
            >
              <Icon name="x" />
            </IconButton>
          ) : (
            <kbd className="rounded-row border border-line px-1.5 py-px text-[11.5px] text-muted">
              Esc
            </kbd>
          )}
        </div>
        <Command.List className="max-h-80 overflow-auto p-2 max-md:max-h-none max-md:min-h-0 max-md:flex-1">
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
              className="flex cursor-pointer gap-3 rounded-lg px-3 py-2.5 text-sm data-[selected=true]:bg-selected max-md:min-h-11"
            >
              <Icon name="diagram" className="mt-0.5 shrink-0 text-muted" />
              <span className="min-w-0 break-words font-semibold">
                <Highlight text={d.title} query={query} />
                <span className="ml-2 text-[12.5px] font-normal text-muted">
                  {folderPath(folders.data ?? [], d.folderId)}
                </span>
              </span>
              {showFormats && (
                <span className="ml-auto flex self-center">
                  <FormatTag format={d.format} />
                </span>
              )}
            </Command.Item>
          ))}
        </Command.List>
        <div className="flex gap-4 border-t border-line px-[18px] py-2.5 text-xs text-muted">
          <span className="max-md:hidden">↑↓ to move</span>
          <span className="max-md:hidden">Enter to open</span>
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
