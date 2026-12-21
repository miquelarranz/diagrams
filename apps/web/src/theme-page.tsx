import { MAX_PREAMBLE_LENGTH, type Theme } from "@diagrams/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import * as api from "./api";
import {
  Badge,
  Button,
  Card,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  ConfirmDialog,
  Field,
  Icon,
  inputClass,
  Select,
  SelectItem,
  Toggle,
} from "./ui";
import { useUnsavedGuard } from "./unsaved";

/** Shown next to the preamble so a theme can be judged before it is applied to anything. */
export const SAMPLE_SOURCE = `@startuml
component "Web app" as UI
component "API" as API #E8F1FB
UI --> API : requests
@enduml
`;
export const SAMPLE_DELAY_MS = 400;

/** The sample diagram rendered with the preamble currently typed, after a short pause. */
function Sample({ preamble }: { preamble: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (preamble.length > MAX_PREAMBLE_LENGTH) return;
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
    <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 bg-paper p-4">
      {error && (
        <p role="alert" className="text-[13px] text-danger">
          {error}
        </p>
      )}
      {url && <img src={url} alt="Theme sample" className="max-w-full" />}
    </div>
  );
}

const countLabel = (n: number) => `Used by ${n} diagram${n === 1 ? "" : "s"}`;

function validate(name: string, preamble: string): { name?: string; preamble?: string } {
  return {
    ...(name.trim() ? {} : { name: "Name is required" }),
    ...(preamble.length > MAX_PREAMBLE_LENGTH
      ? {
          preamble: `Preamble is too long (max ${MAX_PREAMBLE_LENGTH.toLocaleString("en-US")} characters)`,
        }
      : {}),
  };
}

