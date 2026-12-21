import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import * as api from "./api";

/** Export downloads every diagram as a zip; import uploads one and refreshes the tree. */
export function TransferButtons() {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const importing = useMutation({
    mutationFn: api.importZip,
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["folders"] }),
        qc.invalidateQueries({ queryKey: ["diagrams"] }),
      ]),
  });
  const r = importing.data;

  return (
    <>
      <a className="hover:text-accent-fg" href="/api/export.zip" download="diagrams.zip">
        Export zip
      </a>
      <button
        type="button"
        className="hover:text-accent-fg"
        disabled={importing.isPending}
        onClick={() => input.current?.click()}
      >
        {importing.isPending ? "Importing…" : "Import zip"}
      </button>
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        aria-label="Zip file to import"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so picking the same file again still fires
          if (file) importing.mutate(file);
        }}
      />
      {importing.isError && (
        <span role="alert" className="text-accent-fg">
          {importing.error.message}
        </span>
      )}
      {r && (
        <span role="status">
          Imported {r.diagramsCreated} diagram{r.diagramsCreated === 1 ? "" : "s"}
          {r.diagramsSkipped > 0 ? `, ${r.diagramsSkipped} already there` : ""}
          {r.filesIgnored > 0 ? `, ${r.filesIgnored} ignored` : ""}
        </span>
      )}
    </>
  );
}
