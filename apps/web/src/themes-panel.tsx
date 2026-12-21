import type { Theme } from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import * as api from "./api";

/** Shown next to the preamble so a theme can be judged before it is applied to anything. */
export const SAMPLE_SOURCE = `@startuml
component "Web app" as UI
component "API" as API #E8F1FB
UI --> API : requests
@enduml
`;
export const SAMPLE_DELAY_MS = 400;

const input = "w-full rounded border border-line bg-canvas px-1 text-sm";

/** A live sample: the sample diagram rendered with the preamble currently typed. */
function Sample({ preamble }: { preamble: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    let made: string | null = null;
    const timer = setTimeout(() => {
      api
        .renderSvg(SAMPLE_SOURCE, ctl.signal, { preamble })
        .then((blob) => {
          made = URL.createObjectURL(blob);
          setError(null);
          setUrl(made);
        })
        .catch((e) => {
          if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : "could not render");
        });
    }, SAMPLE_DELAY_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [preamble]);
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {url && <img src={url} alt="Theme sample" className="max-w-full bg-paper" />}
    </div>
  );
}

function ThemeEditor({
  theme,
  onSave,
  onDelete,
}: {
  theme: Theme;
  onSave: (input: { name: string; preamble: string }) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(theme.name);
  const [preamble, setPreamble] = useState(theme.preamble);
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-2">
        <input
          aria-label="Theme name"
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <textarea
          aria-label="Theme preamble"
          className={`${input} h-40 font-mono`}
          value={preamble}
          onChange={(e) => setPreamble(e.target.value)}
        />
        <div className="flex gap-3 text-sm">
          <button
            type="button"
            className="underline"
            disabled={!name.trim()}
            onClick={() => onSave({ name: name.trim(), preamble })}
          >
            Save theme
          </button>
          <button type="button" className="underline" onClick={onDelete}>
            Delete theme
          </button>
        </div>
      </div>
      <Sample preamble={preamble} />
    </div>
  );
}

/** Theme list and editor: create, edit, set the default, delete (refused while diagrams use it). */
export function ThemesPanel() {
  const qc = useQueryClient();
  const themes = useQuery({ queryKey: ["themes"], queryFn: api.listThemes });
  const [selected, setSelected] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => {
      setProblem(null);
      return qc.invalidateQueries({ queryKey: ["themes"] });
    },
    onError: (e: Error) => setProblem(e.message),
  });

  if (themes.isPending) return <p className="text-muted">Loading themes…</p>;
  if (themes.isError) return <p role="alert">Could not load themes.</p>;
  const current = themes.data.find((t) => t.id === selected);

  return (
    <section aria-label="Themes" className="mt-6 border-t border-line pt-4">
      <h2 className="text-lg">Themes</h2>
      {problem && <p role="alert">{problem}</p>}
      <ul className="my-2 text-sm">
        {themes.data.map((t) =>
          t.builtin ? (
            <li key={t.id} className="py-0.5 text-muted">
              {t.name} (built-in)
            </li>
          ) : (
            <li key={t.id} className="flex items-center gap-2 py-0.5">
              <button
                type="button"
                className={`flex-1 text-left ${t.id === selected ? "font-bold" : ""}`}
                onClick={() => setSelected(t.id)}
              >
                {t.name}
                {t.isDefault ? " (default)" : ""}
              </button>
              <button
                type="button"
                className="text-muted hover:text-accent-fg"
                aria-label={`${t.isDefault ? "Unset default" : "Make default"}: ${t.name}`}
                onClick={() => run.mutate(() => api.updateTheme(t.id, { isDefault: !t.isDefault }))}
              >
                {t.isDefault ? "Unset default" : "Make default"}
              </button>
            </li>
          ),
        )}
      </ul>
      <button
        type="button"
        className="text-sm underline"
        onClick={() =>
          run.mutate(async () => {
            const t = await api.createTheme({
              name: "New theme",
              format: "plantuml",
              preamble: "skinparam shadowing false",
              isDefault: false,
            });
            setSelected(t.id);
          })
        }
      >
        New theme
      </button>
      {current && (
        <ThemeEditor
          key={`${current.id}:${current.updatedAt}`}
          theme={current}
          onSave={(v) => run.mutate(() => api.updateTheme(current.id, v))}
          onDelete={() =>
            run.mutate(async () => {
              await api.deleteTheme(current.id);
              setSelected(null);
            })
          }
        />
      )}
    </section>
  );
}