function ThemeEditor({ theme, usedBy }: { theme: Theme; usedBy: number | null }) {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [name, setName] = useState(theme.name);
  const [preamble, setPreamble] = useState(theme.preamble);
  const [problem, setProblem] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const readOnly = theme.builtin;

  const dirty = !readOnly && (name !== theme.name || preamble !== theme.preamble);
  useUnsavedGuard(dirty);
  const errors = validate(name, preamble);
  const invalid = Object.keys(errors).length > 0;

  const refresh = () => qc.invalidateQueries({ queryKey: ["themes"] });
  const fail = (e: Error) => setProblem(e.message);

  const save = useMutation({
    mutationFn: () => api.updateTheme(theme.id, { name: name.trim(), preamble }),
    onSuccess: async (saved) => {
      setProblem(null);
      setTried(false);
      setName(saved.name);
      await refresh();
    },
    onError: fail,
  });
  const setDefault = useMutation({
    mutationFn: (isDefault: boolean) => api.updateTheme(theme.id, { isDefault }),
    onSuccess: () => {
      setProblem(null);
      return refresh();
    },
    onError: fail,
  });
  const duplicate = useMutation({
    mutationFn: () =>
      api.createTheme({
        name: `${theme.name} copy`.slice(0, 100),
        format: theme.format,
        preamble: theme.preamble,
        isDefault: false,
      }),
    onSuccess: async (copy) => {
      await refresh();
      navigate(`/themes/${encodeURIComponent(copy.id)}`);
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api.deleteTheme(theme.id),
    onSuccess: async () => {
      await refresh();
      navigate("/");
    },
    onError: fail,
  });

  const onSave = () => {
    setTried(true);
    if (invalid) return;
    save.mutate();
  };

  const state = save.isPending ? "Saving…" : dirty ? "Unsaved changes" : "Saved";

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="flex shrink-0 items-center gap-3.5">
        <h2 className="truncate text-lg font-semibold text-ink">{theme.name}</h2>
        <Badge tone="accent">Theme</Badge>
        {!readOnly && (
          <span
            role="status"
            className={`flex items-center gap-1 text-[12.5px] font-medium ${dirty ? "text-muted" : "text-success"}`}
          >
            {!dirty && !save.isPending && <Icon name="check" size={13} />}
            {state}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          {readOnly ? (
            <Button onClick={() => duplicate.mutate()} disabled={duplicate.isPending}>
              Duplicate
            </Button>
          ) : (
            <>
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
              <Button variant="primary" onClick={onSave} disabled={save.isPending || !dirty}>
                Save
              </Button>
            </>
          )}
        </span>
      </div>
      {problem && (
        <p role="alert" className="shrink-0 text-[13px] text-danger">
          {problem}
        </p>
      )}

      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen} className="shrink-0">
        <div className="flex items-end gap-5 rounded-card border border-line bg-card px-4 py-3.5 shadow-card">
          <CollapsibleContent className="flex flex-1 items-end gap-5">
            {!readOnly && (
              <div className="w-60">
                <Field label="Name">
                  {(id) => (
                    <input
                      id={id}
                      className={inputClass}
                      value={name}
                      aria-invalid={tried && !!errors.name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  )}
                </Field>
              </div>
            )}
            <div className="w-40">
              <Field label="Format">
                {(id) => (
                  <Select id={id} value={theme.format} onValueChange={() => {}}>
                    <SelectItem value="plantuml">PlantUML</SelectItem>
                  </Select>
                )}
              </Field>
            </div>
            <div className="flex h-[34px] items-center gap-2.5 text-[13.5px] text-ink">
              <Toggle
                label="Default for new diagrams"
                checked={theme.isDefault}
                disabled={setDefault.isPending}
                onCheckedChange={(v) => setDefault.mutate(v)}
              />
              Default for new diagrams
            </div>
            <span className="ml-auto flex h-[34px] items-center text-[12.5px] text-muted">
              {usedBy === null ? "" : countLabel(usedBy)}
            </span>
          </CollapsibleContent>
          <CollapsibleTrigger className="ml-auto flex h-[34px] items-center gap-1.5 border-l border-line pl-4 text-[12.5px] font-semibold text-muted">
            Details
            <Icon name={detailsOpen ? "up" : "down"} size={14} />
          </CollapsibleTrigger>
        </div>
      </Collapsible>
      {tried && errors.name && (
        <p role="alert" className="text-[13px] text-danger">
          {errors.name}
        </p>
      )}
      {errors.preamble && (
        <p role="alert" className="text-[13px] text-danger">
          {errors.preamble}
        </p>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4">
        <Card label="Preamble" className="min-h-0">
          {readOnly ? (
            <pre className="h-full overflow-auto p-4 font-mono text-[13px] leading-[22px] text-ink">
              {theme.preamble}
            </pre>
          ) : (
            <textarea
              aria-label="Theme preamble"
              spellCheck={false}
              className="h-full min-h-[240px] w-full resize-none bg-card p-4 font-mono text-[13px] leading-[22px] text-ink focus-visible:outline-none"
              value={preamble}
              onChange={(e) => setPreamble(e.target.value)}
            />
          )}
        </Card>
        <Card
          label="Live sample"
          className="min-h-0"
          actions={
            <span className="text-xs font-semibold text-accent-fg">Updates as you type</span>
          }
        >
          <Sample preamble={readOnly ? theme.preamble : preamble} />
        </Card>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this theme?"
        description={`“${theme.name}” will be deleted. Themes used by diagrams cannot be deleted.`}
        confirmLabel="Delete theme"
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

/** `/themes/:id`: edit one theme with a live sample; built-ins are read-only. */
export function ThemePage({ id }: { id: string }) {
  const themes = useQuery({ queryKey: ["themes"], queryFn: api.listThemes });
  const diagrams = useQuery({ queryKey: ["diagrams"], queryFn: api.listDiagrams });
  if (themes.isPending) return <p className="text-muted">Loading theme…</p>;
  if (themes.isError) return <p role="alert">Could not load themes.</p>;
  const theme = themes.data.find((t) => t.id === id);
  if (!theme) return <p className="text-muted">Theme not found.</p>;
  const usedBy = diagrams.data ? diagrams.data.filter((d) => d.themeId === id).length : null;
  return <ThemeEditor key={theme.id} theme={theme} usedBy={usedBy} />;
}

/** `/themes/new`: creates a theme, then opens it. */
export function NewThemePage() {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [problem, setProblem] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api
      .createTheme({
        name: "New theme",
        format: "plantuml",
        preamble: "skinparam shadowing false",
        isDefault: false,
      })
      .then(async (t) => {
        await qc.invalidateQueries({ queryKey: ["themes"] });
        navigate(`/themes/${encodeURIComponent(t.id)}`, { replace: true });
      })
      .catch((e: Error) => setProblem(e.message));
  }, [qc, navigate]);
  return problem ? <p role="alert">{problem}</p> : <p className="text-muted">Creating theme…</p>;
}
