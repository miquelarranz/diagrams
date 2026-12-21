import type { Diagram, Theme } from "@diagrams/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getDiagram, listThemes, renderSvg, restoreRevision, saveDiagram } from "./api";
import { clearDraft, readDraft, writeDraft } from "./draft";
import { HistoryPanel } from "./history-panel";
import { onLiveChange } from "./live";
import { SourceEditor } from "./source-editor";

export const RENDER_DELAY_MS = 400;
export const SAVE_DELAY_MS = 800;
export const RETRY_DELAY_MS = 4000;

type Status = "saved" | "saving" | "unsaved" | "error" | "conflict";
const LABEL: Record<Status, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
  error: "Save failed, retrying…",
  conflict: "Conflict",
};

export function EmptyState() {
  return <p className="text-muted">Select a diagram, or create one from the library.</p>;
}

/** The editor for one diagram. Mount it with `key={id}` so state resets on switch. */
export function DiagramEditor({ id }: { id: string }) {
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [missing, setMissing] = useState(false);
  const [removed, setRemoved] = useState(false);
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<Status>("saved");
  const [preview, setPreview] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [themes, setThemes] = useState<Theme[]>([]);
  // The diagram's own theme as the editor sees it; `themeDirty` marks a change not saved yet.
  const [themeId, setThemeId] = useState<string | null>(null);
  const theme = useRef<string | null>(null);
  const themeDirty = useRef(false);

  const version = useRef(0);
  const latest = useRef("");
  /** The text the server holds, as far as we know: `latest` differing from it means unsaved edits. */
  const base = useRef("");
  const saving = useRef(false);
  const conflict = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renderTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renderAbort = useRef<AbortController>(undefined);

  const render = useCallback((text: string) => {
    renderAbort.current?.abort();
    const ctl = new AbortController();
    renderAbort.current = ctl;
    if (!text.trim()) {
      setRenderError(null);
      setPreview(null);
      return;
    }
    renderSvg(text, ctl.signal, { themeId: theme.current })
      .then((blob) => {
        setRenderError(null);
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return URL.createObjectURL(blob);
        });
      })
      .catch((err) => {
        if (ctl.signal.aborted) return;
        // keep the last good preview
        setRenderError(err instanceof Error ? err.message : "could not render");
      });
  }, []);

  const save = useCallback(async () => {
    if (saving.current || conflict.current) return;
    const text = latest.current;
    saving.current = true;
    setStatus("saving");
    try {
      const withTheme = themeDirty.current;
      const sentTheme = theme.current;
      const saved = await saveDiagram(id, version.current, text, withTheme ? sentTheme : undefined);
      version.current = saved.version;
      base.current = text;
      setDiagram(saved);
      saving.current = false;
      if (withTheme && theme.current === sentTheme) themeDirty.current = false;
      if (latest.current === text && !themeDirty.current) {
        clearDraft(id);
        setStatus("saved");
      } else {
        void save();
      }
    } catch (err) {
      saving.current = false;
      if (err instanceof ApiError && err.status === 409) {
        conflict.current = true;
        setStatus("conflict");
      } else {
        setStatus("error");
        saveTimer.current = setTimeout(() => void save(), RETRY_DELAY_MS);
      }
    }
  }, [id]);

  const apply = useCallback(
    (d: Diagram) => {
      version.current = d.version;
      base.current = d.source;
      latest.current = d.source;
      theme.current = d.themeId;
      themeDirty.current = false;
      setThemeId(d.themeId);
      setDiagram(d);
      setSource(d.source);
      clearDraft(id);
      conflict.current = false;
      setStatus("saved");
      render(d.source);
    },
    [id, render],
  );

  useEffect(() => {
    let live = true;
    getDiagram(id)
      .then((d) => {
        if (!live) return;
        version.current = d.version;
        theme.current = d.themeId;
        setThemeId(d.themeId);
        base.current = d.source;
        setDiagram(d);
        const draft = readDraft(id);
        const text = draft !== null && draft !== d.source ? draft : d.source;
        latest.current = text;
        setSource(text);
        render(text);
        if (text !== d.source) {
          setStatus("unsaved");
          saveTimer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
        }
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 404) setMissing(true);
        else setLoadError(true);
      });
    return () => {
      live = false;
      clearTimeout(saveTimer.current);
      clearTimeout(renderTimer.current);
      renderAbort.current?.abort();
    };
  }, [id, render, save]);

  /** A change made elsewhere (the agent, another tab): apply it, or flag a conflict if I have unsaved edits. */
  useEffect(
    () =>
      onLiveChange((change) => {
        if (change !== "resync") {
          if (change.type === "diagram" && change.id === id && change.action === "deleted") {
            // Removed outside the app: keep what is on screen, but saving would only fail.
            clearTimeout(saveTimer.current);
            conflict.current = true;
            setRemoved(true);
            return;
          }
          if (change.type !== "diagram" || change.id !== id || change.action !== "updated") return;
          if (change.version !== undefined && change.version <= version.current) return; // my own save
        }
        if (saving.current) return; // my save is in flight: its result decides
        getDiagram(id)
          .then((server) => {
            if (server.version <= version.current) return;
            if (latest.current === base.current) {
              apply(server);
            } else {
              clearTimeout(saveTimer.current);
              conflict.current = true;
              setStatus("conflict");
            }
          })
          .catch(() => {});
      }),
    [id, apply],
  );

  useEffect(() => {
    let live = true;
    listThemes()
      .then((t) => live && setThemes(t))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const onChange = (text: string) => {
    if (text === latest.current) return;
    latest.current = text;
    setSource(text);
    writeDraft(id, text);
    clearTimeout(renderTimer.current);
    renderTimer.current = setTimeout(() => render(text), RENDER_DELAY_MS);
    if (conflict.current) return;
    setStatus("unsaved");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  };

  /** Sets the diagram's own theme ("" = none, so the default applies); saved with the next save. */
  const onThemeChange = (value: string) => {
    const next = value === "" ? null : value;
    theme.current = next;
    themeDirty.current = true;
    setThemeId(next);
    clearTimeout(renderTimer.current);
    render(latest.current);
    if (conflict.current) return;
    setStatus("unsaved");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void save(), SAVE_DELAY_MS);
  };

  const reload = () =>
    getDiagram(id)
      .then(apply)
      .catch(() => setStatus("error"));

  /** Keep my text: adopt the server's version number, then save over it on purpose. */
  const keepMine = async () => {
    try {
      const server = await getDiagram(id);
      version.current = server.version;
      conflict.current = false;
      void save();
    } catch {
      setStatus("error");
    }
  };

  const restore = async (v: number) => {
    clearTimeout(saveTimer.current);
    try {
      apply(await restoreRevision(id, v, version.current));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        conflict.current = true;
        setStatus("conflict");
      } else setStatus("error");
    }
  };

  if (missing) return <EmptyState />;
  if (loadError) return <p role="alert">Could not load the diagram.</p>;
  if (!diagram) return null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between pb-2">
        <h2 className="text-xl">{diagram.title}</h2>
        <div className="flex items-center gap-3 text-sm text-muted">
          <output aria-live="polite" data-status={status}>
            {LABEL[status]}
          </output>
          <label className="flex items-center gap-1">
            Theme
            <select
              className="rounded border border-line bg-canvas px-1"
              value={themeId ?? ""}
              onChange={(e) => onThemeChange(e.target.value)}
            >
              <option value="">Default</option>
              {themes
                .filter((t) => t.format === diagram.format)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="hover:text-accent-fg"
            aria-pressed={showHistory}
            onClick={() => setShowHistory((s) => !s)}
          >
            History
          </button>
        </div>
      </div>
      {removed && (
        <div role="alert" className="mb-2 border border-line p-2 text-sm">
          This diagram was deleted outside the app. Your text is still here; copy it before leaving.
        </div>
      )}
      {status === "conflict" && !removed && (
        <div role="alert" className="mb-2 flex items-center gap-3 border border-line p-2 text-sm">
          <span>This diagram was changed elsewhere.</span>
          <button type="button" className="underline" onClick={() => void reload()}>
            Reload theirs
          </button>
          <button type="button" className="underline" onClick={() => void keepMine()}>
            Keep mine
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 border border-line">
          <SourceEditor value={source} onChange={onChange} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col overflow-auto pl-3">
          {renderError && (
            <p role="alert" className="mb-2 text-sm">
              {renderError}
            </p>
          )}
          {preview ? (
            <img src={preview} alt="Rendered diagram" className="max-w-full bg-paper" />
          ) : (
            !renderError && <p className="text-muted">Nothing to render yet.</p>
          )}
        </div>
        {showHistory && (
          <HistoryPanel
            diagramId={id}
            currentVersion={diagram.version}
            onRestore={(v) => void restore(v)}
          />
        )}
      </div>
    </div>
  );
}
