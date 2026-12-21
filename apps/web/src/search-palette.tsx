import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { searchDiagrams } from "./api";

const DEBOUNCE_MS = 200;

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

  if (!open) return null;
  const searching = query !== "" && results.isFetching;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: backdrop click; Escape is handled by the command input
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-24"
      onClick={() => onOpenChange(false)}
    >
      <Command
        shouldFilter={false}
        label="Search diagrams"
        className="w-full max-w-lg rounded border border-line bg-canvas text-ink shadow-lg"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") onOpenChange(false);
        }}
      >
        <Command.Input
          autoFocus
          value={input}
          onValueChange={setInput}
          placeholder="Search diagrams by title or source…"
          className="w-full border-b border-line bg-transparent px-4 py-3 outline-none"
        />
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
              className="cursor-pointer rounded px-2 py-2 text-sm data-[selected=true]:bg-line"
            >
              {d.title}
            </Command.Item>
          ))}
        </Command.List>
      </Command>
    </div>
  );
}
